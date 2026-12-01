/**
 * LEKCJA 8.H7 „Dwie próby wielowymiarowe: test Hotellinga i odległość energetyczna” — karta testu na wspólnym szablonie
 * (src/engine/testCard, docs/KARTA-TESTU.md). Specyfikacja: docs/specs/8.H7.md. Ten plik: kroki i wiersze karty;
 * dane i rachunek — model.ts, kluczowy obraz — scene.ts.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { buildTestCard, drawPerData, fNull, formula, stepOf, term, type CardCtx, type CardStep } from '../../engine/testCard';
import type { FormulaTerm, PredictTask } from '../../engine/types';
import { hotellingT2 } from '../../stats/htest';
import { ALPHA, AXES, AXIS_P, BUILD, H, N_AFTER, N_BEFORE, RESAMPLES, SHAPE, STREAM_ENERGY, corrXZ, energyOf, lessonData, permutedF, type Data, type Energy } from './model';
import { LOOK0, keyImage, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { extraTasks, fixedTasks, TASK_ORDER } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data, Energy>;

const N = N_BEFORE + N_AFTER;
const LEN = Math.hypot(...H.d);
const m2 = (x: number): string => fmtFixed(x, 2);
const m3 = (x: number): string => fmtFixed(x, 3);
const vec = (v: readonly number[], d = 3): string => `(${v.map((x) => fmtSigned(x, d)).join('; ')})`;
const ratio = SHAPE.dAcross / SHAPE.sdAcross;
/** Typowy rozrzut na osiach poziomych (oś x; oś z ma podobny). */
const AXIS_SD = Math.sqrt(H.S[0][0]);
/** Trzy ilorazy „przesunięcie / rozrzut” złożone tak, jakby kierunki były niezależne. */
export const NAIVE_COMBINED = Math.hypot(SHAPE.dAlong / SHAPE.sdAlong, SHAPE.dAcross / SHAPE.sdAcross, SHAPE.dVert / SHAPE.sdVert);
/** Opcje predykcji: ile rozrzutów chmury mieści się w przesunięciu. */
const GUESS = { small: 0.2, medium: 0.5, large: 1 };

function lookOf(c: C): Look {
  const turned = c.reached('odleglosc');
  const onEnergy = c.stepId === 'energia';
  return {
    ...LOOK0,
    rot: turned ? 1 : 0,
    ellipsoids: c.reached('elipsoidy'),
    gauges: turned,
    pane: onEnergy ? 'energia' : turned ? 'poprzek' : 'osie',
    mix: turned ? 1 : 0,
    pairs: onEnergy,
    energy: c.extra,
  };
}

const term3 = (label: string, v: number, tag?: string): FormulaTerm => term(label, v, 3, tag);

// ───────────────────────────── predykcja w kroku 3 ─────────────────────────────

const predictBig: PredictTask = {
  kind: 'predykcja',
  id: '8.H7-p-duze',
  title: 'Czy przesunięcie środka jest duże?',
  prompt: `Strzałka różnicy ma ${m2(LEN)} m. Czy to duże przesunięcie, jeśli zmierzyć je w rozrzutach chmury, czyli tak, jak ją widać w jej własnym kształcie?`,
  input: {
    type: 'choice',
    options: [
      { id: 'male', text: `małe: ok. ${fmtNum(GUESS.small, 1)} rozrzutu` },
      { id: 'srednie', text: `średnie: ok. ${fmtNum(GUESS.medium, 1)} rozrzutu` },
      { id: 'duze', text: `duże: ponad ${fmtInt(GUESS.large)} rozrzut` },
    ],
  },
  hints: [
    'Rozrzut chmury jest inny w każdym kierunku: wzdłuż krawędzi stołu duży, w poprzek mały.',
    'Sprawdź, w którym kierunku biegnie większość przesunięcia, i porównaj je z rozrzutem w tym kierunku.',
    'Wyniki z osi x i z osobno wyglądają na drobiazg, ale przesunięcie leży w poprzek wąskiej chmury.',
  ],
  explanation: 'Odległość mierzymy w rozrzutach chmury w jej własnym kształcie. Przesunięcie, które na każdej osi z osobna jest drobne, w poprzek wąskiej chmury bywa duże.',
  reveal: (answer, state) => {
    const mahal = ((state as { result: { effects: Array<{ key: string; value: number }> } }).result.effects.find((e) => e.key === 'mahalanobis')?.value) ?? NaN;
    const verdict = answer === 'duze' ? 'trafione' : 'daleko';
    const truth = `${m2(mahal)} rozrzutu`;
    const comment =
      answer === 'srednie'
        ? `To porównanie ${m2(LEN)} m z rozrzutem na osiach x i z (ok. ${m2(AXIS_SD)} m), czyli ok. ${m2(LEN / AXIS_SD)} rozrzutu. Kusi, ale chmura jest wąska w poprzek, a przesunięcie biegnie właśnie w poprzek: ${m3(SHAPE.dAcross)} m przy rozrzucie ${m3(SHAPE.sdAcross)} m.`
        : answer === 'male'
          ? `Tyle wychodzi tylko wzdłuż stołu: ${m3(Math.abs(SHAPE.dAlong))} m przy rozrzucie ${m3(SHAPE.sdAlong)} m. Ale większość przesunięcia biegnie w poprzek wąskiej chmury: ${m3(SHAPE.dAcross)} m przy rozrzucie ${m3(SHAPE.sdAcross)} m.`
          : `W poprzek chmury przesunięcie wynosi ${m3(SHAPE.dAcross)} m przy rozrzucie ${m3(SHAPE.sdAcross)} m, czyli ${m2(ratio)} rozrzutu; w trzech wymiarach naraz ${m2(mahal)}.`;
    return { truthText: truth, verdict, comment };
  },
  samples: { correct: 'duze', wrong: 'male' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data, Energy>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: () =>
      `Na scenie ${fmtCount(N, 'głowa', 'głowy', 'głów')} graczy przy konsoli w Warsztacie: ${fmtInt(N_BEFORE)} z pierwszych użyć przed buildem ${BUILD} (niebieskie) i ${fmtInt(N_AFTER)} po nim (pomarańczowe). Środkowy pas pokazuje te same głowy rzucone na trzy osie, czyli odczyt, który analityk zrobiłby odruchowo: osobny [[test t Welcha]] na każdej osi. Wychodzi p = ${fmtFixed(AXIS_P[0], 2)} dla ${AXES[0]}, ${fmtFixed(AXIS_P[1], 2)} dla wysokości i ${fmtFixed(AXIS_P[2], 2)} dla ${AXES[2]}: żaden wynik nie schodzi poniżej ${fmtPct(ALPHA)}.`,
    why: 'Osie osobno nie widzą kształtu chmury. A trzy testy to także trzy szanse na fałszywy alarm (pułapka 2), więc „nic” z trzech liczb p nie jest jeszcze odpowiedzią.',
    formulas: () => [
      formula(term('szansa na choć jeden fałszywy alarm (osie niezależne)', 1 - (1 - ALPHA) ** 3, 2), ['1', '−', '(', '1', '−', term('poziom istotności', ALPHA, 2), ')', 'do trzeciej potęgi'], 'Osie są skorelowane, więc w praktyce wychodzi trochę mniej (pułapka 2).'),
    ],
    emphasize: () => ['przed', 'po'],
  },
  {
    id: 'elipsoidy',
    stage: 'miara',
    title: 'Dwie elipsoidy',
    what: () =>
      `Każdą chmurę otacza [[elipsoida rozrzutu]]: jej osie biegną tam, gdzie punkty rozchodzą się najbardziej i najmniej. Chmury leżą wzdłuż ukośnej krawędzi stołu: rozrzut wzdłuż przekątnej ${m3(SHAPE.sdAlong)} m, w poprzek ${m3(SHAPE.sdAcross)} m, w pionie ${m3(SHAPE.sdVert)} m, a [[korelacja]] x–z to ${m2(corrXZ(H.S))}. Rozrzut liczymy wspólnie dla obu chmur ([[macierz kowariancji|wspólna macierz kowariancji]]). Większe kulki to [[środek ciężkości|środki ciężkości]], strzałka łączy je: ${vec(H.d)} m, długość ${m2(LEN)} m.`,
    why: `Ta sama długość strzałki znaczy co innego wzdłuż chmury, gdzie punkty i tak się rozchodzą o ${m3(SHAPE.sdAlong)} m, i w poprzek, gdzie jest ich tylko ${m3(SHAPE.sdAcross)} m. Metry nie wystarczą: sygnał trzeba mierzyć w rozrzutach chmury.`,
    formulas: () =>
      [0, 1, 2].map((k) =>
        formula(term3(`różnica środków na osi: ${AXES[k]}`, H.d[k], 'roznica'), [term3('środek po', H.mb[k], 'srodek'), '−', '(', term3('środek przed', H.ma[k], 'srodek'), ')']),
      ),
    emphasize: () => ['elipsoida', 'srodek', 'roznica'],
  },
  {
    id: 'odleglosc',
    stage: 'miara',
    title: 'Odległość w rozrzutach i T²',
    predict: predictBig,
    what: (c) => {
      const mahal = stepOf(c.result, 'mahalanobis2');
      return `Obracamy widok tak, żeby przekątna chmury leżała poziomo. Przesunięcie rozkłada się na trzy kierunki: wzdłuż ${fmtSigned(SHAPE.dAlong, 3)} m (rozrzut ${m3(SHAPE.sdAlong)}), w poprzek ${fmtSigned(SHAPE.dAcross, 3)} m (rozrzut ${m3(SHAPE.sdAcross)}), w pionie ${fmtSigned(SHAPE.dVert, 3)} m (rozrzut ${m3(SHAPE.sdVert)}). Najważniejszy jest kierunek w poprzek: ${m3(SHAPE.dAcross)} / ${m3(SHAPE.sdAcross)} = ${m2(ratio)} rozrzutu.

[[odległość Mahalanobisa]] (Mahalanobis distance) liczy to we wszystkich kierunkach naraz: ${m2(Math.sqrt(mahal))} rozrzutu przy strzałce o długości ${m2(LEN)} m. Trzy ilorazy nie składają się tu prosto w ${m2(Math.sqrt(mahal))} (pierwiastek z sumy ich kwadratów to ${m2(NAIVE_COMBINED)}), bo wysokość głowy jest lekko powiązana z położeniem w poprzek stołu; odległość Mahalanobisa uwzględnia też to powiązanie.

Z niej powstaje [[T² Hotellinga]] (Hotelling's T²) = liczba przed × liczba po / liczba razem × odległość² = ${fmtNum((N_BEFORE * N_AFTER) / N, 1)} × ${fmtFixed(mahal, 5)} = ${m2(c.result.statistic)}.`;
    },
    why: 'To wielowymiarowy odpowiednik testu t: „sygnał przez szum” liczony w kształcie chmury. Odległość rośnie z przesunięciem, ale maleje z rozrzutem w tym kierunku, w którym przesunięcie leży.',
    formulas: (c) => {
      const mahal = stepOf(c.result, 'mahalanobis2');
      return [
        formula(term('kwadrat odległości Mahalanobisa', mahal, 5, 'roznica'), [{ label: 'różnica środków', value: LEN, text: vec(H.d), tag: 'roznica' }, '×', { label: 'odwrócona wspólna macierz kowariancji', value: mahal, text: '[macierz 3 × 3]' }, '×', { label: 'różnica środków', value: LEN, text: vec(H.d), tag: 'roznica' }], 'Mnożenie przez odwróconą macierz kowariancji to „podzielenie przez rozrzut” w trzech wymiarach naraz, z pochyleniem chmury (zob. 3.18).'),
        formula(term('T²', c.result.statistic, 2, 't2'), [term('liczba przed', N_BEFORE, 0), '×', term('liczba po', N_AFTER, 0), '/', term('liczba razem', N, 0), '×', term('kwadrat odległości Mahalanobisa', mahal, 5, 'roznica')]),
      ];
    },
    animate: {
      duration: 3,
      lead: 'Widok obraca się wzdłuż przekątnej chmury, a środkowy pas przechodzi na rzut w poprzek niej.',
      frame: (_prev, next, t) => keyImage({ ...lookOf(next), rot: ease(t), pane: 'poprzek', mix: ease(t), gauges: t > 0.9 }),
    },
    emphasize: () => ['roznica', 'poprzek', 'rozrzut'],
  },
  {
    id: 'swiat',
    stage: 'swiat',
    title: 'Wartość p: rozkład F',
    what: (c) => {
      const r = c.result;
      return `Bez efektu T² skakałoby w rozkładzie, który po przeskalowaniu daje [[rozkład F]] (F distribution). F = (liczba graczy razem − liczba wymiarów − 1) / (liczba wymiarów × (liczba graczy razem − 2)) × T² = ${fmtInt(N - 4)} / ${fmtInt(3 * (N - 2))} × ${m2(r.statistic)} = ${m2(stepOf(r, 'F'))}, przy ${fmtInt(r.df ?? NaN)} i ${fmtInt(r.df2 ?? NaN)} stopniach swobody. Pole ogona za wynikiem to [[wartość p]] = ${fmtP(r.pValue)}.`;
    },
    why: 'T² nie ma znaku (to kwadrat odległości), więc liczy się tylko prawy ogon: różnica środków może iść w dowolną stronę. Małe p mówi, że chmury o tym samym środku rzadko dałyby taki wynik.',
    formulas: (c) => {
      const r = c.result;
      const F = stepOf(r, 'F');
      return [
        formula(term('licznik', N - 4, 0), [term('liczba graczy razem', N, 0), '−', term('liczba wymiarów', 3, 0), '−', '1']),
        formula(term('mianownik', 3 * (N - 2), 0), [term('liczba wymiarów', 3, 0), '×', '(', term('liczba graczy razem', N, 0), '−', '2', ')']),
        formula(term('F', F, 2, 'f'), [term('licznik', N - 4, 0), '/', term('mianownik', 3 * (N - 2), 0), '×', term('T²', r.statistic, 2, 't2')]),
        formula(term('wartość p', r.pValue, 3, 'p'), [term('pole rozkładu F za wynikiem', r.pValue, 3, 'ogon')]),
      ];
    },
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Tasowanie etykiet',
    why: 'Tasowanie nie potrzebuje wzoru na rozkład F ani założenia o normalności, a daje ten sam wniosek. Nadal potrzebuje dwóch warunków z karty: podobnego kształtu chmur i niezależnych graczy.',
  },
  { id: 'zalozenia', stage: 'zalozenia', title: 'Założenia' },
  {
    id: 'energia',
    stage: 'miara',
    title: 'Odległość energetyczna',
    apply: (c) => energyOf(c.data.before, c.data.after, c.env.rng(STREAM_ENERGY)),
    what: (c) => {
      const e = c.extra;
      if (!e) return '';
      return `Inna miara pyta, o ile punkty z dwóch chmur są średnio dalej od siebie niż punkty wewnątrz każdej. [[odległość energetyczna]] (energy distance) = 2 × średnia odległość przed–po − średnia przed–przed − średnia po–po = 2 × ${m3(e.ab)} − ${m3(e.aa)} − ${m3(e.bb)} = ${m3(e.E)} m (średnie po wszystkich parach punktów, także punktu z samym sobą). Miara testu to liczba przed × liczba po / liczba razem × E = ${fmtNum((N_BEFORE * N_AFTER) / N, 1)} × ${m3(e.E)} = ${m2(e.stat)}. Tasujemy etykiety ${fmtInt(e.values.length)} razy, jak w poprzednim tasowaniu: w tym losowaniu p ≈ ${fmtP(e.p)}.`;
    },
    why: 'Zero wychodzi tylko wtedy, gdy chmury są takie same we wszystkim: w położeniu, rozrzucie i kształcie. Dlatego wykrywa każdą różnicę, ale płaci za to mocą: przesunięcie ukryte w wąskim kierunku ginie wśród odległości mierzonych zwykłą miarką, więc tu p jest duże. Gdy zmienia się coś innego niż środek, jest odwrotnie (pułapka 1).',
    formulas: (c) => {
      const e = c.extra;
      if (!e) return [];
      const count = Math.round(e.p * (e.values.length + 1));
      return [
        formula(term3('odległość energetyczna E', e.E, 'e'), ['2', '×', term3('średnia odległość przed–po', e.ab, 'ab'), '−', term3('średnia odległość przed–przed', e.aa, 'aa'), '−', term3('średnia odległość po–po', e.bb, 'bb')]),
        formula(term('miara testu', e.stat, 2, 'e'), [term('liczba przed × liczba po / liczba razem', (N_BEFORE * N_AFTER) / N, 1), '×', term3('E', e.E, 'e')]),
        formula(term('p z tasowań', e.p, 3, 'p'), [term('tasowania z miarą co najmniej tak dużą plus jeden', count, 0), '/', term('wszystkie tasowania plus jeden', e.values.length + 1, 0)]),
      ];
    },
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: () =>
      `Środek chmury przesunął się o ${m2(LEN)} m, a w poprzek krawędzi stołu o ${m3(SHAPE.dAcross)} m: to ${m2(ratio)} szerokości chmury (jej rozrzutu w poprzek). Wszystkie trzy wymiary naraz dają odległość Mahalanobisa ${m2(H.mahal)} rozrzutu.`,
    why: 'Wartość p mówi tylko, jak rzadko sam przypadek dałby taką różnicę. Wielkość efektu mówi, czy ma ona znaczenie: tu przesunięcie jest duże w skali chmury, choć na każdej osi z osobna wyglądało na drobiazg.',
    formulas: () => [
      formula(term('przesunięcie w poprzek w rozrzutach', ratio, 2, 'roznica'), [term3('przesunięcie w poprzek', SHAPE.dAcross, 'roznica'), '/', term3('rozrzut w poprzek', SHAPE.sdAcross, 'rozrzut')]),
    ],
    emphasize: () => ['roznica', 'rozrzut', 'poprzek'],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) =>
      `Tak, gracze stoją przy konsoli inaczej: środek chmury przesunął się o ${m2(LEN)} m, w poprzek krawędzi stołu, w stronę sąsiedniego stołu, o ${m3(SHAPE.dAcross)} m (${m2(ratio)} rozrzutu; odległość Mahalanobisa ${m2(H.mahal)}). T² = ${m2(c.result.statistic)}, p = ${fmtP(c.result.pValue)}. Trzy testy osobno (p = ${fmtFixed(AXIS_P[0], 2)}, ${fmtFixed(AXIS_P[1], 2)} i ${fmtFixed(AXIS_P[2], 2)}) tego nie widziały. Odległość energetyczna ma tu p ≈ ${fmtP(c.extra?.p ?? NaN)}, bo liczy zwykłe odległości w metrach, a w nich przesunięcie w wąskim kierunku ginie wśród rozrzutu wzdłuż stołu (krok ${steps.findIndex((s) => s.id === 'energia') + 1}). Gdyby pytanie brzmiało „czy coś zmieniło się w sposobie stania”, np. w rozproszeniu graczy, właściwa byłaby ona.`,
    why: 'Test mówi, że tak dużego przesunięcia trudno oczekiwać przy samym przypadku, ale nie wyjaśnia dlaczego: przyczyną może być też inny skład graczy w obu okresach (zob. 11.4).',
    formulas: (c) => [formula(term('T²', c.result.statistic, 2, 't2'), [term('liczba przed × liczba po / liczba razem', (N_BEFORE * N_AFTER) / N, 1), '×', term('kwadrat odległości Mahalanobisa', stepOf(c.result, 'mahalanobis2'), 5, 'roznica')])],
    emphasize: () => ['roznica', 'wynik'],
  },
];

export default buildTestCard<Data, Energy>({
  id: '8.H7',
  title: 'Konsola przesunięta — czy gracze stoją przy niej inaczej?',
  cardName: 'Hotelling i energia',
  level: 'pogłębienie',
  requires: ['3.18', '1.15', '8.B3', '8.B4', '3.16', '7.1', '7.8'],
  defaultSeed: 1,
  question: () =>
    `W buildzie ${BUILD} konsolę stanowiska w Warsztacie przesunięto o kilkanaście centymetrów i obniżono jej ekran. Zespół projektowy chce wiedzieć, czy gracze stoją teraz przy niej gdzie indziej, bo od tego zależą kolizje z sąsiednim stołem. Mamy pozycje głowy (x, wysokość, z) ${fmtInt(N_BEFORE)} graczy przed i ${fmtInt(N_AFTER)} po, każdego w chwili pierwszego użycia konsoli. Trzy testy t, po jednym na oś, dają p = ${fmtFixed(AXIS_P[0], 2)}, ${fmtFixed(AXIS_P[1], 2)} i ${fmtFixed(AXIS_P[2], 2)}: „nic”. **Czy na pewno nic?**`,
  data: () => lessonData(),
  test: (d) => hotellingT2(d.before, d.after),
  card: {
    pytanie: 'stoją inaczej?',
    dane: `${fmtInt(N_BEFORE)} + ${fmtInt(N_AFTER)} graczy`,
    miara: { value: (c) => `T² = ${m2(c.result.statistic)}`, at: 'odleglosc' },
    efekt: `${m2(H.mahal)} rozrzutu`,
  },
  nullDist: { ...fNull(), observed: (r) => stepOf(r, 'F'), digits: 2 },
  simulation: {
    kind: 'permutation',
    name: 'tasowanie etykiet',
    resamples: RESAMPLES,
    axis: 'null',
    draw: drawPerData((d: Data) => permutedF(d.before, d.after)),
    observed: (_d, r) => stepOf(r, 'F'),
    tails: 'greater',
    lead: `Tasujemy etykiety „przed” i „po” między ${fmtInt(N)} graczami i liczymy F od nowa — histogram rośnie na tle rozkładu F.`,
  },
  assumptions: [
    { short: 'podobny kształt chmur', text: 'obie chmury mają podobny kształt i rozrzut: wspólna macierz kowariancji to uśrednienie, które przy różnych rozrzutach i różnych liczebnościach kłamie (zadanie 3);' },
    { short: 'rozkład bliski normalnemu', text: 'pozycje mają w przybliżeniu normalny rozkład wielowymiarowy; tasowanie tego nie potrzebuje;' },
    { short: 'gracze niezależni', text: 'gracze są niezależni: jeden gracz to jeden punkt, jego pierwsze użycie konsoli.' },
  ],
  steps,
  scene: (c) => keyImage(lookOf(c)),
  caption: (c) =>
    c.reached('swiat')
      ? 'Górny pas — chmury; środkowy — rzut w poprzek chmury albo tasowania; dolny — świat bez efektu.'
      : 'Górny pas: Warsztat z góry pod kątem (powiększenie ×4), niebieskie głowy przed, pomarańczowe po; środkowy: te same głowy rzucone na osie.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
