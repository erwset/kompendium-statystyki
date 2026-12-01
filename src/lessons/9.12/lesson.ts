/**
 * Lekcja 9.12 „Gdzie w Tunelu klatka się wydłuża — i o ile?” (Wygładzanie).
 *
 * Jeden zbiór: 240 próbek z Tunelu (STREAM_DATA). Kroki: 1 prosta mija garb, 2 jeden punkt lokalnej regresji (animacja w pięciu
 * taktach), 3 szerokość wygładzania (predykcja), 4 krzywa sklejana i węzły, 5 odpowiedź. Obliczenia: model.ts, obrazy: scene.ts.
 */
import { clamp01, ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BASE_AFTER, BASE_BEFORE, BASE0, BUMP, DEFAULT_SEED_912, HUMP_HI, HUMP_LO, KNOTS0, KNOTS_MAX, KNOTS_MORE, N, SPAN0, SPAN_MAX, SPAN_MIN, SPAN_NARROW,
  SPAN_STEP, SPAN_WIDE, OFFLINE_RUNS, SPLINE_OFFLINE, STREAM_DATA, TRUTH_PEAK, WIGGLE_OFFLINE, X_ASK, X_MAX, aboveLine, drawTunnel, humpZone, localWindow, loessCurve,
  olsAt130, olsLine, peakOf, r2, r3, splineCurve, stepNo, truthAt, weightOf, windowCount, ZONE_HI, ZONE_LO, type Tunnel,
} from './model';
import { plotScene, windowAt, type PlotOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** Ile kroków wykonano (0…5). */
  phase: number;
  data: Tunnel;
}

const setup = (env: Env): State => ({ phase: 0, data: drawTunnel(env.rng(STREAM_DATA)) });
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const f1 = (v: number): string => fmtFixed(v, 1), f2 = (v: number): string => fmtFixed(v, 2), f3 = (v: number): string => fmtFixed(v, 3);
const ms1 = (v: number): string => `${f1(v)} ms`;
const metr = (v: number): string => `${fmtInt(v)} m`;
const ZONE_TXT = `${fmtInt(ZONE_LO)}–${fmtInt(ZONE_HI)} m`;

// ───────────── ustawienia z suwaków ─────────────

const spanOf = (env: Env): number => Number(env.params.szerokosc ?? SPAN0);
const knotsParam = (env: Env): number => Math.round(Number(env.params.wezly ?? KNOTS0));
const methodOf = (env: Env): string => String(env.params.metoda ?? 'sklejana');
const truthOn = (env: Env): boolean => env.params.prawda === true;
const probki = (n: number): string => fmtCount(n, 'próbka', 'próbki', 'próbek');
const wezly = (n: number): string => fmtCount(n, 'węzeł', 'węzły', 'węzłów');
const kawalki = (n: number): string => fmtCount(n, 'kawałek', 'kawałki', 'kawałków');
const h130 = (d: Tunnel, span: number): number => loessCurve(d, span)[X_ASK];
const offlineSpline = (k: number): number => SPLINE_OFFLINE.find((r) => r.knots === k)!.h130;

// ───────────── obraz ─────────────

const CAPTIONS: Record<number, string> = {
  0: 'Za chwilę: próbki z przejazdów przez Tunel.',
  1: 'Każda kulka to jedna próbka. Blada pomarańczowa linia: prosta z lekcji 9.1.',
  2: `Pas: okno przy ${X_ASK} m, bledsza kulka to mniejsza waga. Przerywany odcinek: lokalna prosta, kwadrat: jej wartość. Pomarańczowa krzywa: taki punkt dla każdego metra.`,
};

function view(s: State, env: Env, opts: Partial<PlotOpts> = {}): SceneSpec {
  const d = s.data, p = s.phase, truth = p >= 3 && truthOn(env) ? BUMP : null, tail = truth !== null ? ' Przerywana kreska: prawda (tylko w symulacji).' : '';
  if (p === 0) return plotScene({ data: null, caption: CAPTIONS[0], ...opts });
  if (p === 1) return plotScene({ data: d, ols: olsLine(d), caption: CAPTIONS[1], ...opts });
  if (p === 2) return plotScene({ data: d, loess: { values: loessCurve(d, SPAN0) }, window: windowAt(d, X_ASK, SPAN0), caption: CAPTIONS[2], ...opts });
  if (p === 3) {
    const span = spanOf(env);
    return plotScene({ data: d, ols: olsLine(d), loess: { values: loessCurve(d, span) }, window: windowAt(d, X_ASK, span, { line: 0, square: 0 }), truth,
      caption: `Pas: okno przy ${X_ASK} m dla bieżącej szerokości. Pomarańczowa krzywa: lokalna regresja.${tail}`, ...opts });
  }
  if (p === 4) {
    if (methodOf(env) === 'lokalna') return plotScene({ data: d, loess: { values: loessCurve(d, spanOf(env)) }, truth, caption: `Pomarańczowa krzywa: lokalna regresja o bieżącej szerokości.${tail}`, ...opts });
    return plotScene({ data: d, spline: { fit: splineCurve(d, knotsParam(env)) }, truth,
      caption: `Kawałki krzywej sklejanej na przemian pomarańczowe i blade pomarańczowe; przerywane kreski: węzły.${tail}`, ...opts });
  }
  const lc = loessCurve(d, SPAN0), zone = humpZone(lc);
  return plotScene({ data: d, loess: { values: lc }, spline: { fit: splineCurve(d, KNOTS_MORE), dashed: true }, zone: zone ? { lo: zone.lo, hi: zone.hi } : null, truth,
    caption: `Pomarańczowa ciągła krzywa: lokalna regresja; przerywane kawałki: krzywa sklejana. Pas: gdzie lokalna regresja leży co najmniej 1 ms ponad tłem.${tail}`, ...opts });
}

/** Animacja kroku 2 w pięciu taktach: okno, wagi, lokalna prosta, jej wartość, potem kwadrat jedzie wzdłuż Tunelu i zostawia ślad krzywej. */
function frameBeats(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const d = next.data, curve = loessCurve(d, SPAN0);
  const a = phase(t, 0, 0.15), b = phase(t, 0.15, 0.3), c = phase(t, 0.3, 0.45), q = phase(t, 0.45, 0.55), e = clamp01((t - 0.55) / 0.45);
  // trasa kwadratu w takcie (e): 130 → 0 → 200 → 130, każdy odcinek wygładzony
  let x = X_ASK, lo = X_ASK, hi = X_ASK;
  if (e > 0) {
    if (e < 0.25) x = X_ASK * (1 - ease(e / 0.25));
    else if (e < 0.75) x = X_MAX * ease((e - 0.25) / 0.5);
    else x = X_MAX + (X_ASK - X_MAX) * ease((e - 0.75) / 0.25);
    const seen = e < 0.25 ? [x, X_ASK] : e < 0.75 ? [0, Math.max(x, X_ASK)] : [0, X_MAX];
    lo = seen[0]; hi = seen[1];
  }
  const x0 = Math.round(x);
  return plotScene({ data: d, loess: e > 0 ? { values: curve, from: lo, reveal: hi } : null, caption: CAPTIONS[2],
    window: windowAt(d, x0, SPAN0, { emph: a, weights: e > 0 ? 1 : b, line: e > 0 ? 1 : c, square: e > 0 ? 1 : q }) });
}

// ───────────── krok 2: wagi i średnia ważona do pokazania ─────────────

const HALF = 0.5, FAR = 0.8;
const w50 = weightOf(HALF), w80 = weightOf(FAR);
const weightedSums = (d: Tunnel, span: number): { wy: number; w: number } => {
  const w = localWindow(d, X_ASK, span);
  return { wy: w.members.reduce((acc, idx, j) => acc + w.weights[j] * d.y[idx], 0), w: w.sumW };
};

// ───────────── liczby kroku 5 ─────────────

interface Hump { h: number; before: number; after: number; base: number; hump: number }
/** Garb z pokazanych liczb: tło przy 130 m = pół wysokości krzywej przy 90 m + pół przy 170 m; garb = wysokość przy 130 m − tło. */
function humpOf(grid: ArrayLike<number>): Hump {
  const h = Math.round(grid[X_ASK] * 10) / 10, before = Math.round(grid[BASE_BEFORE] * 10) / 10, after = Math.round(grid[BASE_AFTER] * 10) / 10;
  const base = Math.round((HALF * before + HALF * after) * 100) / 100;
  return { h, before, after, base, hump: Math.round((h - base) * 100) / 100 };
}
const humpFormulas = (name: string, g: Hump, tag: string): LiveFormula[] => [
  { result: term(`tło przy ${X_ASK} m (${name})`, g.base, f2(g.base), tag),
    expr: [term('połowa', HALF, fmtNum(HALF, 1)), '×', term(`wysokość przy ${BASE_BEFORE} m`, g.before, f1(g.before), tag), '+', term('połowa', HALF, fmtNum(HALF, 1)), '×', term(`wysokość przy ${BASE_AFTER} m`, g.after, f1(g.after), tag)],
    note: 'Tło to środek między krzywą przed garbem a krzywą za garbem.' },
  { result: term(`garb ponad tło (${name})`, g.hump, f2(g.hump), tag),
    expr: [term(`wysokość przy ${X_ASK} m`, g.h, f1(g.h), tag), '−', term(`tło przy ${X_ASK} m`, g.base, f2(g.base), tag)] },
];

// ───────────── predykcja kroku 3 ─────────────

export const PREDICT_SPAN = '9.12-p-szerokosc';
const predictSpan: PredictTask = {
  kind: 'predykcja', id: PREDICT_SPAN, title: 'co zrobi szerokie okno z garbem',
  prompt: `Ustawiamy [[szerokość wygładzania]] na ${fmtFixed(SPAN_WIDE, 2)}: do każdego okna wchodzi ${fmtPct(SPAN_WIDE)} próbek, czyli prawie wszystkie. **Co stanie się z garbem krzywej przy ${X_ASK} m?**`,
  input: { type: 'choice', options: [
    { id: 'zostanie', text: 'Zostanie: więcej próbek w oknie, więc krzywa będzie dokładniejsza.' },
    { id: 'splaszczy', text: 'Spłaszczy się prawie do tła.' },
    { id: 'urosnie', text: 'Urośnie: okno obejmie więcej próbek z garbu.' },
    { id: 'przesunie', text: 'Przesunie się i zostanie przy końcu Tunelu.' },
  ] },
  hints: [
    'Okno obejmuje prawie cały Tunel. Zastanów się, co stoi w oknie poza garbem.',
    'Każdy punkt krzywej uśrednia próbki z całego okna, a garb to tylko niewielki odcinek Tunelu.',
    'Garb ma szerokość kilkudziesięciu metrów, a okno prawie dwustu: reszta Tunelu jest niższa, więc ściąga krzywą w dół.',
  ],
  explanation: 'Szerokie okno uśrednia garb z całym Tunelem, więc krzywa przy garbie schodzi w dół, w stronę prostej tła.',
  reveal: (answer, state) => {
    const d = (state as State).data, wide = h130(d, SPAN_WIDE), base = h130(d, SPAN0), ols130 = olsAt130(olsLine(d));
    const k = windowCount(SPAN_WIDE, d.x.length), id = String(answer);
    const truth = `przy ${fmtFixed(SPAN_WIDE, 2)} krzywa stoi przy ${X_ASK} m na ${ms1(wide)}, a przy ${fmtFixed(SPAN0, 2)} na ${ms1(base)}; prosta z kroku 1 daje tam ${f2(ols130)} ms`;
    const why: Record<string, string> = {
      splaszczy: `Tak. Okno z ${probki(k)} obejmuje prawie cały Tunel, więc garb jest uśredniany z resztą: krzywa schodzi z ${f1(base)} do ${f1(wide)} ms, w pobliże prostej z kroku 1.`,
      zostanie: `Kusi: więcej danych w oknie to zwykle dokładniejszy wynik. Ale dokładniejszy tylko wtedy, gdy kształt jest prostą. Okno z ${probki(k)} miesza garb z całym Tunelem, więc krzywa schodzi z ${f1(base)} do ${f1(wide)} ms.`,
      urosnie: `Kusi: w szerokim oknie jest więcej próbek z garbu. Ale jest w nim też reszta Tunelu, niższa od garbu, i to ona przeważa: krzywa schodzi z ${f1(base)} do ${f1(wide)} ms.`,
      przesunie: `Kusi: na końcu Tunelu krzywa rzeczywiście stoi wyżej. Ale to rosnące tło (od ok. ${fmtInt(BASE0)} do ${fmtInt(truthAt(X_MAX))} ms), a nie przesunięty garb. Garb nie wędruje, tylko traci wysokość: z ${f1(base)} do ${f1(wide)} ms.`,
    };
    return { truthText: truth, verdict: id === 'splaszczy' ? 'trafione' : 'daleko', comment: why[id] ?? why.zostanie };
  },
  samples: { correct: 'splaszczy', wrong: 'zostanie' },
};

// ───────────── kroki ─────────────

const steps: Array<Step<State>> = [
  {
    id: 'prosta', title: 'Prosta mija garb',
    what: (s) => {
      const d = s.data, l = olsLine(d), a = aboveLine(d, l, HUMP_LO, HUMP_HI), b = aboveLine(d, l, HUMP_HI, X_MAX);
      return `Każda kulka to jedna z ${fmtInt(N)} próbek czasu klatki z przejazdów przez Tunel: w poziomie metr od wejścia (0–${X_MAX} m), w pionie czas klatki. Blada pomarańczowa linia to [[prosta regresji]] z lekcji 9.1 dopasowana do wszystkich próbek: czas klatki = [[przesunięcie]] + [[nachylenie]] × metr, tu ${f2(l.a)} + ${f3(l.b)} × metr.\n\nPrzy ${X_ASK} m prosta stoi na ${f2(olsAt130(l))} ms. Między ${HUMP_LO} a ${HUMP_HI} m nad prostą leży ${a.above} z ${fmtCountCase(a.total, 'próbki', 'próbek')}, a między ${HUMP_HI} a ${X_MAX} m ${b.above} z ${fmtCountCase(b.total, 'próbki', 'próbek')}.`;
    },
    why: `Prosta widzi tylko ogólny trend i zakłada kształt z góry. Gdy próbki układają się inaczej, potrzebna jest krzywa, której wzoru nie zakładamy. W kroku ${stepNo('punkt')} zbudujemy ją z małych kawałków.`,
    formulas: (s) => {
      const l = olsLine(s.data), a = r2(l.a), b = r3(l.b), v = olsAt130(l);
      return [{ result: term(`prosta przy ${X_ASK} m`, v, f2(v), 'prosta'),
        expr: [term('przesunięcie', a, f2(a), 'prosta'), '+', term('nachylenie', b, f3(b), 'prosta'), '×', term('metr', X_ASK, fmtInt(X_ASK), 'probki')],
        note: `Wartość prostej przy ${X_ASK} m z jej wzoru.` }];
    },
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 1.5, lead: 'Kładziemy próbki z Tunelu na wykres.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : view(next, env, { appear: ease(t), ols: t > 0.75 ? olsLine(next.data) : null })) },
  },
  {
    id: 'punkt', title: 'Jeden punkt krzywej krok po kroku',
    what: (s) => {
      const d = s.data, w = localWindow(d, X_ASK, SPAN0), v = h130(d, SPAN0);
      return `Liczymy jeden punkt krzywej, przy ${X_ASK} m.\n\n(a) Okno: bierzemy ${fmtPct(SPAN0)} najbliższych próbek, czyli ${f2(SPAN0)} × ${fmtInt(N)} = ${fmtInt(w.k)} próbek. To [[okno]] (pas na scenie), tu po obu stronach punktu: od ${fmtFixed(w.xLo, 1)} do ${fmtFixed(w.xHi, 1)} m.\n\n(b) Wagi: im bliżej punktu, tym ważniejsza próbka. Waga = (1 − (odległość / największa odległość w oknie)³)³. Najbliższe próbki mają wagę bliską 1, próbka w połowie okna ${f2(w50)}, a przy ${fmtNum(FAR, 1)} największej odległości ${f2(w80)}; na brzegu okna waga to 0. Na scenie waga to krycie kulki.\n\n(c) Prosta: dopasowujemy [[metoda najmniejszych kwadratów|metodą najmniejszych kwadratów]] prostą, w której odstęp każdej próbki liczy się z jej wagą, więc bliskie próbki rządzą, a dalekie ledwo się liczą.\n\n(d) Odczyt: wartość tej prostej przy ${X_ASK} m to ${ms1(v)}. To jeden punkt krzywej (kwadrat na scenie).\n\n(e) Powtarzamy to dla każdego metra Tunelu, a punkty tworzą pomarańczową krzywą. Taka krzywa to [[lokalna regresja]] (local regression, LOESS).`;
    },
    why: `Krzywa składa się z setek małych prostych, a każda opisuje tylko swoje otoczenie, dlatego może zakręcić tam, gdzie zakręcają dane. W kroku ${stepNo('szerokosc')} zobaczymy, że o liczbie zakrętów decyduje rozmiar okna.`,
    formulas: (s) => {
      const d = s.data, w = localWindow(d, X_ASK, SPAN0), sums = weightedSums(d, SPAN0), wy = Math.round(sums.wy * 10) / 10, sw = Math.round(sums.w * 100) / 100, mean = Math.round((wy / sw) * 100) / 100;
      const cube = HALF * HALF * HALF, base = 1 - cube;
      return [
        { result: term('próbki w oknie', w.k, fmtInt(w.k), 'okno'), expr: [term('szerokość wygładzania', SPAN0, f2(SPAN0)), '×', term('liczba próbek', N, fmtInt(N), 'probki')] },
        { result: term('odległość względna do sześcianu', cube, fmtNum(cube, 3)), expr: [term('odległość względna', HALF, fmtNum(HALF, 1)), '×', term('odległość względna', HALF, fmtNum(HALF, 1)), '×', term('odległość względna', HALF, fmtNum(HALF, 1))], note: `Próbka w połowie okna: odległość względna to ${fmtNum(HALF, 1)}.` },
        { result: term('podstawa wagi', base, fmtNum(base, 3)), expr: [term('jeden', 1, '1'), '−', term('odległość względna do sześcianu', cube, fmtNum(cube, 3))] },
        { result: term('waga w połowie okna', w50, f2(w50), 'okno'), expr: [term('podstawa wagi', base, fmtNum(base, 3)), '×', term('podstawa wagi', base, fmtNum(base, 3)), '×', term('podstawa wagi', base, fmtNum(base, 3))], note: 'Zewnętrzny sześcian z wzoru wag.' },
        { result: term('średnia ważona czasów w oknie', mean, f2(mean), 'okno'), expr: [term('suma (waga × czas)', wy, f1(wy), 'okno'), '/', term('suma wag', sw, f2(sw), 'okno')],
          note: `Lokalna prosta dodatkowo uwzględnia nachylenie próbek w oknie, więc jej wartość przy ${X_ASK} m (${ms1(h130(d, SPAN0))}) może się od tej średniej różnić.` },
      ];
    },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 7, lead: `Bierzemy próbki z okna wokół ${X_ASK} m, dajemy im wagi, dopasowujemy prostą i przesuwamy się wzdłuż Tunelu.`, frame: frameBeats },
  },
  {
    id: 'szerokosc', title: 'Szerokość wygładzania', predict: predictSpan, controls: ['szerokosc', 'prawda'],
    what: (s, env) => {
      const d = s.data, span = spanOf(env), w = localWindow(d, X_ASK, span), v = h130(d, span);
      return `Udział próbek w oknie to szerokość wygładzania. To samo pojęcie co w lekcji 1.15, tu mierzone udziałem punktów w oknie. Suwak „szerokość wygładzania” działa od ${f2(SPAN_MIN)} do ${f2(SPAN_MAX)}.\n\nPrzy ${f2(span)} okno ma ${f2(span)} × ${fmtInt(N)} = ${fmtInt(w.k)} próbek (od ${fmtFixed(w.xLo, 1)} do ${fmtFixed(w.xHi, 1)} m), a krzywa przy ${X_ASK} m stoi na ${ms1(v)}. W tym losowaniu przy ${f2(SPAN_NARROW)} stałaby tam na ${ms1(h130(d, SPAN_NARROW))}, a przy ${f2(SPAN_WIDE)} na ${ms1(h130(d, SPAN_WIDE))}.\n\nPrzy wąskim oknie krzywa trafia w garb, ale zygzakuje: w ${fmtInt(OFFLINE_RUNS.span)} losowaniach poza odcinkiem ${ZONE_TXT} mijała prawdę średnio o ${fmtNum(WIGGLE_OFFLINE.narrow.mean, 1)} ms, a w najgorszym miejscu każdego losowania średnio o ${fmtNum(WIGGLE_OFFLINE.narrow.max, 1)} ms. Przy szerokim oknie jest gładko, ale garb się rozmywa. Spróbuj obu skrajów.`;
    },
    why: 'Wąskie okno to mało punktów, więc dużo szumu. Szerokie to gładko, ale ostre kształty się rozmywają. Wybór szerokości to ten sam kompromis co w lekcji 6.4 (obciążenie i rozrzut) oraz w lekcji 9.13.',
    formulas: (s, env) => {
      const span = spanOf(env), k = localWindow(s.data, X_ASK, span).k;
      return [{ result: term('próbki w oknie', k, fmtInt(k), 'okno'), expr: [term('szerokość wygładzania', span, f2(span)), '×', term('liczba próbek', N, fmtInt(N), 'probki')] }];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'sklejana', title: 'Druga droga: krzywa sklejana', controls: ['metoda', 'wezly', 'prawda'],
    what: (s, env) => {
      const d = s.data, k = knotsParam(env), fit = splineCurve(d, k), spline = fit.grid[X_ASK], span = spanOf(env), local = h130(d, span);
      const gap = X_MAX / (k + 1);
      const own = methodOf(env) === 'lokalna' ? `Na scenie jest teraz lokalna regresja o szerokości ${f2(span)}; przełącz „metodę”, żeby zobaczyć kawałki krzywej sklejanej. ` : '';
      return `Druga droga to [[krzywa sklejana]] (spline): kawałki wielomianów trzeciego stopnia, które łączą się w [[węzeł|węzłach]] (knot) bez skoku i bez załamania. Węzły rozkładamy równo: ${wezly(k)} ${verbFor(k, 'dzieli', 'dzielą', 'dzieli')} Tunel na ${kawalki(k + 1)} po ${fmtNum(gap, 1)} m. Całość dopasowujemy zwykłą [[metoda najmniejszych kwadratów|metodą najmniejszych kwadratów]], jak regresję z lekcji 9.4, tylko na specjalnych kolumnach.\n\n${own}Przy ${X_ASK} m krzywa sklejana stoi na ${ms1(spline)}, a lokalna regresja (szerokość ${f2(span)}) na ${ms1(local)}. W ${fmtInt(OFFLINE_RUNS.spline)} losowaniach: ${wezly(KNOTS0)} dawały tam średnio ${ms1(offlineSpline(KNOTS0))}, a ${wezly(KNOTS_MORE)} ${ms1(offlineSpline(KNOTS_MORE))}.`;
    },
    why: 'Zamiast szerokości okna decyduje liczba węzłów: im więcej, tym bardziej krzywa może się giąć, ale też tym łatwiej podąża za szumem. Jedna formuła na cały Tunel daje się zapisać i przenieść do raportu.',
    formulas: (_s, env) => {
      const k = knotsParam(env), gap = X_MAX / (k + 1);
      return [
        { result: term('liczba kawałków', k + 1, fmtInt(k + 1), 'wezly'), expr: [term('liczba węzłów', k, fmtInt(k), 'wezly'), '+', term('jeden', 1, '1')] },
        { result: term('odstęp między węzłami', gap, fmtNum(gap, 1), 'wezly'), expr: [term('długość Tunelu (m)', X_MAX, fmtInt(X_MAX)), '/', term('liczba kawałków', k + 1, fmtInt(k + 1), 'wezly')] },
        { result: term('współczynniki do dopasowania', 4 + k, fmtInt(4 + k), 'krzywa'), expr: [term('współczynniki wielomianu trzeciego stopnia', 4, '4'), '+', term('liczba węzłów', k, fmtInt(k), 'wezly')], note: 'Wielomian trzeciego stopnia ma cztery współczynniki, a każdy węzeł dokłada jeden.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['prawda'],
    what: (s) => {
      const d = s.data, lc = loessCurve(d, SPAN0), sp = splineCurve(d, KNOTS_MORE).grid, pl = peakOf(lc), ps = peakOf(sp), zone = humpZone(lc);
      const hl = humpOf(lc), hs = humpOf(sp);
      const where = zone ? `Pas na scenie: lokalna regresja leży co najmniej 1 ms ponad tłem od ${fmtInt(zone.lo)} do ${fmtInt(zone.hi)} m.` : 'Lokalna regresja nie wychodzi nigdzie o 1 ms ponad tło.';
      return `Obie metody przy rozsądnych ustawieniach (szerokość ${f2(SPAN0)} albo ${wezly(KNOTS_MORE)}) pokazują garb w środku Tunelu. W strefie ${ZONE_TXT} najwyższy punkt lokalnej regresji leży przy ${metr(pl.x)} (${ms1(pl.y)}), a krzywej sklejanej przy ${metr(ps.x)} (${ms1(ps.y)}). ${where}\n\nO ile garb wystaje? Tło przy ${X_ASK} m to środek krzywej przy ${BASE_BEFORE} m i przy ${BASE_AFTER} m. Lokalna regresja: 0,5 × ${f1(hl.before)} + 0,5 × ${f1(hl.after)} = ${f2(hl.base)} ms, garb ${f1(hl.h)} − ${f2(hl.base)} = ${f2(hl.hump)} ms. Krzywa sklejana: 0,5 × ${f1(hs.before)} + 0,5 × ${f1(hs.after)} = ${f2(hs.base)} ms, garb ${f1(hs.h)} − ${f2(hs.base)} = ${f2(hs.hump)} ms.\n\nPrzełącznik „pokaż prawdę” rysuje krzywą generatora (tylko w symulacji): wierzchołek ${ms1(TRUTH_PEAK)}, w tym garb ${ms1(BUMP)}. Przyczyny garbu szukamy w geometrii Tunelu przy ${X_ASK} m (część 12).`;
    },
    why: 'Dwie różne metody dają ten sam obraz, więc garb siedzi w danych, a nie w sposobie liczenia. Wiemy, gdzie i o ile klatka się wydłuża; dlaczego akurat tam, wyjaśni dopiero mapa Tunelu.',
    formulas: (s) => [...humpFormulas('lokalna regresja', humpOf(loessCurve(s.data, SPAN0)), 'krzywa'), ...humpFormulas('krzywa sklejana', humpOf(splineCurve(s.data, KNOTS_MORE).grid), 'krzywa')],
    apply: (s) => ({ ...s, phase: 5 }),
  },
];

const lesson: Lesson<State> = {
  id: '9.12', title: 'Gdzie w Tunelu klatka się wydłuża — i o ile?', part: 9, level: 'dodatek', requires: ['9.1'], defaultSeed: DEFAULT_SEED_912,
  question: `${fmtInt(N)} próbek czasu klatki z przejazdów przez Tunel, każda z pozycją kamery (metr od wejścia, 0–${X_MAX} m). Prosta z lekcji 9.1 mówi tylko: im dalej od wejścia, tym wolniej. Grafik podejrzewa, że gdzieś w środku jest ciężki odcinek. Jak narysować krzywą, która pokaże kształt zależności bez zgadywania jej wzoru, i jak nie dać się nabrać na zygzaki szumu?`,
  params: [
    { id: 'szerokosc', label: 'szerokość wygładzania', kind: 'slider', default: SPAN0, min: SPAN_MIN, max: SPAN_MAX, step: SPAN_STEP, format: (v) => fmtFixed(v, 2), help: `Krok ${stepNo('szerokosc')}: jaki udział próbek wchodzi do okna.` },
    { id: 'metoda', label: 'metoda', kind: 'choice', default: 'sklejana', options: [{ value: 'sklejana', label: 'krzywa sklejana' }, { value: 'lokalna', label: 'lokalna regresja' }], help: `Krok ${stepNo('sklejana')}: którą krzywą pokazać.` },
    { id: 'wezly', label: 'liczba węzłów', kind: 'slider', default: KNOTS0, min: 0, max: KNOTS_MAX, step: 1, format: (v) => fmtInt(v), help: `Krok ${stepNo('sklejana')}: ile węzłów dzieli Tunel na kawałki.` },
    { id: 'prawda', label: 'pokaż prawdę (tylko w symulacji)', kind: 'toggle', default: false, help: `Kroki ${stepNo('szerokosc')}–${stepNo('odpowiedz')}: przerywana prawdziwa krzywa generatora.` },
  ],
  setup, steps, view: (s, env) => view(s, env), sandbox, traps, tasks, sheet,
};
export default lesson;
