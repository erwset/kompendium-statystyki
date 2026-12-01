/**
 * LEKCJA 8.H2 „Test najbliższego sąsiada (Clarka–Evansa)” — karta testu na wspólnym szablonie (src/engine/testCard,
 * docs/KARTA-TESTU.md). Specyfikacja: docs/specs/8.H2.md. Ten plik: kroki karty, wiersze nakładki, świat bez efektu
 * w skali średniej odległości (dzwon wzoru bez ścian) i symulacja w bryle Warsztatu; kluczowy obraz — scene.ts.
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { buildTestCard, drawPerData, formula, normalPdf, stepOf, term, type CardCtx, type CardState, type CardStep, type ContinuousNull } from '../../engine/testCard';
import type { ActorSpec, LabelItem, LiveFormula, PredictTask } from '../../engine/types';
import { clarkEvans, nearestNeighborDistances } from '../../stats/htest';
import { BORDER_MIN_USED, CELL, DEFAULT_SEED_H2, borderBuffer, borderMinEvents, PAIR_MAX, QUADRAT, SIM_RESAMPLES, TABLES, VOLUME, WARSZTAT, C3, SD_RATIO, ceTest, formulaFor, lessonData, meanOf, neighbours, uniformMeanDraw, type Data } from './model';
import { STEP_FRAME, STEP_LEFT, STEP_NOTE_Y, STEP_SCALE, STEP_TITLE_Y, VIEW_OBLIQUE, projector, spinView, zoneActors, type View3 } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { TASK_ORDER, extraTasks, fixedTasks } from './tasks';
import { traps } from './traps';

type C = CardCtx<Data>;

const size = (k: number): number => WARSZTAT.max[k] - WARSZTAT.min[k];
const dims = (): string => [0, 1, 2].map((k) => fmtInt(size(k))).join(' × ');
const nOf = (c: C): number => c.data.points.length;
const fOf = (c: C) => formulaFor(nOf(c), VOLUME);
const nnOf = (c: C) => neighbours(c.data.points);
const observed = (c: C): number => stepOf(c.result, 'observedMean');
const przenikan = (n: number): string => fmtCount(n, 'przenikanie', 'przenikania', 'przenikań');
/** Liczby pokazywane w krokach (zaokrąglenia, z których liczymy dalej). */
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const simMean = (c: C): number => (c.sim ? meanOf(c.sim.values) : NaN);

// ───────────────────────────── kluczowy obraz ─────────────────────────────

function keyImage(c: C, view: View3 = VIEW_OBLIQUE, grow?: number): ActorSpec[] {
  const proj = projector(STEP_FRAME, WARSZTAT, view, STEP_SCALE);
  const nn = nnOf(c);
  const shown = c.reached('odcinki') || grow !== undefined;
  const actors = zoneActors({
    id: 'warsztat',
    box: WARSZTAT,
    proj,
    scale: STEP_SCALE,
    points: c.data.points,
    nb: nn.nb,
    dist: nn.dist,
    grow: grow ?? 1,
    segOpacity: shown ? 1 : 0,
    tables: TABLES,
    ballSize: 0.18,
    info: (i) => (c.reached('odcinki') ? `zdarzenie ${fmtInt(i + 1)}: sąsiad ${fmtFixed(nn.dist[i], 2)} m` : `zdarzenie ${fmtInt(i + 1)}`),
  });
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [STEP_LEFT, STEP_TITLE_Y, 0], text: `Warsztat ${dims()} m: ${przenikan(nOf(c))}`, style: 'title', anchor: 'left', keepLit: true },
    {
      key: 'notka',
      pos: [STEP_LEFT, STEP_NOTE_Y, 0],
      text: c.reached('odcinki') ? `pomarańczowe: sąsiad bliżej niż ${fmtNum(PAIR_MAX)} m (${fmtInt(nn.close)} z ${fmtInt(nOf(c))})` : `szary odczyt, test zliczeń: p = ${fmtFixed(QUADRAT.pValue, 2)}`,
      style: 'muted',
      anchor: 'left',
      keepLit: true,
    },
  ];
  actors.push({ kind: 'labels', id: 'warsztat-podpisy', items: labels });
  return actors;
}

// ───────────────────────────── świat bez efektu: dzwon wzoru w skali średniej odległości ─────────────────────────────

const F0 = formulaFor(lessonData().points.length, VOLUME);
const meanNull: ContinuousNull = {
  kind: 'continuous',
  name: () => `dzwon wzoru bez ścian (środek ${fmtFixed(F0.expected, 3)} m, błąd ${fmtFixed(F0.se, 3)} m)`,
  short: () => 'dzwon wzoru',
  axisTitle: 'średnia odległość [m]',
  statLabel: 'średnia',
  observed: (r) => stepOf(r, 'observedMean'),
  tails: 'less',
  digits: 3,
  domain: () => [0.6, 1.5],
  pdf: (x) => normalPdf((x - F0.expected) / F0.se) / F0.se,
};

// ───────────────────────────── wzory ─────────────────────────────

const meanFormula = (c: C): LiveFormula => {
  const nn = nnOf(c);
  return formula(term('średnia odległość', nn.mean, 3, 'odcinek'), [term('suma odległości', nn.sum, 2), '/', term('liczba zdarzeń', nOf(c), 0)]);
};

function expectedFormulas(c: C): LiveFormula[] {
  const f = fOf(c);
  return [
    formula(term('gęstość', f.density, 3), [term('liczba zdarzeń', f.n, 0), '/', term('objętość [m³]', f.volume, 0)]),
    formula(term('oczekiwana średnia', r3(C3) / r3(f.cbrtDensity), 3, 'oczekiwana'), [term('stała dla 3D', C3, 3), '/', term('pierwiastek sześcienny z gęstości', f.cbrtDensity, 3)]),
  ];
}

function zFormulas(c: C): LiveFormula[] {
  const f = fOf(c);
  const obs = observed(c);
  const sd = r3(SD_RATIO) * r3(f.expected);
  const se = r3(sd) / r3(Math.sqrt(f.n));
  const z = (r3(obs) - r3(f.expected)) / r3(se);
  return [
    formula(term('R', r3(obs) / r3(f.expected), 2, 'r'), [term('średnia zaobserwowana', obs, 3), '/', term('oczekiwana', f.expected, 3)]),
    formula(term('odchylenie odległości przy przypadku', sd, 3), [term('stała dla 3D', SD_RATIO, 3), '×', term('oczekiwana', f.expected, 3)]),
    formula(term('błąd średniej', se, 3), [term('odchylenie odległości', sd, 3), '/', term('pierwiastek z liczby zdarzeń', Math.sqrt(f.n), 3)]),
    formula(term('z', z, 2, 'z'), ['(', term('zaobserwowana', obs, 3), '−', term('oczekiwana', f.expected, 3), ')', '/', term('błąd', se, 3)]),
    formula(term('wartość p (strona „skupione”)', c.result.pValue, 3, 'p'), [term('pole dzwonu na lewo od z', c.result.pValue, 3, 'ogon')]),
  ];
}

const simPFormula = (c: C): LiveFormula[] =>
  c.sim ? [formula(term('wartość p z symulacji', c.sim.pValue, 3, 'symulacja'), [term('(rozsiania co najmniej tak skrajne + 1)', c.sim.extreme + 1, 0), '/', term('(rozsiania + 1)', c.sim.values.length + 1, 0)])] : [];

/** Założenie o ścianach: dane stałe, więc liczby pasa liczone raz z modelu. */
const WALLS_TEXT = (() => {
  const n = lessonData().points.length;
  const buffer = borderBuffer(n, VOLUME);
  const half = (WARSZTAT.max[1] - WARSZTAT.min[1]) / 2;
  const from = borderMinEvents(WARSZTAT);
  const tail = Number.isFinite(from) ? ` (w piaskownicy średnio co najmniej ${fmtInt(BORDER_MIN_USED)} zdarzeń zostaje dopiero przy ok. ${fmtInt(from)})` : '';
  const verdict = buffer > half ? `więcej niż pół wysokości (${fmtNum(half, 1)} m), i nie zostaje żadne zdarzenie${tail}` : `a pół wysokości to ${fmtNum(half, 1)} m${tail}`;
  return `ściany: porównuj z symulacją w tej samej bryle. Poprawka pasa brzegowego (liczymy tylko zdarzenia dalej od ściany niż 2 × oczekiwana odległość) w niskim Warsztacie nie pomoże: przy ${fmtCountCase(n, 'zdarzeniu', 'zdarzeniach')} pas ma ${fmtFixed(buffer, 2)} m, ${verdict};`;
})();

const ratioSim = (c: C): number => r3(observed(c)) / r3(simMean(c));

// ───────────────────────────── predykcje ─────────────────────────────

const NAIVE = Math.cbrt(VOLUME / lessonData().points.length);

export const PREDICT_EXPECTED = '8.H2-p-oczekiwana';
const predictExpected: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_EXPECTED,
  title: 'Ile dałby przypadek?',
  prompt: `Jaka byłaby **średnia odległość do najbliższego sąsiada**, gdyby ${przenikan(lessonData().points.length)} rozsiać czysto losowo w Warsztacie (${fmtInt(VOLUME)} m³)? Podaj w metrach.`,
  input: { type: 'number', min: 0, max: 5, step: 0.01, unit: 'm', format: (v) => `${fmtNum(v, 2)} m` },
  hints: [
    'Pomyśl, ile miejsca przypada na jedno zdarzenie — i że szukamy najbliższego, nie przeciętnego sąsiada.',
    `Na jedno zdarzenie przypada ${fmtNum(VOLUME / lessonData().points.length, 1)} m³; bok takiego sześcianu to przeciętny odstęp, a najbliższy z wielu sąsiadów jest bliżej.`,
    `Oczekiwana średnia = ${fmtNum(C3, 3)} / pierwiastek sześcienny z gęstości = ${fmtNum(r3(C3), 3)} / ${fmtNum(r3(F0.cbrtDensity), 3)} = ${fmtNum(r3(C3) / r3(F0.cbrtDensity), 3)} m.`,
  ],
  explanation: `Przy pełnej losowości średnia odległość do najbliższego sąsiada zależy tylko od gęstości: stała ${fmtFixed(C3, 3)} (z objętości kuli) dzielona przez pierwiastek sześcienny z gęstości. Najbliższy sąsiad jest bliżej niż „bok sześcianu na jedno zdarzenie”, bo wybieramy najbliższego z wielu.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : NaN;
    const e = F0.expected;
    const truthText = `${fmtFixed(e, 3)} m według wzoru`;
    if (!(Math.abs(a - NAIVE) >= Math.abs(a - e))) return { truthText, verdict: 'daleko', comment: `To bliżej „boku sześcianu na jedno zdarzenie” (${fmtFixed(NAIVE, 2)} m) — przeciętnego odstępu. Najbliższy sąsiad jest bliżej, bo wybieramy najbliższego z wielu.` };
    if (a >= e - 0.1 && a <= e + 0.24) return { truthText, verdict: 'trafione', comment: a > e + 0.1 ? 'Dobrze — a w bryle ze ścianami wyjdzie nawet trochę więcej niż wzór (krok 5).' : 'Dobre oko: najbliższy sąsiad jest wyraźnie bliżej niż przeciętny odstęp.' };
    if (Math.abs(a - e) <= 0.35) return { truthText, verdict: 'blisko', comment: `Dobry kierunek. Wzór zależy tylko od gęstości: ${fmtFixed(C3, 3)} / pierwiastek sześcienny z gęstości.` };
    return { truthText, verdict: 'daleko', comment: 'Przy przypadku punkty nie trzymają się ani bardzo blisko, ani bardzo daleko: średnio najbliższy sąsiad leży nieco poniżej metra.' };
  },
  samples: { correct: Math.round(F0.expected * 100) / 100, wrong: Math.round(NAIVE * 100) / 100 },
};

export const PREDICT_CENTER = '8.H2-p-srodek';
const predictCenter: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_CENTER,
  title: 'Gdzie wypadnie środek histogramu?',
  prompt: `Rozsiewamy ${fmtInt(lessonData().points.length)} punktów czysto losowo w bryle Warsztatu i liczymy średnią odległość do sąsiada, wiele razy. Gdzie wypadnie środek histogramu tych średnich względem wzoru (${fmtFixed(F0.expected, 3)} m)?`,
  input: {
    type: 'choice',
    options: [
      { id: 'przy', text: `przy ${fmtFixed(F0.expected, 3)} m — tak mówi wzór` },
      { id: 'nizej', text: 'wyraźnie niżej' },
      { id: 'wyzej', text: 'wyraźnie wyżej' },
    ],
  },
  hints: ['Pomyśl o zdarzeniach tuż przy ścianie.', 'Za ścianą nie ma sąsiadów — gdzie szuka ich punkt przy ścianie?', 'Punkty przy ścianach mają sąsiadów tylko z jednej strony, więc dalej; średnia rośnie.'],
  explanation: `Wzór zakłada przestrzeń bez ścian. W bryle ${dims()} m duża część punktów leży blisko ściany i nie ma sąsiadów po drugiej stronie, więc ich najbliższy sąsiad jest dalej. Średnia z symulacji wypada wyraźnie wyżej niż wzór (efekt brzegu).`,
  reveal: (answer, state) => {
    const sim = (state as CardState<Data>).sim;
    const truthText = sim ? `wyraźnie wyżej: ${fmtFixed(meanOf(sim.values), 3)} m (w tym losowaniu)` : 'wyraźnie wyżej niż wzór';
    if (answer === 'wyzej') return { truthText, verdict: 'trafione', comment: 'Tak: punkty przy ścianach nie mają sąsiadów za ścianą, więc ich najbliższy sąsiad jest dalej.' };
    if (answer === 'przy') return { truthText, verdict: 'daleko', comment: 'Wzór liczy przestrzeń bez ścian. W bryle Warsztatu ściany odsuwają sąsiadów punktów przy brzegu — środek idzie w górę.' };
    return { truthText, verdict: 'daleko', comment: 'Ściany nie przybliżają sąsiadów, tylko je zabierają: punkt przy ścianie ma sąsiadów z jednej strony, więc średnia rośnie.' };
  },
  samples: { correct: 'wyzej', wrong: 'przy' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<CardStep<Data>> = [
  {
    id: 'dane',
    stage: 'pytanie',
    title: 'Pytanie i dane wejściowe',
    what: (c) => {
      const cells = QUADRAT.df! + 1;
      const vmr = stepOf(QUADRAT, 'vmr');
      return `W Warsztacie (${dims()} = ${fmtInt(VOLUME)} m³) zapisano ${przenikan(nOf(c))} przez obiekt — każda niebieska kulka to jedno zdarzenie. Odruchowy odczyt (szary): [[test zliczeń w komórkach]] z lekcji 8.H1 w ${fmtInt(cells)} komórkach ${CELL.map((v) => fmtInt(v)).join(' × ')} m daje wskaźnik ${fmtFixed(vmr, 2)}, chi-kwadrat = ${fmtInt(QUADRAT.df!)} × ${fmtFixed(vmr, 2)} = ${fmtFixed(QUADRAT.statistic, 1)} przy ${fmtCountCase(QUADRAT.df!, 'stopniu', 'stopniach')} swobody, p = ${fmtFixed(QUADRAT.pValue, 2)} — „nic”.`;
    },
    why: () => `Komórka ma ${fmtInt(CELL[0])} m, a podejrzane pary leżą kilkadziesiąt centymetrów od siebie: liczba w komórce miesza parę z resztą zdarzeń. Potrzebna miara, która patrzy na sąsiadów, a nie na komórki.`,
    formulas: () => [formula(term('chi-kwadrat', QUADRAT.statistic, 1), [term('(liczba komórek − 1)', QUADRAT.df!, 0), '×', term('wskaźnik rozproszenia', stepOf(QUADRAT, 'vmr'), 2)])],
    caption: 'Niebieskie kulki — przenikania; szare prostokąty — stoły (tylko orientacja).',
  },
  {
    id: 'odcinki',
    stage: 'miara',
    title: 'Odcinki do najbliższego sąsiada',
    what: (c) => {
      const nn = nnOf(c);
      const i = nn.dist.indexOf(Math.min(...nn.dist));
      const j = nn.nb[i];
      const p = c.data.points[i];
      const q = c.data.points[j];
      const d = [0, 1, 2].map((k) => fmtNum(Math.abs(p[k] - q[k]), 1));
      return `Z każdej kulki wyrasta odcinek do najbliższej innej kulki. Odległość liczymy w 3D, ze wszystkich trzech współrzędnych: np. zdarzenia ${fmtInt(i + 1)} i ${fmtInt(j + 1)} różnią się o ${d[0]}, ${d[1]} i ${d[2]} m, więc odległość = pierwiastek z (${d.map((v) => `${v}²`).join(' + ')}) = ${fmtFixed(nn.dist[i], 2)} m. To [[odległość do najbliższego sąsiada]] (nearest-neighbour distance). Średnia odległość = suma odległości / liczba zdarzeń = ${fmtFixed(nn.sum, 2)} / ${fmtInt(nOf(c))} = ${fmtFixed(nn.mean, 3)} m. Pomarańczowe odcinki: ${fmtInt(nn.close)} z ${fmtInt(nOf(c))} zdarzeń ma sąsiada bliżej niż ${fmtNum(PAIR_MAX)} m. W połowie obrotu bryła jest prawie w rzucie z góry: pary leżące jedna nad drugą zlewają się w jeden punkt, a zdarzenia odległe w pionie wyglądają na parę — dlatego liczymy w 3D.`;
    },
    why: 'Jedna liczba na zdarzenie: jak blisko ma towarzystwo. Ich średnia streszcza cały układ w najmniejszej skali — tej, której komórki nie widzą. Sama jednak nic nie mówi, dopóki nie wiemy, ile dałby przypadek.',
    formulas: (c) => [meanFormula(c)],
    animate: {
      duration: 3.5,
      lead: 'Z każdej kulki wyrasta odcinek do najbliższej innej kulki; bryła na chwilę obraca się do rzutu z góry.',
      frame: (prev, _next, t) => keyImage(prev, spinView(Math.sin(Math.PI * t)), ease(t)),
    },
    emphasize: () => ['para', 'odcinek'],
    caption: `Odcinek prowadzi do najbliższego sąsiada; pomarańczowe — bliżej niż ${fmtNum(PAIR_MAX)} m.`,
  },
  {
    id: 'oczekiwana',
    stage: 'miara',
    title: 'Ile dałby przypadek',
    predict: predictExpected,
    what: (c) => {
      const f = fOf(c);
      return `Przy [[pełna losowość przestrzenna|pełnej losowości przestrzennej]] (complete spatial randomness) średnia odległość do najbliższego sąsiada zależy tylko od gęstości. Gęstość = liczba zdarzeń / objętość = ${fmtInt(f.n)} / ${fmtInt(f.volume)} = ${fmtFixed(f.density, 3)} zdarzenia na m³. Oczekiwana średnia = ${fmtFixed(C3, 3)} / pierwiastek sześcienny z gęstości = ${fmtFixed(C3, 3)} / ${fmtFixed(f.cbrtDensity, 3)} = ${fmtFixed(r3(C3) / r3(f.cbrtDensity), 3)} m (stała ${fmtFixed(C3, 3)} pochodzi z objętości kuli — ściąga). Odruch „bok sześcianu na jedno zdarzenie” = pierwiastek sześcienny z (${fmtInt(f.volume)} / ${fmtInt(f.n)}) = ${fmtFixed(NAIVE, 2)} m to przeciętny odstęp; najbliższy sąsiad jest bliżej, bo wybieramy najbliższego z wielu.`;
    },
    why: 'Potrzebujemy odniesienia: średnia z kroku 2 sama nic nie mówi. Odniesienie zależy tylko od gęstości, więc da się je policzyć dla każdej strefy i każdej liczby zdarzeń.',
    formulas: expectedFormulas,
  },
  {
    id: 'r',
    stage: 'swiat',
    title: 'Miara R i wynik z',
    what: (c) => {
      const f = fOf(c);
      const obs = observed(c);
      const sd = r3(SD_RATIO) * r3(f.expected);
      const se = r3(sd) / r3(Math.sqrt(f.n));
      const z = (r3(obs) - r3(f.expected)) / r3(se);
      return `R = średnia zaobserwowana / oczekiwana = ${fmtFixed(obs, 3)} / ${fmtFixed(f.expected, 3)} = ${fmtFixed(r3(obs) / r3(f.expected), 2)}. To [[indeks clarka–evansa|indeks Clarka–Evansa]] (Clark–Evans index): poniżej 1 sąsiedzi są bliżej niż przy przypadku ([[skupianie]]), około 1 — przypadek, powyżej 1 — odstępy ([[regularność]]). Ile R waha się przy przypadku? Odchylenie odległości przy przypadku = ${fmtFixed(SD_RATIO, 3)} × oczekiwana = ${fmtFixed(SD_RATIO, 3)} × ${fmtFixed(f.expected, 3)} = ${fmtFixed(sd, 3)} m; błąd średniej z ${fmtCountCase(f.n, 'zdarzenia', 'zdarzeń')} = ${fmtFixed(sd, 3)} / ${fmtFixed(Math.sqrt(f.n), 3)} = ${fmtFixed(se, 3)} m (mianownik to pierwiastek z liczby zdarzeń). [[Wynik z]]: z = (zaobserwowana − oczekiwana) / błąd = (${fmtFixed(obs, 3)} − ${fmtFixed(f.expected, 3)}) / ${fmtFixed(se, 3)} = ${fmtFixed(z, 2)}. Pytamy o skupienie, więc patrzymy w jedną stronę ([[test jednostronny]]): [[wartość p]] = pole dzwonu na lewo od wyniku = ${fmtP(c.result.pValue)} (dwustronnie ${fmtP(2 * c.result.pValue)}). Tak działa [[test najbliższego sąsiada]] (nearest-neighbour test).`;
    },
    why: (c) => {
      const flat = c.data.points.map((p) => [p[0], p[2]]);
      const area = size(0) * size(2);
      const r2 = clarkEvans(flat, area).statistic;
      const close2 = Array.from(nearestNeighborDistances(flat)).filter((d) => d < PAIR_MAX).length;
      const close3 = nnOf(c).close;
      const r3d = r3(observed(c)) / r3(fOf(c).expected);
      return `R nie ma jednostki, więc można porównywać strefy różnej wielkości. Wymiar ma znaczenie: w rzucie z góry (x i z) sąsiada bliżej niż ${fmtNum(PAIR_MAX)} m ma ${fmtCount(close2, 'zdarzenie', 'zdarzenia', 'zdarzeń')} zamiast ${fmtInt(close3)}, bo rzut skleja zdarzenia leżące jedno nad drugim. R z rzutu (wzór dla 2D, pole ${fmtInt(area)} m²) wychodzi tu ${Math.abs(r2 - r3d) < 0.05 ? 'podobne' : 'inne'}, ${fmtFixed(r2, 2)}, ale liczy inne pary. Dolny pas to świat bez efektu według wzoru: dzwon wokół oczekiwanej średniej.`;
    },
    formulas: zFormulas,
    emphasize: () => ['wynik', 'ogon', 'p'],
  },
  {
    id: 'symulacja',
    stage: 'symulacja',
    title: 'Świat bez efektu z symulacji',
    predict: predictCenter,
    what: (c) => {
      const sim = c.sim;
      if (!sim) return 'Symulacja jeszcze nie ruszyła.';
      const f = fOf(c);
      return `Rozsiewamy ${fmtInt(f.n)} punktów czysto losowo w tej samej bryle ${dims()} m, ${fmtInt(sim.values.length)} razy ([[metoda monte carlo|metoda Monte Carlo]]), i za każdym razem liczymy średnią odległość do sąsiada. Histogram nie siada na dzwonie wzoru: jego środek wypada przy ${fmtFixed(simMean(c), 3)} m (w tym losowaniu), wyraźnie wyżej niż ${fmtFixed(f.expected, 3)} m. Punkty przy ścianach nie mają sąsiadów za ścianą — to [[efekt brzegu]] (zob. 5.18). Średnia ${fmtFixed(observed(c), 3)} m lub mniej wypadła w ${fmtInt(sim.extreme)} z ${fmtCountCase(sim.values.length, 'rozsiania', 'rozsiań')}; wartość p = (rozsiania co najmniej tak skrajne + 1) / (rozsiania + 1) = ${fmtInt(sim.extreme + 1)} / ${fmtInt(sim.values.length + 1)} = ${fmtFixed(sim.pValue, 3)}.`;
    },
    why: (c) => `Symulacja w tej samej bryle zawiera ściany, a wzór ich nie zna: jego oczekiwana odległość jest za mała, więc R = ${fmtFixed(r3(observed(c)) / r3(fOf(c).expected), 2)} wygląda łagodniej niż naprawdę. Tu wzór zaniża skupienie; uczciwym odniesieniem jest symulacja.`,
    formulas: simPFormula,
    emphasize: () => ['symulacja'],
  },
  {
    id: 'zalozenia',
    stage: 'zalozenia',
    title: 'Założenia',
    why: 'Test odrzuca pełną losowość przestrzenną. Co ją zepsuło — skupianie, nierówny ruch czy podwójne zapisy — mówią założenia, nie sama liczba.',
  },
  {
    id: 'efekt',
    stage: 'efekt',
    title: 'Wielkość efektu',
    what: (c) => {
      const nn = nnOf(c);
      const rs = ratioSim(c);
      return `R względem symulacji = średnia zaobserwowana / średnia z rozsiań = ${fmtFixed(observed(c), 3)} / ${fmtFixed(simMean(c), 3)} = ${fmtFixed(rs, 2)} (w tym losowaniu): najbliższy sąsiad jest średnio o ${fmtPct(1 - Math.round(rs * 100) / 100)} bliżej niż przy przypadku w tej bryle. Wzór bez ścian dawał R = ${fmtFixed(r3(observed(c)) / r3(fOf(c).expected), 2)} i zaniżał efekt. Druga, czytelniejsza miara: ${fmtInt(nn.close)} z ${fmtInt(nOf(c))} błędów ma sąsiada bliżej niż ${fmtNum(PAIR_MAX)} m — ile takich dałby przypadek, sprawdzisz w zadaniu 4.`;
    },
    why: 'Wartość p mówi, że skupienie jest; wielkość efektu mówi, jak mocne. Odniesieniem jest symulacja w tej samej bryle, bo zawiera ściany.',
    formulas: (c) => [formula(term('R względem symulacji', ratioSim(c), 2, 'r'), [term('średnia zaobserwowana', observed(c), 3), '/', term('średnia z rozsiań', simMean(c), 3, 'symulacja')])],
  },
  {
    id: 'odpowiedz',
    stage: 'odpowiedz',
    title: 'Odpowiedź',
    what: (c) => {
      const sim = c.sim;
      const p = sim ? `p z symulacji = ${fmtFixed(sim.pValue, 3)}` : '';
      return `Błędy fizyki są skupione w najmniejszej skali — chodzą parami: R względem symulacji ${fmtFixed(ratioSim(c), 2)}, ${p} (wzór bez ścian: R = ${fmtFixed(r3(observed(c)) / r3(fOf(c).expected), 2)}, p = ${fmtP(c.result.pValue)}). Test zliczeń tego nie widział (p = ${fmtFixed(QUADRAT.pValue, 2)}), bo patrzył w skali ${fmtInt(CELL[0])} m. Test mówi tylko o skupieniu w skali do ok. ${fmtNum(PAIR_MAX, 1)} m, nie o mechanizmie: pary mogą być jedną sesją — pytanie o [[jednostka analizy|jednostkę analizy]] (zob. 0.3) — albo skutkiem nierównego ruchu (pułapka 2). Następny krok: do jakiej odległości skupianie sięga (8.H3).`;
    },
    why: 'Odpowiedź łączy kierunek (skupione), siłę (R względem symulacji) i skalę (pary tuż obok) — i uczciwie mówi, czego test nie rozstrzyga.',
    formulas: (c) => [...simPFormula(c), formula(term('R względem symulacji', ratioSim(c), 2, 'r'), [term('średnia zaobserwowana', observed(c), 3), '/', term('średnia z rozsiań', simMean(c), 3, 'symulacja')])],
    emphasize: () => ['para', 'wynik'],
  },
];

export default buildTestCard<Data>({
  id: '8.H2',
  title: `Błędy fizyki chodzą parami? ${fmtInt(lessonData().points.length)} przenikań w Warsztacie`,
  cardName: 'najbliższy sąsiad',
  level: 'rdzeń',
  requires: ['3.6'],
  defaultSeed: DEFAULT_SEED_H2,
  question: (c) =>
    `W ciągu doby w Warsztacie (${dims()} = ${fmtInt(VOLUME)} m³) zapisano **${przenikan(nOf(c))}** przez obiekt (błąd fizyki). Programista podejrzewa, że jeden błąd wywołuje drugi tuż obok — wtedy błędy chodziłyby parami. Test zliczeń w komórkach z lekcji 8.H1 nic nie widzi (p = ${fmtFixed(QUADRAT.pValue, 2)}). Czy błędy są skupione, rozsiane czysto losowo, czy trzymają odstępy — i jak bardzo?`,
  data: () => lessonData(),
  test: ceTest,
  card: {
    pytanie: 'parami czy losowo?',
    dane: (c) => `${fmtInt(nOf(c))} zdarzeń, ${fmtInt(VOLUME)} m³`,
    miara: { value: (c) => `R = ${fmtFixed(r3(observed(c)) / r3(fOf(c).expected), 2)}, z = ${fmtFixed(stepOf(c.result, 'z'), 2)}`, at: 'r' },
    swiat: { value: () => 'dzwon wzoru', at: 'r' },
    p: { value: (c) => `p = ${fmtP(c.result.pValue)}`, at: 'r' },
    efekt: (c) => `R wobec sym. ${fmtFixed(ratioSim(c), 2)}`,
  },
  nullDist: meanNull,
  simulation: {
    kind: 'permutation',
    name: 'losowe rozsiania w bryle Warsztatu',
    resamples: SIM_RESAMPLES,
    draw: drawPerData((d: Data) => uniformMeanDraw(d.points.length, WARSZTAT)),
    observed: (_d, r) => stepOf(r, 'observedMean'),
    tails: 'less',
    axis: 'null',
    lead: 'Rozsiewamy punkty losowo w tej samej bryle i liczymy średnią odległość od nowa — patrz, gdzie rośnie histogram względem dzwonu wzoru.',
    unit: ['rozsianie', 'rozsiania', 'rozsiań'],
  },
  assumptions: [
    { short: 'stała intensywność', text: 'w całej bryle jedna stała intensywność — nierówny ruch też zbliża zdarzenia (pułapka 2);' },
    { short: 'zdarzenia niezależne', text: 'zdarzenia są niezależne — duplikaty zapisów udają pary (zadanie 3);' },
    { short: 'ściany', text: WALLS_TEXT },
    { short: 'kilkanaście zdarzeń', text: 'zdarzeń co najmniej kilkanaście — przy kilku liczba jest ćwiczeniem, nie wnioskiem (zadanie 1).' },
  ],
  steps,
  scene: (c) => keyImage(c),
  caption: 'Lewa kolumna — Warsztat; dolny pas — świat bez efektu.',
  sandbox,
  traps,
  fixedTasks,
  tasks: extraTasks,
  taskOrder: TASK_ORDER,
  sheet,
});
