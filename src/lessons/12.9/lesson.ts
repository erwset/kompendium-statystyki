/**
 * LEKCJA 12.9 „Kierunki” — średni kierunek patrzenia przez strzałki, rozrzut kołowy, rozkład von Misesa, kierunki w 3D
 * (docs/specs/12.9.md). Dane Tarasu i Areny są stałe; od ziarna zależą tylko kropki „wylosowane z modelu” w kroku 3
 * oraz losowania piaskownicy.
 *
 * Stan = faza kroku + dane (kąty graczy) + κ z suwaka i kierunki wylosowane z modelu. Wszystko, co widać, liczone ze stanu.
 */
import { fmtCount, fmtDeg, fmtFixed, fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, ParamDef, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  ARENA,
  ARENA_PITCH,
  ARENA_YAW,
  ARENA_YAWS,
  DEG_PER_RAD,
  KAPPA_DEFAULT,
  KAPPA_MAX,
  KAPPA_TARAS,
  KAPPA_ZESTAW2,
  SIM_N,
  TARAS,
  ZESTAW2,
  arenaDirs,
  circStats,
  dir3,
  kappaOf,
  modelR,
  modelSdDeg,
  simAngles,
  spanDeg,
  stepNo,
  type Circ,
} from './model';
import { CAM_DISC, arenaTable, cameraShifted, discScene, dzwonScene, rozrzutScene, sphereScene, tarasFrame, tarasView } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export const DEFAULT_SEED_X = 9;

export interface State {
  phase: 0 | 1 | 2 | 3 | 4 | 5;
  angles: readonly number[];
  angles2: readonly number[];
  kappa: number;
  /** Kierunki wylosowane z modelu von Misesa o średnim kierunku Tarasu i skupieniu κ (stopnie 0…360). */
  sim: readonly number[];
}

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

/** Kierunek 0…360° (jedno miejsce, bez zbędnych zer). */
export const d1 = (x: number): string => fmtDeg(x, 1, { wrap: true });
export const r3 = (x: number): string => fmtFixed(x, 3);
const degList = (xs: readonly number[]): string => fmtList(xs.map((a) => `${fmtInt(a)}°`));
/** Składowa wektora z 4 miejscami; zero z błędu zaokrąglenia zapisujemy jako „0”. */
export const c4 = (x: number): string => fmtNum(Math.abs(x) < 5e-5 ? 0 : x, 4);
const TARAS_C = circStats(TARAS);
const ZESTAW2_C = circStats(ZESTAW2);
const CAP_ANIM = 'Każda strzałka ma długość 1. Łańcuch ułożony głowa do ogona kończy się w wypadkowej.';

const CAP = {
  start: 'Tarcza kierunków na podłodze wejścia na Taras: 0° to kierunek na widok, kąt rośnie zgodnie z ruchem wskazówek zegara (patrząc z góry).',
  strzalki: (c: Circ): string => `Niebieskie strzałki: gracze. Fioletowa: średni kierunek ${d1(c.meanDeg)}. Pomarańczowa: zwykła średnia kątów z panelu, ${d1(c.plainMean)}.`,
  rozrzut: 'Na każdej tarczy: niebieskie strzałki to gracze, fioletowa to średnia strzałka, jasnoniebieski łuk to odchylenie kołowe w obie strony od średniego kierunku.',
  dzwon: (k: number): string => `Krzywa nad okręgiem (jasnoniebieska): im wyżej, tym częściej taki kierunek. Kropki: ${fmtCount(SIM_N, 'kierunek', 'kierunki', 'kierunków')} wylosowanych z modelu o κ = ${fmtFixed(k, 1)}.`,
  sfera: 'Sfera kierunków wokół głowy obserwatora. Niebieskie strzałki: gracze. Pomarańczowa: osobne średnie. Fioletowa: suma wektorów.',
  odpowiedz: 'Taras: niebieskie strzałki to gracze, fioletowa średni kierunek, pomarańczowa zwykła średnia z panelu, łuk to odchylenie kołowe.',
};

// ───────────────────────────── wzory ─────────────────────────────

const nTerm = (n: number) => ({ label: 'liczba strzałek', value: n, text: fmtInt(n) });

export function meanFormulas(s: State): LiveFormula[] {
  const c = circStats(s.angles);
  const cosT = { label: 'średnia z cosinusów (w przód)', value: c.meanCos, text: fmtFixed(c.meanCos, 4), tag: 'srednia' };
  const sinT = { label: 'średnia z sinusów (w prawo)', value: c.meanSin, text: fmtFixed(c.meanSin, 4), tag: 'srednia' };
  return [
    { result: cosT, expr: [{ label: 'suma cosinusów', value: c.sumCos, text: fmtFixed(c.sumCos, 4), tag: 'gracze' }, '/', nTerm(c.n)] },
    { result: sinT, expr: [{ label: 'suma sinusów', value: c.sumSin, text: fmtFixed(c.sumSin, 4), tag: 'gracze' }, '/', nTerm(c.n)] },
    {
      result: { label: 'średni kierunek', value: c.meanDeg, text: d1(c.meanDeg), tag: 'srednia' },
      expr: ['kąt strzałki o składowych (', cosT, ';', sinT, ')'],
      note: `Strzałka idzie ${fmtFixed(c.meanCos, 4)} w przód i ${fmtFixed(c.meanSin, 4)} w prawo. Stosunek „w prawo / w przód” = ${fmtFixed(c.meanSin, 4)} / ${fmtFixed(c.meanCos, 4)} = ${fmtFixed(c.meanSin / c.meanCos, 4)}. Kąt o takim stosunku zwraca funkcja arcus tangens (w kalkulatorze tan⁻¹ albo atan, w Pythonie \`np.arctan2(w_prawo, w_przód)\`): arcus tangens (${fmtFixed(c.meanSin / c.meanCos, 4)}) = ${d1(c.meanDeg)}. Gdy strzałka wskazuje do tyłu (w przód mniejsze od zera), do wyniku arcus tangensa dodaj 180°.`,
    },
  ];
}

const degPerRad = { label: 'stopni w jednym radianie', value: DEG_PER_RAD, text: fmtFixed(DEG_PER_RAD, 1) };

/** Wzory kroku 2 dla jednego zestawu kątów: R̄, wariancja kołowa (tylko dla pierwszego), odchylenie kołowe w stopniach. */
export function spreadFormulas(c: Circ, withVariance: boolean): LiveFormula[] {
  const rT = { label: 'R̄', value: c.rbar, text: r3(c.rbar), tag: 'srednia' };
  const out: LiveFormula[] = [{ result: { ...rT, label: 'R̄ (średnia długość wypadkowej)' }, expr: [{ label: 'długość wypadkowej', value: c.len, text: r3(c.len), tag: 'gracze' }, '/', nTerm(c.n)] }];
  if (withVariance) out.push({ result: { label: 'wariancja kołowa', value: c.variance, text: r3(c.variance) }, expr: ['1', '−', rT] });
  out.push({
    result: { label: 'odchylenie kołowe', value: c.sdDeg, text: d1(c.sdDeg), tag: 'rozrzut' },
    expr: ['pierwiastek z (−2 × logarytm naturalny z', rT, ') ×', degPerRad],
    note: `W radianach to ${r3(c.sdRad)}; razy ${degPerRad.text} daje stopnie. „ln” to [[logarytm naturalny]]; liczymy go z dokładnego R̄.`,
  });
  return out;
}

export function kappaFormulas(s: State): LiveFormula[] {
  if (s.kappa < 1) return [];
  const root = Math.round(Math.sqrt(s.kappa) * 1000) / 1000;
  const approx = 1 / root;
  return [
    {
      result: { label: 'odchylenie kołowe (przybliżenie dla dużego κ)', value: approx, text: `${fmtFixed(approx, 3)} rad`, tag: 'dzwon' },
      expr: ['1', '/', { label: 'pierwiastek z κ', value: root, text: fmtFixed(root, 3) }],
      note: `To ${fmtFixed(approx * DEG_PER_RAD, 1)}°. Dokładne odchylenie kołowe modelu o κ = ${fmtFixed(s.kappa, 1)} wynosi ${fmtFixed(modelSdDeg(s.kappa), 1)}°; im mniejsze κ, tym gorsze przybliżenie.`,
    },
  ];
}

export function vectorFormulas(): LiveFormula[] {
  const ys = arenaDirs(ARENA_PITCH).map((d) => d[1]);
  const terms = ys.map((y, i) => ({ label: `składowa pionowa gracza ${i + 1}`, value: y, text: fmtFixed(y, 4), tag: 'gracze' }));
  const sumT = { label: 'suma składowych pionowych', value: ARENA.sum[1], text: fmtFixed(ARENA.sum[1], 4), tag: 'srednia' };
  return [
    { result: sumT, expr: [terms[0], '+', terms[1], '+', terms[2]], note: `Składowa pionowa gracza to sinus jego pochylenia: sinus ${fmtInt(ARENA_PITCH)}° = ${fmtFixed(ys[0], 4)}.` },
    { result: { label: 'R̄ wektorów', value: ARENA.rbar, text: r3(ARENA.rbar), tag: 'srednia' }, expr: [sumT, '/', { label: 'liczba graczy', value: ARENA.n, text: fmtInt(ARENA.n) }] },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_DIR = '12.9-p-kierunek';
export const PREDICT_SPREAD = '12.9-p-rozrzut';
const PLAIN_ROUND = fmtInt(Math.floor(TARAS_C.plainMean));

const predictDir: PredictTask = {
  kind: 'predykcja', id: PREDICT_DIR, title: 'gdzie wypadnie średni kierunek',
  prompt: `Osiem kierunków patrzenia graczy na Tarasie: ${degList(TARAS)} (0° to kierunek na widok, kąt rośnie zgodnie z ruchem wskazówek zegara, patrząc z góry). **W którą stronę patrzą średnio ci gracze?**`,
  input: {
    type: 'choice',
    options: [
      { id: 'zero', text: 'Ok. 0°: na widok' },
      { id: 'bok', text: `Ok. ${PLAIN_ROUND}°: w bok i do tyłu` },
      { id: 'tyl', text: 'Ok. 180°: plecami do widoku' },
    ],
  },
  hints: [
    'Każdy kąt to strzałka o długości 1. Wyobraź sobie wszystkie strzałki narysowane z jednego punktu: dokąd wskazują?',
    'Kąty tuż przed 360° to strzałki skręcone nieco w lewo od widoku, a kąty tuż po 0° nieco w prawo. Skręty w obie strony prawie się znoszą.',
    `Średnia z cosinusów (w przód) to ${fmtFixed(TARAS_C.meanCos, 4)}, a średnia z sinusów (w prawo) ${fmtFixed(TARAS_C.meanSin, 4)}. Strzałka o takich składowych idzie prawie prosto do przodu i skręca o ${d1(TARAS_C.meanDeg)}.`,
  ],
  explanation: 'Średni kierunek to kierunek średniej strzałki: uśredniamy strzałki, a nie kąty zapisane jako liczby.',
  reveal: (answer, state) => {
    const c = circStats((state as State).angles);
    const truthText = d1(c.meanDeg);
    if (answer === 'zero') return { truthText, verdict: 'trafione', comment: `Tak. Strzałki prawie się pokrywają, więc średni kierunek leży przy 0°: dokładnie ${truthText}.` };
    const tail = `Kąty tuż przed 360° i tuż po 0° leżą na kole obok siebie. Średni kierunek to ${truthText}.`;
    if (answer === 'bok') return { truthText, verdict: 'daleko', comment: `Tak liczy panel: dodaje kąty jak zwykłe liczby i dostaje ${d1(c.plainMean)}. ${tail}` };
    return { truthText, verdict: 'daleko', comment: `Za plecami nie wskazuje żadna strzałka. ${tail}` };
  },
  samples: { correct: 'zero', wrong: 'bok' },
};

const SPREAD_SPAN = spanDeg(ZESTAW2);
const SPREAD_DEVS = ZESTAW2.map((a) => ((a - ZESTAW2_C.meanDeg + 540) % 360) - 180);

export function spreadVerdict(guess: number, truth: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - truth);
  if (d <= 5) return 'trafione';
  return d <= 12 ? 'blisko' : 'daleko'; // rozstęp (nazwana pomyłka) leży daleko poza progiem „blisko”
}

const predictSpread: PredictTask = {
  kind: 'predykcja', id: PREDICT_SPREAD, title: 'rozrzut drugiego zestawu',
  prompt: `Drugi zestaw ma pięć kierunków: ${degList(ZESTAW2)}. Średni kierunek jest ten sam co poprzednio (${d1(ZESTAW2_C.meanDeg)}), ale kierunki są rozrzucone szerzej. **Ile stopni wynosi typowy rozrzut kierunków wokół średniego?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: SPREAD_SPAN, step: 1, format: (v) => `${fmtInt(v)}°` },
  hints: [
    'Rozrzut to typowa odległość kierunku od średniego, a nie odległość między skrajnymi kierunkami.',
    `Odległości kierunków od średniego to ${fmtList(SPREAD_DEVS.map((d) => `${fmtInt(Math.abs(d))}°`))}. Typowa odległość leży między najmniejszą a największą z nich.`,
    `Średnia z cosinusów to ${fmtFixed(ZESTAW2_C.meanCos, 4)}, a z sinusów ${fmtNum(Math.abs(ZESTAW2_C.meanSin) < 5e-5 ? 0 : ZESTAW2_C.meanSin, 4)}, więc długość średniej strzałki wynosi ${r3(ZESTAW2_C.rbar)}. Rozrzut w stopniach = pierwiastek z (−2 × logarytm naturalny z ${r3(ZESTAW2_C.rbar)}) ≈ ${r3(ZESTAW2_C.sdRad)} rad, czyli ${d1(ZESTAW2_C.sdDeg)}.`,
  ],
  explanation: 'Typowy rozrzut kierunków wokół średniego, w stopniach, liczy się z długości średniej strzałki R̄.',
  reveal: (answer, state) => {
    const c = circStats((state as State).angles2);
    const g = Number(answer);
    const verdict = spreadVerdict(g, c.sdDeg);
    const truthText = d1(c.sdDeg);
    const comment = verdict === 'trafione' ? `Dobre oko. Średnia strzałka tego zestawu ma długość ${r3(c.rbar)}, a to daje rozrzut ${truthText}. W tym kroku nazwiemy go odchyleniem kołowym.`
      : g >= 0.8 * SPREAD_SPAN ? `To prawie rozstęp zestawu (${fmtInt(SPREAD_SPAN)}°). Rozrzut to typowa odległość od średniego kierunku, a nie odległość między skrajnymi kierunkami. Wychodzi ${truthText}.`
      : `Rozrzut tego zestawu to ${truthText}: średnia strzałka ma długość ${r3(c.rbar)} (strzałki znoszą się częściowo), a rozrzut w stopniach liczymy z tej długości wzorem z kroku ${stepNo('rozrzut')}.`;
    return { truthText, verdict, comment };
  },
  samples: { correct: Math.round(ZESTAW2_C.sdDeg), wrong: SPREAD_SPAN },
};

// ───────────────────────────── kroki ─────────────────────────────

const params: ParamDef[] = [
  { id: 'kappa', label: 'Skupienie κ (kappa)', help: '0 — wszystkie kierunki równie częste; im więcej, tym węższy dzwon.', kind: 'slider', default: KAPPA_DEFAULT, min: 0, max: KAPPA_MAX, step: 0.1, format: (v) => fmtFixed(v, 1) },
];

const setup = (env: Env): State => {
  const kappa = kappaOf(env.params);
  return { phase: 0, angles: TARAS, angles2: ZESTAW2, kappa, sim: simAngles(env, kappa, TARAS_C.meanDeg) };
};

const naiveDir = (): Vec3 => dir3(ARENA_YAW.plainMean, ARENA_PITCH);

const view = (s: State): SceneSpec => {
  const c = circStats(s.angles);
  switch (s.phase) {
    case 0: return tarasView(s.angles, 0, CAP.start);
    case 1: return tarasView(s.angles, 1, CAP.strzalki(c));
    case 2: return rozrzutScene('Taras', 'drugi zestaw', CAP.rozrzut, (x) => `R̄ ${r3(x.rbar)} · odchylenie kołowe ${d1(x.sdDeg)}`);
    case 3: return dzwonScene(c.meanDeg, s.kappa, s.sim, CAP.dzwon(s.kappa));
    case 4: return sphereScene(arenaDirs(ARENA_PITCH), { arrows: true, naive: naiveDir(), mean: ARENA.mean, rbar: ARENA.rbar, caption: CAP.sfera, overlays: [arenaTable(ARENA_PITCH)] });
    default: return discScene(s.angles, {
      ticks: 'all', mean: true, naive: c.plainMean, arc: true, r: 2.2, caption: CAP.odpowiedz,
      cam: cameraShifted({ ...CAM_DISC, viewWidth: 12.4 }, 2.6), overlays: [answerTable(c)],
    });
  }
};


function answerTable(c: Circ): OverlaySpec {
  return {
    kind: 'table', id: 'odpowiedz', title: 'Panel i poprawny wynik', columns: ['panel', 'poprawnie'], placement: 'corner',
    rows: [
      { header: 'Taras: średni kierunek', cells: [{ text: d1(c.plainMean), tag: 'zla', strong: true }, { text: d1(c.meanDeg), tag: 'srednia', strong: true }] },
      { header: 'Taras: rozrzut', cells: [{ text: `±${fmtDeg(c.plainSd, 1)}`, tag: 'zla' }, { text: `${d1(c.sdDeg)} (R̄ ${r3(c.rbar)})`, tag: 'rozrzut' }] },
      { header: 'Arena: średni kierunek', cells: [{ text: `odchylenie ${fmtDeg(ARENA_YAW.plainMean, 1)}, pochylenie ${fmtDeg(ARENA_PITCH, 1)}`, tag: 'zla' }, { text: 'pionowo w górę', tag: 'srednia' }] },
      { header: 'Arena: R̄', cells: [{ text: `odchyleń ${r3(ARENA_YAW.rbar)}` }, { text: r3(ARENA.rbar), tag: 'srednia' }] },
    ],
  };
}

const steps: Array<Step<State>> = [
  {
    id: 'strzalki', title: 'Strzałki zamiast liczb', predict: predictDir,
    what: (s) => {
      const c = circStats(s.angles);
      return `Każdy kąt zamieniamy na strzałkę o długości 1: *w przód* (na widok) to cosinus kąta, *w prawo* to sinus kąta. Układamy ${fmtCount(c.n, 'strzałkę', 'strzałki', 'strzałek')} jedną za drugą, głowa do ogona. Droga od początku do końca łańcucha to **wypadkowa** (resultant), czyli suma strzałek; ma długość ${r3(c.len)}. Dzielimy ją przez liczbę strzałek i dostajemy średnią strzałkę o długości ${r3(c.rbar)}, skierowaną na ${d1(c.meanDeg)}. To jest [[średni kierunek]] (mean direction).\n\nPanel dodał same kąty i podzielił przez ${fmtInt(c.n)}: ${d1(c.plainMean)}. Na scenie to pomarańczowa strzałka, a średni kierunek to fioletowa.`;
    },
    why: (s) => `To są [[dane kołowe]] (circular data): po największym kącie wraca najmniejszy, więc ${fmtInt(s.angles[0])}° i ${fmtInt(s.angles[1])}° to prawie ten sam kierunek. Strzałki o tym wiedzą, liczby nie. Dlatego średnią liczymy ze strzałek, a nie z kątów. Następny krok mierzy, jak bardzo strzałki się rozjeżdżają.`,
    formulas: meanFormulas,
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 6,
      lead: 'Każdy kąt staje się strzałką, strzałki układają się w łańcuch, a łańcuch kurczy się do jednej średniej strzałki.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next) : tarasFrame(next.angles, t, CAP_ANIM)),
    },
  },
  {
    id: 'rozrzut', title: 'Rozrzut kierunków', predict: predictSpread,
    what: (s) => {
      const a = circStats(s.angles), b = circStats(s.angles2);
      return `Mierzymy, jak bardzo strzałki się rozjeżdżają. **R̄** (średnia długość wypadkowej, mean resultant length) to długość wypadkowej podzielona przez liczbę strzałek: równa 1, gdy wszystkie strzałki wskazują to samo, i 0, gdy się znoszą. Na Tarasie R̄ wynosi ${r3(a.rbar)}. Stąd [[wariancja kołowa]] (circular variance) ${r3(a.variance)} i [[odchylenie kołowe]] (circular standard deviation) ${d1(a.sdDeg)}. Łuk na tarczy pokazuje to odchylenie w obie strony od średniego kierunku.\n\nDrugi zestaw (${degList(s.angles2)}) ma ten sam średni kierunek ${d1(b.meanDeg)}, ale R̄ ${r3(b.rbar)} i odchylenie kołowe ${d1(b.sdDeg)}. Zwykłe [[odchylenie standardowe]] samych kątów Tarasu dałoby ${fmtDeg(a.plainSd, 1)}: liczbę bez sensu.`;
    },
    why: (s) => `Dostajemy rozrzut w stopniach, który da się porównać między strefami: zamiast „±${fmtInt(circStats(s.angles).plainSd)}°” liczba zgodna z tym, co widać na tarczy. R̄ mówi też, czy średni kierunek w ogóle coś znaczy: przy R̄ bliskim 0 strzałki się znoszą i kierunek jest przypadkowy.`,
    formulas: (s) => [...spreadFormulas(circStats(s.angles), true), ...spreadFormulas(circStats(s.angles2), false)],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'dzwon', title: 'Kołowy dzwon', controls: ['kappa'],
    what: (s) => {
      const sim = circStats(s.sim);
      return `Kierunki skupione wokół jednego zwrotu często opisuje [[rozkład von Misesa]] (von Mises distribution): odpowiednik [[rozkład normalny|rozkładu normalnego]] na okręgu. Krzywa nad okręgiem pokazuje, jak często pojawia się każdy kierunek. Jej [[parametr skupienia]] (concentration parameter) κ (kappa) mówi, jak ciasno kierunki trzymają się średniego. Dla Tarasu κ = ${fmtFixed(KAPPA_TARAS, 1)}, dla drugiego zestawu κ = ${fmtFixed(KAPPA_ZESTAW2, 1)} (dobrane tak, by model miał takie samo R̄ jak dane).\n\nPrzy κ = 0 krzywa jest płaska: wszystkie kierunki równie częste. Im większe κ, tym węższy dzwon. Kropki to ${fmtCount(SIM_N, 'kierunek', 'kierunki', 'kierunków')} wylosowanych z modelu o κ = ${fmtFixed(s.kappa, 1)}: w tym losowaniu mają R̄ ${r3(sim.rbar)}, a model o tym κ ma R̄ ${r3(modelR(s.kappa))}. Suwak κ zmienia krzywą i kropki.`;
    },
    why: 'To model, z którego można losować kierunki (piaskownica) i na którym porównuje się grupy jedną liczbą κ zamiast listy kątów. Dla dużego κ odchylenie kołowe jest bliskie 1 / pierwiastek z κ radianów, więc κ i rozrzut niosą tę samą informację.',
    formulas: kappaFormulas,
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'sfera', title: 'Kierunki w 3D',
    what: () => {
      const naive = fmtDeg(ARENA_YAW.plainMean, 1);
      return `Przejeżdżamy do Areny. Trzej gracze stoją wokół hologramu nad środkiem sali i patrzą w górę pod kątem ${fmtInt(ARENA_PITCH)}° nad poziomem, z trzech stron (odchylenie ${degList(ARENA_YAWS)}). Każdy kierunek to punkt na półprzezroczystej sferze: koniec strzałki o długości 1, która wychodzi z głowy obserwatora.\n\nOsobne średnie: pochylenie ${fmtInt(ARENA_PITCH)}°, ale strzałki odchylenia się znoszą (R̄ odchyleń = ${r3(ARENA_YAW.rbar)}), więc średniego odchylenia nie ma. Zwykła średnia odchyleń dałaby ${naive}, to pomarańczowa strzałka.\n\nWektorami: kierunek to trójka (w bok; w górę; w przód), gdzie w górę = sinus pochylenia, w przód = cosinus pochylenia × cosinus odchylenia, w bok = cosinus pochylenia × sinus odchylenia. Każdy gracz ma składową pionową ${fmtFixed(ARENA.sum[1] / ARENA.n, 4)}, a poziome się znoszą. Suma wektorów to (${c4(ARENA.sum[0])}; ${c4(ARENA.sum[1])}; ${c4(-ARENA.sum[2])}), średni kierunek to pionowo w górę, R̄ = ${fmtFixed(ARENA.len, 4)} / ${fmtInt(ARENA.n)} = ${r3(ARENA.rbar)}.`;
    },
    why: 'W 3D dodajemy wektory. Kąty uśredniamy dopiero wtedy, gdy kierunki leżą blisko poziomu i nie przechodzą przez „biegun” (kierunek pionowo w górę), bo przy patrzeniu w górę wszystkie odchylenia są tym samym kierunkiem. Rozkład von Misesa na sferze nazywa się rozkładem von Misesa–Fishera (von Mises–Fisher distribution), a κ znów mówi, jak ciasno kierunki trzymają się średniego.',
    formulas: vectorFormulas,
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const c = circStats(s.angles);
      return `Gracze na Tarasie patrzą na widok: średni kierunek ${d1(c.meanDeg)}, odchylenie kołowe ${d1(c.sdDeg)}, R̄ ${r3(c.rbar)}. Panel pomylił się dwa razy: zwykła średnia kątów dała ${d1(c.plainMean)}, a zwykłe odchylenie standardowe ${fmtDeg(c.plainSd, 1)}. W Arenie gracze patrzą prosto na hologram: średni kierunek pionowo w górę, R̄ ${r3(ARENA.rbar)}; osobne średnie dały odchylenie ${fmtDeg(ARENA_YAW.plainMean, 1)} i pochylenie ${fmtDeg(ARENA_PITCH, 1)}. Tabela zestawia liczby z panelu z poprawnymi.`;
    },
    formulas: (s) => [spreadFormulas(circStats(s.angles), false)[0], vectorFormulas()[1]],
    why: 'Do raportu idą kierunek i rozrzut (R̄) zamiast dwóch błędnych liczb z panelu. Zostaje pytanie, czy takie skupienie jest większe, niż dałby przypadek: na nie odpowiada test Rayleigha (lekcja 8.H8).',
    apply: (s) => ({ ...s, phase: 5 }),
  },
];

const lesson: Lesson<State> = {
  id: '12.9',
  title: `Średni kierunek patrzenia ${fmtNum(TARAS_C.plainMean, 1)}° — gracze odwracają się od widoku?`,
  part: 12,
  level: 'pogłębienie',
  requires: ['0.2', '8.H8'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Projektant Tarasu sprawdza, czy gracze po wejściu patrzą na nowy widok (przed sobą, 0°). Panel liczy „średni kierunek patrzenia” z kolumny \`odchylenie_stopnie\` dla ${fmtCount(TARAS.length, 'gracza', 'graczy', 'graczy')}: ${degList(TARAS)}. Pokazuje ${fmtDeg(TARAS_C.plainMean, 1)} oraz „rozrzut ±${fmtInt(TARAS_C.plainSd)}°”. Wniosek z panelu: „gracze patrzą w bok i do tyłu, rozrzut ogromny”.\n\nA w Arenie drugi panel uśrednia osobno odchylenie i pochylenie głowy graczy patrzących na hologram nad środkiem sali i rysuje „średni kierunek”: odchylenie ${fmtDeg(ARENA_YAW.plainMean, 1)}, pochylenie ${fmtDeg(ARENA_PITCH, 1)} w górę. Jak naprawdę policzyć średni kierunek, rozrzut kierunków i średni kierunek w 3D?`,
  params,
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
