/**
 * Lekcja 9.13 „Stopień 10 pasuje najlepiej — czy najlepiej przewidzi?” (Przeuczenie i walidacja krzyżowa).
 *
 * Dane: dwie stałe tablice Areny (tydzień 1 i 2, po 20 sesji). Kroki: 1 coraz wyższy stopień, 2 przyszły tydzień (predykcja,
 * animacja), 3 wiązka krzywych z innych 20 sesji (jedyna losowość stanu), 4 walidacja krzyżowa ręcznie (animacja),
 * 5 krzywa walidacji dla wszystkich stopni, 6 odpowiedź. Obliczenia: model.ts, obrazy: scene.ts.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct, NO_VALUE, plural } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step, TableOverlay } from '../../engine/types';
import {
  AVATARS, BUNDLE_DEGREES, BUNDLE_EXACT, BUNDLE_RUNS, DEFAULT_DEGREE, DEFAULT_SEED_913, FOLDS, MAX_DEGREE, N, NOISE_SD, STREAM_BUNDLE, TABLES, WEEK1, WEEK2, X_MAX,
  bestDegrees, bundleAtEnd, curveOf, degreeTable, drawBundle, foldFixed, fullCurve, partInfo, rmse, rowOf, stepNo, type Bundle, type PartInfo,
} from './model';
import { lessonScene, segsOf, stepsPlot, type Seg } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** Ile kroków wykonano (0…6). */
  phase: number;
  /** Wiązka krzywych z kroku 3 (inne 20 sesji z tego samego świata); wcześniej null. */
  bundle: Bundle | null;
}
const setup = (): State => ({ phase: 0, bundle: null });

const f2 = (v: number): string => fmtFixed(v, 2), f3 = (v: number): string => fmtFixed(v, 3), f4 = (v: number): string => fmtFixed(v, 4);
const ms2 = (v: number): string => `${f3(v)} ms²`;
const r2 = (v: number): number => Math.round(v * 100) / 100 + 0;
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

const AREA = SCENE_AREA.kroki;
const degreeOf = (env: Env): number => Math.round(Number(env.params.stopien ?? DEFAULT_DEGREE));
const compareOf = (env: Env): number => Number(env.params.porownanie ?? 9);
/** Dwa stopnie z pytania lekcji: niski (wybierany walidacją) i wysoki (najlepiej pasujący do tygodnia 1). */
const LOW = 2, HIGH = MAX_DEGREE, D_FIRST = BUNDLE_DEGREES[0], D_LAST = BUNDLE_DEGREES[BUNDLE_DEGREES.length - 1];
const ROWS = degreeTable();
const BEST = bestDegrees(ROWS, 'cv')[0];
const SECOND = [...ROWS].filter((r) => r.degree !== BEST).sort((a, b) => a.cv - b.cv)[0];

// ───────────────────────────── obraz ─────────────────────────────

interface ViewOpts { week2?: number; segGrow?: number; t2?: number }
function view(s: State, env: Env, o: ViewOpts = {}): SceneSpec {
  const p = s.phase, d = degreeOf(env);
  if (p === 0) return lessonScene({ area: AREA, split: true, sets: null, plot: stepsPlot(ROWS, { markers: [], shown: false }), caption: 'Za chwilę: sesje z Areny z tygodnia 1.' });
  if (p === 3) {
    const c = compareOf(env), b = s.bundle!;
    return lessonScene({ area: AREA, split: true, sets: TABLES, week2: 0, bundleA: b.curves[BUNDLE_DEGREES.indexOf(LOW)], bundleB: b.curves[BUNDLE_DEGREES.indexOf(c)], truth: true,
      plot: stepsPlot(ROWS, { ucz: 1, t2: 1, markers: [LOW, c], shown: true }),
      caption: `Pomarańczowa wiązka: stopień ${LOW} w ${BUNDLE_RUNS} losowaniach. Blada pomarańczowa wiązka: stopień ${c}. Przerywana kreska: prawda (tylko w symulacji). Kreski na dolnym wykresie: oba stopnie.` });
  }
  if (p === 4) return cvFrameAt(1, 'part');
  const cur = fullCurve(d), week2 = p >= 2 ? (o.week2 ?? 1) : 0;
  const segs = p === 1 ? segsOf(cur, WEEK1) : p === 2 ? segsOf(cur, WEEK2, o.segGrow ?? 1) : null;
  const caption = p === 1
    ? `Niebieskie kulki: tydzień 1 (dane uczące). Pomarańczowa krzywa: wielomian stopnia ${d}. Blade pomarańczowe odcinki: odstępy sesji od krzywej. Dolny wykres: średni kwadrat odstępu dla każdego stopnia.`
    : p === 2
      ? `Blade kulki z niebieską obwódką: tydzień 2 (nowe dane). Blade pomarańczowe odcinki: odstępy tygodnia 2 od krzywej stopnia ${d}. Przerywana pomarańczowa linia na dolnym wykresie: tydzień 2.`
      : `Pomarańczowa krzywa: stopień ${d}. Dolny wykres: dane uczące (niebieska), tydzień 2 (przerywana pomarańczowa), walidacja krzyżowa (ciągła pomarańczowa).`;
  return lessonScene({ area: AREA, split: true, sets: TABLES, week2, curve: { values: cur }, segs,
    plot: stepsPlot(ROWS, { ucz: 1, t2: p >= 2 ? (o.t2 ?? 1) : 0, cv: p >= 5 ? 1 : 0, markers: [d], shown: true }), caption });
}

// ───────────────────────────── krok 4: walidacja krzyżowa stopnia 2, część po części ─────────────────────────────

interface CvParts { infos: PartInfo[]; curves: number[][]; full: number[] }
let cvCache: CvParts | null = null;
function cvParts(): CvParts {
  if (!cvCache) {
    const fold = foldFixed(N, FOLDS), infos = Array.from({ length: FOLDS }, (_, p) => partInfo(AVATARS, WEEK1, LOW, fold, p));
    const curves = infos.map((_, p) => {
      const keep = AVATARS.map((_a, i) => i).filter((i) => fold[i] !== p);
      return curveOf(keep.map((i) => AVATARS[i]), keep.map((i) => WEEK1[i]), LOW);
    });
    cvCache = { infos, curves, full: fullCurve(LOW) };
  }
  return cvCache;
}
/** Przykład kwadratu odstępu w kroku 4: sesja części 1 z największym odstępem (stała tablica: 35 awatarów). */
const K_EX = 2;
const heldAvatars = (info: PartInfo): string => info.held.map((i) => fmtInt(AVATARS[i])).join(', ');
const cvTotal = (): number => cvParts().infos.reduce((a, i) => a + i.sum, 0);

function cvTable(done: number, withTotal: boolean): TableOverlay {
  const { infos } = cvParts();
  return {
    kind: 'table', id: 'czesci', title: `Walidacja krzyżowa, stopień ${LOW}`, columns: ['odłożone sesje (awatary)', 'suma kwadratów odstępów (ms²)'],
    rows: [...infos.map((info, p) => ({ header: `część ${p + 1}`, cells: [{ text: heldAvatars(info) }, { text: p < done ? f3(info.sum) : NO_VALUE, strong: p < done }] })),
      { header: 'razem', cells: [{ text: `${N} sesji` }, { text: withTotal ? f3(cvTotal()) : NO_VALUE, strong: withTotal }] }],
  };
}

/** Obraz kroku 4 w chwili t ∈ [0, 1]: wstęp (części), pięć odcinków (po jednej części), końcowe przejście do modelu z wszystkich sesji. */
const T0 = 0.08, SLOT = 0.16;
function cvFrameAt(t: number, mode: 'part' | 'anim'): SceneSpec {
  const { infos, curves, full } = cvParts(), parts = foldFixed(N, FOLDS);
  const base = { area: AREA, split: true, sets: TABLES, week2: 0, parts, plot: stepsPlot(ROWS, { markers: [], shown: false }) } as const;
  const caption = `Numer nad kulką to część walidacji. Pomarańczowa krzywa: wielomian stopnia ${LOW} dopasowany do sesji spoza odłożonej części. Wyróżnione kulki: odłożona część; odcinki: odstępy od przewidywania.`;
  if (mode === 'part') return lessonScene({ ...base, curve: { values: full }, overlays: [{ ...cvTable(FOLDS, true), placement: 'bottom' }], caption: `Numer nad kulką to część walidacji. Pomarańczowa krzywa: wielomian stopnia ${LOW} z wszystkich ${N} sesji. Tabela: sumy kwadratów odstępów na odłożonych częściach.` });
  if (t < T0) return lessonScene({ ...base, curve: { values: full }, overlays: [{ ...cvTable(0, false), placement: 'bottom' }], caption });
  const end = T0 + FOLDS * SLOT;
  if (t >= end) {
    const m = ease(phase(t, end, 1));
    return lessonScene({ ...base, curve: { values: curves[FOLDS - 1].map((v, i) => lerp(v, full[i], m)) }, overlays: [{ ...cvTable(FOLDS, m > 0.5), placement: 'bottom' }], caption });
  }
  const j = Math.floor((t - T0) / SLOT), u = (t - T0 - j * SLOT) / SLOT, from = j === 0 ? full : curves[j - 1], m = ease(phase(u, 0, 0.35));
  const info = infos[j], grow = phase(u, 0.35, 0.65), testing = u >= 0.35;
  const segs: Seg[] = info.held.map((i, k) => ({ x: AVATARS[i], y0: info.actual[k], y1: lerp(info.actual[k], info.predicted[k], grow) }));
  return lessonScene({ ...base, curve: { values: curves[j].map((v, i) => lerp(from[i], v, m)) },
    held: u >= 0.05 ? { idx: info.held, color: testing ? 'accent' : 'muted', glow: testing } : null, segs: testing ? segs : null,
    overlays: [{ ...cvTable(u > 0.65 ? j + 1 : j, false), placement: 'bottom' }], caption });
}

// ───────────────────────────── wzory ─────────────────────────────

/** Średni kwadrat odstępu = suma kwadratów odstępów / liczba sesji. */
function mseFormula(name: string, mse: number, tag: string): LiveFormula {
  const sse = mse * N;
  return { result: term(`średni kwadrat odstępu (${name})`, mse, f3(mse), tag), expr: [term(`suma kwadratów odstępów (${name})`, sse, f4(sse), tag), '/', term('liczba sesji', N, fmtInt(N))] };
}
function r2Formula(d: number): LiveFormula {
  const row = rowOf(d), mean = WEEK1.reduce((a, b) => a + b, 0) / N, tss = WEEK1.reduce((a, b) => a + (b - mean) ** 2, 0), sse = row.train * N;
  return { result: term('R² (dane uczące)', row.r2Train, f3(row.r2Train)), expr: [term('jeden', 1, '1'), '−', term('suma kwadratów odstępów (dane uczące)', sse, f4(sse), 'dane'), '/', term('suma kwadratów od średniej', tss, f4(tss))],
    note: 'R² to część rozrzutu czasów klatki, która znika po dopasowaniu (lekcja 9.2).' };
}
/** Różnica z pokazanych (zaokrąglonych) liczb: średnia przewidywań minus prawda (w tym losowaniu). */
const biasShown = (e: { mean: number; truth: number }): number => r2(r2(e.mean) - r2(e.truth));
/** Zdanie o obciążeniu: odchyłka średniej z 20 losowań to szum; obciążenie bez losowania (BUNDLE_EXACT) ma tylko prosta. */
type EndStat = { mean: number; truth: number };
function biasText(c: number, a2: EndStat, ac: EndStat): string {
  const line = BUNDLE_EXACT[D_FIRST].bias, lineTxt = `Obciążenie ma prosta: przy ${X_MAX} awatarach bez losowania mija prawdę o ${f2(-line)} ms.`;
  if (c === D_FIRST) return `Średnia z ${BUNDLE_RUNS} krzywych stopnia ${LOW} minus prawda daje ${f2(biasShown(a2))} ms, ale to przypadek tych ${fmtInt(BUNDLE_RUNS)} losowań: prawda jest kwadratowa, więc stopień ${LOW} nie ma [[obciążenie|obciążenia]]. ${lineTxt} W tym losowaniu średnia prostych minus prawda daje ${f2(biasShown(ac))} ms.`;
  return `Średnia z ${BUNDLE_RUNS} krzywych stopnia ${LOW} minus prawda daje ${f2(biasShown(a2))} ms, a stopnia ${c} ${f2(biasShown(ac))} ms, ale to przypadek tych ${fmtInt(BUNDLE_RUNS)} losowań: prawda jest kwadratowa, więc ani stopień ${LOW}, ani ${c} nie ma [[obciążenie|obciążenia]]. ${lineTxt}`;
}
const biasFormula = (d: number, b: Bundle): LiveFormula => {
  const e = bundleAtEnd(b, d), m = r2(e.mean), tr = r2(e.truth), bias = biasShown(e);
  return { result: term(`średnia z ${BUNDLE_RUNS} przewidywań − prawda (stopień ${d}, w tym losowaniu)`, bias, f2(bias), 'wiazka'), expr: [term(`średnia z ${BUNDLE_RUNS} przewidywań (stopień ${d})`, m, f2(m), 'wiazka'), '−', term(`prawda przy ${X_MAX} awatarach`, tr, f2(tr), 'prawda')],
    note: `Przewidywania przy ${X_MAX} awatarach, na końcu osi.` };
};

// ───────────────────────────── predykcja kroku 2 ─────────────────────────────

export const PREDICT_WEEK2 = '9.13-p-tydzien2';
const predictWeek2: PredictTask = {
  kind: 'predykcja', id: PREDICT_WEEK2, title: 'stopień 10 na przyszłym tygodniu',
  prompt: `Za chwilę pojawi się tydzień 2: nowe sesje przy tych samych liczbach awatarów, z nowym szumem czasu klatki. Modele zostają takie, jakie dopasowano do tygodnia 1. Na tygodniu 1 stopień ${HIGH} miał średni kwadrat odstępu ${ms2(rowOf(HIGH).train)}, a stopień ${LOW} miał ${ms2(rowOf(LOW).train)}. **Jak stopień ${HIGH} wypadnie na tygodniu 2 w porównaniu ze stopniem ${LOW}?**`,
  input: { type: 'choice', options: [
    { id: 'lepiej', text: 'Lepiej, bo lepiej pasował do tygodnia 1.' },
    { id: 'tak-samo', text: 'Tak samo, bo oba opisują ten sam świat.' },
    { id: 'gorzej', text: 'Gorzej.' },
  ] },
  hints: [
    'Tydzień 2 ma inny szum niż tydzień 1. Zastanów się, do czego model dopasowywał się w tygodniu 1.',
    'Model o większej swobodzie dopasowuje się nie tylko do kształtu, ale i do przypadkowych wahań konkretnych sesji.',
    `Szum tygodnia 1 nie powtórzy się w tygodniu 2, więc wahania, które stopień ${HIGH} uchwycił, w tygodniu 2 nie pomagają, tylko przeszkadzają.`,
  ],
  explanation: 'Lepsze dopasowanie do danych, na których uczono model, nie oznacza lepszego przewidywania nowych danych.',
  reveal: (answer) => {
    const hi = rowOf(HIGH).test, lo = rowOf(LOW).test, id = String(answer);
    const truth = `Stopień ${HIGH}: ${ms2(hi)}, stopień ${LOW}: ${ms2(lo)}.`;
    const why: Record<string, string> = {
      gorzej: `Tak. Stopień ${HIGH} dopasował się też do szumu tygodnia 1, a w tygodniu 2 szum jest inny: ${f3(hi)} zamiast ${f3(lo)} ms². Typowy odstęp wzrósł z ${f2(rmse(lo))} do ${f2(rmse(hi))} ms.`,
      lepiej: `Kusi: lepsze dopasowanie wygląda jak lepszy model. Ale na tygodniu 1 część tego dopasowania to przypadkowy szum, którego tydzień 2 nie powtarza. Wyszło ${f3(hi)} ms² dla stopnia ${HIGH} wobec ${f3(lo)} ms² dla stopnia ${LOW}.`,
      'tak-samo': `Kusi: świat jest ten sam. Ale model nie widzi świata, tylko ${fmtInt(N)} sesji z jego szumem, i stopień ${HIGH} ma dość swobody, by ten szum powtórzyć. Wyszło ${f3(hi)} ms² wobec ${f3(lo)} ms².`,
    };
    return { truthText: truth, verdict: id === 'gorzej' ? 'trafione' : 'daleko', comment: why[id] ?? why['tak-samo'] };
  },
  samples: { correct: 'gorzej', wrong: 'lepiej' },
};

// ───────────────────────────── kroki ─────────────────────────────

/** Zdanie porównawcze kroku 2 bez powtarzania bieżącego stopnia. */
export function compareText(d: number): string {
  const lo = `stopień ${LOW} ma tam ${f3(rowOf(LOW).test)} ms²`, hi = `stopień ${HIGH} ma tam ${f3(rowOf(HIGH).test)} ms²`;
  if (d === LOW) return `Dla porównania: ${hi}.`;
  if (d === HIGH) return `Dla porównania: ${lo}.`;
  return `Dla porównania: stopień ${LOW} ma tam ${f3(rowOf(LOW).test)} ms², a stopień ${HIGH} ${f3(rowOf(HIGH).test)} ms².`;
}

const steps: Array<Step<State>> = [
  {
    id: 'stopien', title: 'Coraz wyższy stopień', controls: ['stopien'],
    what: (_s, env) => {
      const d = degreeOf(env), row = rowOf(d);
      return `Na wykresie jest ${fmtInt(N)} sesji z Areny z tygodnia 1 (niebieskie kulki): w poziomie liczba awatarów, w pionie czas klatki. Pomarańczowa krzywa to wielomian stopnia ${d}. To [[regresja wieloraka]] z lekcji 9.4, tylko kolumnami są kolejne potęgi jednej liczby, czyli liczby awatarów: od pierwszej do potęgi ${d}, razem ${d} ${plural(d, 'kolumna', 'kolumny', 'kolumn')} i przesunięcie (awatary² znasz z lekcji 9.2). Blade pomarańczowe odcinki to odstępy sesji od krzywej.\n\nSuwak „stopień wielomianu” ustawia stopień od 1 do ${MAX_DEGREE}. Sesje, na których dopasowujemy model, to [[dane uczące]] (training data). Przy stopniu ${d} średni kwadrat odstępu na nich wynosi ${f3(row.train)} ms².`;
    },
    why: 'Na danych uczących każdy dodatkowy stopień „pomaga”: to wynika z rachunku (dodanie kolumny nigdy nie pogarsza dopasowania, pułapka 3 z lekcji 9.2), a nie z jakości modelu. Czy najlepsze dopasowanie daje najlepsze przewidywanie? Sprawdzimy to w następnym kroku na sesjach, których model nie widział.',
    formulas: (_s, env) => [mseFormula('dane uczące', rowOf(degreeOf(env)).train, 'dane'), r2Formula(degreeOf(env))],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'tydzien2', title: 'Przyszły tydzień', predict: predictWeek2, controls: ['stopien'],
    what: (_s, env) => {
      const d = degreeOf(env), row = rowOf(d);
      return `Pojawia się tydzień 2: blade kulki z niebieską obwódką. To te same liczby awatarów, ale nowe czasy klatki. Krzywe zostają takie, jakie dopasowano do tygodnia 1, więc nie widziały tych sesji. Dane, których model nie widział przy dopasowaniu, to [[dane testowe]] (test data).\n\nPrzy stopniu ${d} średni kwadrat odstępu na tygodniu 2 wynosi ${f3(row.test)} ms² (na danych uczących ${f3(row.train)} ms²). ${compareText(d)} Przerywana linia na dolnym wykresie spada do stopnia ${LOW}, a potem rośnie. To [[przeuczenie]] (overfitting): model dopasował się do przypadkowego szumu tygodnia 1.`;
    },
    why: 'Model ma przewidywać przyszłe sesje, a dopasowanie do przeszłych to tylko połowa prawdy. Skąd bierze się to pogorszenie przy wysokich stopniach? W następnym kroku zobaczymy, jak zmienia się krzywa, gdy zmienimy sesje.',
    formulas: (_s, env) => [mseFormula('tydzień 2', rowOf(degreeOf(env)).test, 'tydzien2')],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 3, lead: 'Odkrywamy sesje z przyszłego tygodnia: te same liczby awatarów, nowe czasy klatki.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : view(next, env, { week2: phase(t, 0, 0.45), segGrow: phase(t, 0.45, 0.8), t2: phase(t, 0.7, 1) })) },
  },
  {
    id: 'wiazka', title: 'Dlaczego wysoki stopień zawodzi', controls: ['porownanie'],
    what: (s, env) => {
      const c = compareOf(env), b = s.bundle!, a2 = bundleAtEnd(b, LOW), ac = bundleAtEnd(b, c);
      return `Losujemy ${fmtInt(BUNDLE_RUNS)} razy inne ${sesji(N)} z tej samej Areny: te same liczby awatarów, ta sama prawda, nowy szum o odchyleniu ${fmtInt(NOISE_SD)} ms. Do każdego losowania dopasowujemy wielomian stopnia ${LOW} (pomarańczowa wiązka) i stopnia ${c} (blada pomarańczowa wiązka; wybierasz go suwakiem „stopień do porównania”). Przerywana kreska to prawda, którą zna tylko symulacja.\n\nPrzy ${X_MAX} awatarach, na końcu osi, w tym losowaniu stopień ${LOW} dał średnio ${f2(a2.mean)} ms z [[rozrzut|rozrzutem]] ${f2(a2.sd)} ms, a stopień ${c} średnio ${f2(ac.mean)} ms z rozrzutem ${f2(ac.sd)} ms. Prawda to ${f2(a2.truth)} ms. ${biasText(c, a2, ac)} Rozrzut liczymy przez liczbę losowań, bo opisuje te ${fmtInt(BUNDLE_RUNS)} krzywych.`;
    },
    why: `Wysoki stopień dopasowuje się do szumu konkretnego tygodnia, więc każde losowanie daje inną krzywą (rozrzut). Niski stopień jest stabilny, ale może nie złapać kształtu (obciążenie). To kompromis z 6.4. Bez losowania rozrzut przy ${X_MAX} awatarach rośnie ze stopniem: ${f2(BUNDLE_EXACT[D_FIRST].sd)} ms dla stopnia ${D_FIRST}, ${f2(BUNDLE_EXACT[LOW].sd)} ms dla stopnia ${LOW}, ${f2(BUNDLE_EXACT[D_LAST].sd)} ms dla stopnia ${D_LAST}, a prosta mija prawdę o ${f2(-BUNDLE_EXACT[D_FIRST].bias)} ms. Najmniejszy błąd na nowych danych leży więc pośrodku.`,
    formulas: (s, env) => [biasFormula(LOW, s.bundle!), biasFormula(compareOf(env), s.bundle!)],
    apply: (s, env) => ({ ...s, phase: 3, bundle: drawBundle(env.rng(STREAM_BUNDLE)) }),
  },
  {
    id: 'walidacja', title: 'Walidacja krzyżowa ręcznie',
    what: () => {
      const { infos } = cvParts(), p1 = infos[0], sq = p1.squares.map(f3), sums = infos.slice(1).map((i) => f3(i.sum));
      return `Tygodnia 2 jeszcze nie mamy, więc udajemy go na samych danych uczących, dla stopnia ${LOW} (suwak „stopień wielomianu” nie ma tu znaczenia). To [[walidacja krzyżowa]] (cross-validation).\n\n(a) Dzielimy ${fmtInt(N)} sesji na ${fmtInt(FOLDS)} części po ${fmtInt(N / FOLDS)} sesje: co piątą według awatarów. Numer nad kulką to numer części. Część 1 to sesje z ${fmtList(p1.held.map((i) => fmtInt(AVATARS[i])))} awatarami.\n\n(b) Odkładamy część 1 i uczymy wielomian na pozostałych ${fmtInt(N - N / FOLDS)} sesjach.\n\n(c) Przewidujemy odłożone sesje: ${p1.predicted.map(f4).join('; ')} ms, a naprawdę było ${p1.actual.map((v) => fmtFixed(v, 1)).join('; ')} ms. Kwadrat odstępu = (naprawdę − przewidywanie)², na przykład (${fmtFixed(p1.actual[K_EX], 1)} − ${f4(p1.predicted[K_EX])})² = ${sq[K_EX]}. Kwadraty odstępów: ${sq.join('; ')}. Razem: suma kwadratów odstępów = ${sq.join(' + ')} = ${f3(p1.sum)}.\n\n(d) Powtarzamy dla części 2–5. Sumy kwadratów odstępów: ${sums.join('; ')}.\n\n(e) suma po częściach = ${infos.map((i) => f3(i.sum)).join(' + ')} = ${f3(cvTotal())}, a wynik walidacji = ${f3(cvTotal())} / ${fmtInt(N)} = ${f3(cvTotal() / N)} ms².`;
    },
    why: 'Każda sesja była raz „nowa”: model jej nie widział, a mimo to dostała przewidywanie. Dzięki temu sprawdzamy przewidywanie bez czekania na nowe dane i bez marnowania żadnej sesji. W następnym kroku robimy to samo dla każdego stopnia.',
    formulas: () => {
      const { infos } = cvParts(), p1 = infos[0];
      return [
        { result: term('kwadrat odstępu', p1.squares[K_EX], f3(p1.squares[K_EX]), 'czesc'), expr: ['(', term('naprawdę', p1.actual[K_EX], fmtFixed(p1.actual[K_EX], 1)), '−', term('przewidywanie', p1.predicted[K_EX], f4(p1.predicted[K_EX]), 'czesc'), ')²'] },
        { result: term('suma kwadratów odstępów (część 1)', p1.sum, f3(p1.sum), 'czesc'), expr: p1.squares.flatMap((q, k) => (k === 0 ? [term('kwadrat odstępu', q, f3(q), 'czesc')] : ['+', term('kwadrat odstępu', q, f3(q), 'czesc')])) },
        { result: term('wynik walidacji', cvTotal() / N, f3(cvTotal() / N), 'czesc'), expr: [term('suma kwadratów odstępów po wszystkich częściach', cvTotal(), f3(cvTotal()), 'czesc'), '/', term('liczba sesji', N, fmtInt(N))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 14, lead: 'Dzielimy sesje na części, odkładamy jedną, uczymy model na pozostałych i sprawdzamy go na odłożonej. Potem bierzemy następną część.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : cvFrameAt(t, 'anim')) },
  },
  {
    id: 'krzywa', title: 'Krzywa walidacji dla wszystkich stopni', controls: ['stopien'],
    what: () => {
      const gap = SECOND.cv / rowOf(BEST).cv - 1;
      return `Powtarzamy walidację dla stopni od 1 do ${MAX_DEGREE}: ten sam podział na ${fmtInt(FOLDS)} części, ta sama procedura. Wyniki w ms²: ${ROWS.map((r) => f3(r.cv)).join('; ')}.\n\nNajmniej ma stopień ${BEST} (${f3(rowOf(BEST).cv)}). Tuż obok jest stopień ${SECOND.degree}: ${f3(SECOND.cv)}, o ${fmtPct(gap)} więcej. To prawie remis, a przy remisie bierzemy prostszy model; tu prostszy, stopień ${Math.min(BEST, SECOND.degree)}, ma też ${BEST < SECOND.degree ? 'mniejszy' : 'większy'} wynik. Stopień ${MAX_DEGREE} dostał ${f3(rowOf(MAX_DEGREE).cv)}: po odłożeniu sesji z ${fmtInt(AVATARS[0])} albo ${fmtInt(X_MAX)} awatarami wielomian przewiduje poza zakresem swoich danych i wybucha.\n\nLinia walidacji (ciągła pomarańczowa) idzie podobnie jak linia tygodnia 2 (przerywana), tylko wyżej: modele uczone na ${fmtInt(N - N / FOLDS)} sesjach są słabsze niż na ${fmtInt(N)}.`;
    },
    why: 'Walidacja przewidziała to, co pokazał tydzień 2, zanim go zobaczyliśmy: najmniejszy wynik ma ten sam stopień. Więc wybór stopnia robimy walidacją, a nie dopasowaniem do danych uczących.',
    formulas: (_s, env) => {
      const row = rowOf(degreeOf(env)), sum = row.sums.reduce((a, b) => a + b, 0);
      return [{ result: term(`wynik walidacji (stopień ${row.degree})`, row.cv, f3(row.cv), 'cv'), expr: [term('suma kwadratów odstępów po wszystkich częściach', sum, f3(sum), 'cv'), '/', term('liczba sesji', N, fmtInt(N))] }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['stopien'],
    what: () => {
      const lo = rowOf(LOW), hi = rowOf(HIGH);
      return `Stopień ${LOW} wygląda na danych uczących skromniej (${f3(lo.train)} zamiast ${f3(hi.train)} ms² dla stopnia ${HIGH}), ale na tygodniu 2 przewiduje najlepiej: ${f3(lo.test)} ms², czyli typowy odstęp ${f2(rmse(lo.test))} ms. Stopień ${HIGH} dopasował szum tygodnia 1 i na tygodniu 2 ma ${f3(hi.test)} ms², typowy odstęp ${f2(rmse(hi.test))} ms.\n\nWalidacja krzyżowa wskazała ten sam stopień co tydzień 2, zanim tydzień 2 zobaczyliśmy. Wyniku walidacji wybranego stopnia (${f3(lo.cv)}) nie podajemy jako końcowej dokładności: wybraliśmy ten stopień właśnie za najmniejszy wynik, a taka liczba z zasady bywa zbyt optymistyczna. Końcową dokładność podajemy na danych, które nie brały udziału ani w dopasowaniu, ani w wyborze: tu na tygodniu 2 (${f3(lo.test)} ms²). W tym zbiorze wyszło lepiej niż w walidacji, ale z góry tego nie wiemy.`;
    },
    why: 'Zasada na przyszłość: model dopasowujemy na danych uczących, stopień wybieramy walidacją krzyżową, a dokładność sprawdzamy na danych testowych, które w niczym nie uczestniczyły.',
    formulas: () => {
      const lo = rowOf(LOW), hi = rowOf(HIGH);
      return [
        { result: term(`typowy odstęp (stopień ${LOW}, tydzień 2)`, rmse(lo.test), f2(rmse(lo.test)), 'tydzien2'), expr: ['√', term(`średni kwadrat odstępu (stopień ${LOW}, tydzień 2)`, lo.test, f3(lo.test), 'tydzien2')], note: 'Znak √ to pierwiastek kwadratowy: ze średniego kwadratu odstępu w ms² wychodzi typowy odstęp w ms.' },
        { result: term(`typowy odstęp (stopień ${HIGH}, tydzień 2)`, rmse(hi.test), f2(rmse(hi.test)), 'tydzien2'), expr: ['√', term(`średni kwadrat odstępu (stopień ${HIGH}, tydzień 2)`, hi.test, f3(hi.test), 'tydzien2')] },
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const question = `W Arenie zebrano ${fmtInt(N)} sesji (od ${fmtInt(AVATARS[0])} do ${fmtInt(X_MAX)} awatarów) i trzeba wybrać model czasu klatki do planowania serwerów na przyszły tydzień. Wielomian stopnia ${LOW} daje na tych sesjach średni kwadrat odstępu ${ms2(rowOf(LOW).train)} (suma kwadratów odstępów podzielona przez liczbę sesji), stopnia ${HIGH} daje ${ms2(rowOf(HIGH).train)}, a [[r²|R²]] stopnia ${HIGH} to ${f3(rowOf(HIGH).r2Train)}. Analityk chce wziąć stopień ${HIGH}. Który stopień naprawdę przewidzi przyszły tydzień najlepiej i jak to sprawdzić, zanim przyszły tydzień nadejdzie?`;

const lesson: Lesson<State> = {
  id: '9.13', title: `Stopień ${HIGH} pasuje najlepiej — czy najlepiej przewidzi?`, part: 9, level: 'pogłębienie', requires: ['9.1'], defaultSeed: DEFAULT_SEED_913,
  question,
  params: [
    { id: 'stopien', label: 'stopień wielomianu', kind: 'slider', default: DEFAULT_DEGREE, min: 1, max: MAX_DEGREE, step: 1, format: (v) => fmtInt(v), help: `Kroki ${stepNo('stopien')}, ${stepNo('tydzien2')}, ${stepNo('krzywa')} i ${stepNo('odpowiedz')}: stopień krzywej na wykresie.` },
    { id: 'porownanie', label: 'stopień do porównania', kind: 'choice', default: '9', options: BUNDLE_DEGREES.filter((d) => d !== LOW).map((d) => ({ value: String(d), label: `stopień ${d}` })), help: `Krok ${stepNo('wiazka')}: z którym stopniem porównać stopień ${LOW}.` },
  ],
  setup, steps, view: (s, env) => view(s, env), sandbox, traps, tasks, sheet,
};
export default lesson;
