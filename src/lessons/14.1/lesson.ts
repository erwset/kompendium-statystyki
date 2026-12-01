/**
 * Lekcja 14.1 — Segmentacja: klastrowanie k-średnich.
 * Stan = sama faza; dane, przebieg algorytmu i dopasowania liczone raz na ziarno (model.lessonWorld).
 */
import { ease, lerp } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import { silhouettePoint, withinClusterSumOfSquares } from '../../stats/cluster';
import {
  B_FOUR, DEFAULT_SEED_141, HAND, K_TRUE, N, NEVER, P, agreement, bestKs, elbowK, inSeconds, lessonWorld,
  roundsToCalm, roundsVerdict, sq, stepNo, type LessonWorld,
} from './model';
import { clusterTable, cloudScene, graczy, pct, sil2, v3 } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

/** Faza + surowe wyniki losowania pokazane w krokach (środki startowe, liczba obrotów). */
export interface State { phase: number; start: number[][] | null; rounds: number | null }

const params: ParamDef[] = [
  { id: 'sekundy', label: 'Sesja w sekundach', help: 'Długość sesji zapisana w sekundach zamiast w minutach (bez standaryzacji).', kind: 'toggle', default: false },
  { id: 'k', label: 'Liczba skupisk k', kind: 'slider', default: K_TRUE, min: 1, max: 6, step: 1, format: (v) => fmtInt(v) },
  { id: 'brak', label: 'Dane bez struktury', help: 'Jedna chmura bez typów: te same średnie i odchylenia cech.', kind: 'toggle', default: false },
];
const kOf = (env: Env): number => Math.min(6, Math.max(1, Math.round(Number(env.params.k ?? K_TRUE))));

// ───────────────────────────── teksty pomocnicze ─────────────────────────────

const obrotow = (n: number): string => fmtCount(n, 'obrót', 'obroty', 'obrotów');
const handNames = Object.keys(HAND) as Array<keyof typeof HAND>;
const diffs = (a: readonly number[], b: readonly number[]): number[] => a.map((v, j) => Math.abs(v - b[j]));
/** „13² + 6² + 5² = 169 + 36 + 25 = 230". */
function sqSum(a: readonly number[], b: readonly number[]): string {
  const d = diffs(a, b);
  return `${d.map((x) => `${fmtInt(x)}²`).join(' + ')} = ${d.map((x) => fmtInt(x * x)).join(' + ')} = ${fmtInt(sq(a, b))}`;
}
/** Najbliższy środek (remis → niższy numer, jak w algorytmie). */
function nearest(p: readonly number[], centers: readonly (readonly number[])[]): number {
  let best = 0;
  centers.forEach((c, i) => { if (sq(p, c) < sq(p, centers[best])) best = i; });
  return best;
}
const shownWcss = (parts: ArrayLike<number>): number[] => Array.from(parts, (x) => Math.round(x));

function sqFormula(label: string, a: readonly number[], b: readonly number[], d = 0): LiveFormula {
  const parts = a.map((v, j) => (v - b[j]) ** 2);
  const names = ['różnica Areny²', 'różnica teleportów²', 'różnica sesji²'];
  const expr: LiveFormula['expr'] = [];
  parts.forEach((x, j) => { if (j) expr.push('+'); expr.push({ label: names[j], value: x, text: fmtFixed(x, d), tag: 'odleglosc' }); });
  return { result: { label, value: sq(a, b), text: fmtFixed(sq(a, b), d), tag: 'odleglosc' }, expr };
}

// ───────────────────────────── widok ─────────────────────────────

const setup = (_env: Env): State => ({ phase: 0, start: null, rounds: null });

function view(s: State, env: Env): SceneSpec {
  const w = lessonWorld(env);
  const ph = s.phase;
  const first = w.trace[0], last = w.trace[w.trace.length - 1];
  if (ph === 0) return cloudScene({ rows: [], labels: null, caption: 'Za chwilę na scenie staną gracze Stacji.' });
  if (ph === 1) return cloudScene({ rows: w.rows, labels: null, caption: 'Każda kulka to jeden gracz. Obracaj scenę myszą.' });
  if (ph === 2) {
    const nb = nearest(P, handNames.map((n) => HAND[n]));
    return cloudScene({ rows: w.rows, labels: null, p: { pos: P, label: -1 }, hand: HAND, segments: handNames.map((n, i) => ({ to: HAND[n], strong: i === nb })), caption: 'Gracz P i trzy przykładowe środki A, B, C; ciągła linia prowadzi do najbliższego.' });
  }
  if (ph === 3) return cloudScene({ rows: w.rows, labels: null, centers: first.centers, p: { pos: P, label: -1 }, segments: first.centers.map((c) => ({ to: c, strong: false })), caption: 'Sześciany 1, 2, 3 to wylosowane środki startowe.' });
  if (ph === 4) {
    const np = nearest(P, first.centers);
    return cloudScene({ rows: w.rows, labels: first.labels, centers: first.centers, p: { pos: P, label: np }, segments: first.centers.map((c, i) => ({ to: c, strong: i === np })), table: clusterTable(first.labels, first.centers), caption: 'Każdy gracz ma kolor najbliższego środka.' });
  }
  if (ph === 5) return cloudScene({ rows: w.rows, labels: first.labels, centers: w.trace[1].centers, table: clusterTable(first.labels, w.trace[1].centers), caption: 'Środki stoją w średnich swoich graczy; kolory jeszcze stare.' });
  if (ph === 6) return cloudScene({ rows: w.rows, labels: last.labels, centers: last.centers, table: clusterTable(last.labels, last.centers), caption: 'Po ostatnim obrocie nikt nie zmienia skupiska.' });
  if (ph === 7) return scaleView(w, env.params.sekundy === true);
  const k = kOf(env);
  if (ph === 8) {
    const f = w.curve[k - 1];
    return cloudScene({ rows: w.rows, labels: f.labels, centers: f.centers, table: clusterTable(f.labels, f.centers), chart: { curve: w.curve, k }, caption: 'Dane wystandaryzowane. Pod chmurą: suma kwadratów i średnia sylwetka dla k = 1…6.' });
  }
  const none = env.params.brak === true;
  const f = none ? w.none.curve[k - 1] : w.curve[k - 1];
  return cloudScene({ rows: none ? w.none.rows : w.rows, labels: f.labels, centers: f.centers, table: clusterTable(f.labels, f.centers), chart: { curve: w.curve, none: w.none.curve, k }, caption: none ? 'Chmura bez struktury: algorytm i tak tnie ją na k kawałków.' : 'Dane Stacji; linia przerywana: sylwetka danych bez struktury.' });
}

function scaleView(w: LessonWorld, seconds: boolean): SceneSpec {
  const f = seconds ? w.sec : w.curve[K_TRUE - 1];
  const pts = handNames.map((n) => (seconds ? inSeconds(HAND[n]) : HAND[n]));
  const nb = nearest(seconds ? inSeconds(P) : P, pts);
  return cloudScene({
    rows: w.rows, labels: f.labels, centers: f.centers, seconds, p: { pos: P, label: -1 }, hand: HAND,
    segments: handNames.map((n, i) => ({ to: HAND[n], strong: i === nb })), table: clusterTable(f.labels, f.centers, seconds),
    caption: seconds ? 'Sesja w sekundach, bez standaryzacji: skupiska układają się w plasterki po długości sesji.' : 'Dane wystandaryzowane: jednostka sesji nie ma znaczenia.',
  });
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_ROUNDS = '14.1-p-obroty';
export const PREDICT_NONE = '14.1-p-bez-struktury';
const DEFAULT_ROUNDS = roundsToCalm(lessonWorld(makeEnv(DEFAULT_SEED_141, {})).trace);

const predictRounds: PredictTask = {
  kind: 'predykcja', id: PREDICT_ROUNDS, title: 'po ilu obrotach spokój',
  prompt: 'Algorytm powtarza obroty: przesuń środki do średnich, przypisz graczy na nowo. Pierwszy obrót zaczął się w poprzednim kroku. **Po ilu obrotach nikt już nie zmieni skupiska?** Jeśli sądzisz, że algorytm będzie krążył bez końca, ustaw suwak na maksimum („nigdy”).',
  input: { type: 'slider', min: 1, max: NEVER, step: 1, format: (v) => (v >= NEVER ? 'nigdy' : obrotow(v)) },
  hints: [
    'Pomyśl, co każdy obrót robi z sumą kwadratów odległości graczy od ich środków.',
    `Ta suma w żadnym obrocie nie rośnie, a różnych podziałów ${fmtCountCase(N, 'gracza', 'graczy')} na ${fmtInt(K_TRUE)} grupy jest skończenie wiele, więc algorytm musi stanąć.`,
    'Przy wyraźnych grupach środki szybko zbliżają się do średnich typów i potem przesuwają się coraz mniej. Zwykle wystarcza od kilku do kilkunastu obrotów, nie setki.',
  ],
  explanation: 'Każdy obrót zmniejsza sumę kwadratów albo jej nie zmienia, a podziałów jest skończenie wiele, więc algorytm zawsze staje. Ile obrotów — zależy od startu.',
  reveal: (answer, _state, env) => {
    const r = roundsToCalm(lessonWorld(env).trace), g = Number(answer), verdict = roundsVerdict(g, r);
    const comment = g >= NEVER
      ? 'Algorytm nie może krążyć: każdy obrót zmniejsza sumę kwadratów albo jej nie zmienia, a podziałów jest skończenie wiele.'
      : verdict === 'trafione' ? 'Dobre wyczucie. Liczba obrotów zależy od losowego startu — inne ziarno da inną.' : 'Liczba obrotów zależy od losowego startu. Start blisko średnich typów kończy się po kilku obrotach; start z dwoma środkami w jednym typie wlecze się dłużej, bo środek musi powoli przejść do sąsiedniej grupy.';
    return { truthText: obrotow(r), verdict, comment };
  },
  samples: { correct: DEFAULT_ROUNDS, wrong: NEVER },
};

const predictNone: PredictTask = {
  kind: 'predykcja', id: PREDICT_NONE, title: 'dane bez struktury',
  prompt: 'Weźmy dane bez żadnej struktury: jedną chmurę graczy bez typów i k = 3. **Co zrobi algorytm k-średnich?**',
  input: { type: 'choice', options: [{ id: 'trzy', text: 'Zwróci trzy skupiska' }, { id: 'blad', text: 'Zgłosi, że skupisk nie ma' }, { id: 'jedno', text: 'Zwróci jedno skupisko' }] },
  hints: ['Przypomnij sobie kroki algorytmu: czy któryś sprawdza, czy grupy istnieją?', 'Algorytm dostaje k z góry i na końcu każdy gracz ma najbliższy z k środków.', 'Przypisz do najbliższego z trzech środków → przesuń → powtórz: wynik to zawsze trzy grupy, także w jednej chmurze.'],
  explanation: 'k-średnich zawsze zwraca dokładnie k grup. Czy są prawdziwe, mówi dopiero sylwetka i porównanie z danymi bez struktury.',
  reveal: (answer, _state, env) => {
    const s = lessonWorld(env).none.curve[K_TRUE - 1].sil, ok = answer === 'trzy';
    return {
      truthText: `trzy skupiska (sylwetka ${sil2(s)})`, verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Tak: algorytm nie umie odmówić. Niska sylwetka zdradza, że to kawałki jednej chmury.' : 'Algorytm nie ma kroku „sprawdź, czy grupy istnieją”. Zawsze zwraca k skupisk; o ich sensie mówi dopiero sylwetka.',
    };
  },
  samples: { correct: 'trzy', wrong: 'blad' },
};

// ───────────────────────────── kroki ─────────────────────────────

const hashOrder = (i: number, n: number): number => ((i * 7919) % n) / n;

const steps: Array<Step<State>> = [
  {
    id: 'punkty', title: 'Gracze jako punkty',
    what: `Na scenie stoi ${graczy(N)} Stacji. Każdy to kulka w trzech osiach: minuty w Arenie na sesję (x), teleporty na sesję (y) i długość sesji w minutach (z). Każda z tych liczb to [[cecha]] (feature) — liczba opisująca gracza. Obracaj scenę myszą i szukaj kierunku, z którego widać przerwy między grupami kulek.`,
    why: `„Podobni gracze” to teraz bliskie punkty. Żeby szukać grup, trzeba umieć zmierzyć, jak blisko są dwa punkty — to krok ${stepNo('odleglosc')}.`,
    apply: (s) => ({ ...s, phase: 1 }),
    animate: {
      duration: 1.5, lead: 'Gracze wchodzą na scenę.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const sc = view(next, env);
        const fade = (i: number): number => 0.85 * ease(Math.min(1, Math.max(0, t * 2 - hashOrder(i, N))));
        return { ...sc, actors: sc.actors.map((a) => (a.kind === 'blocks' && a.id === 'gracze' ? { ...a, items: a.items.map((it, i) => ({ ...it, opacity: fade(i) })) } : a)) };
      },
    },
  },
  {
    id: 'odleglosc', title: 'Odległość',
    what: (() => {
      const [a, b, c] = handNames.map((n) => sq(P, HAND[n]));
      return `Gracz P ma ${v3(P)} — kolejno Arena, teleporty, sesja. Przykładowy środek A to ${v3(HAND.A)}. Różnice cecha po cesze: ${fmtList(diffs(P, HAND.A).map((x) => fmtInt(x)))}. [[odległość euklidesowa]] (Euclidean distance) = pierwiastek z (różnica Areny² + różnica teleportów² + różnica sesji²).\n\nDo A: ${sqSum(P, HAND.A)}, odległość = pierwiastek z ${fmtInt(a)} = ${fmtFixed(Math.sqrt(a), 1)}. Do B ${v3(HAND.B)}: ${sqSum(P, HAND.B)}, odległość ${fmtFixed(Math.sqrt(b), 1)}. Do C ${v3(HAND.C)}: ${sqSum(P, HAND.C)}, odległość ${fmtFixed(Math.sqrt(c), 1)}. Najbliżej jest B, o włos przed A.`;
    })(),
    why: `Bez miary odległości nie ma „najbliższego”. Kwadraty usuwają znak różnicy, a pierwiastek wraca do skali różnic. Zauważ, że dodajemy minuty do teleportów — wrócimy do tego w kroku ${stepNo('skala')}.`,
    formulas: () => handNames.map((n) => sqFormula(`kwadrat odległości P–${n}`, P, HAND[n])),
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'start', title: 'Start: k środków',
    what: (_s, env) => {
      const c = lessonWorld(env).trace[0].centers;
      return `Wybieramy liczbę grup k = ${K_TRUE} i losujemy ${fmtInt(K_TRUE)} graczy. Ich punkty stają się pierwszymi środkami: ${fmtList(c.map((x, i) => `${i + 1} = ${v3(x)}`))}. Tak startuje algorytm [[k-średnich]] (k-means): dzieli graczy na k grup, czyli [[skupisko|skupisk]] (cluster). Skupisko to grupa graczy bliższych sobie nawzajem niż innym. Przerywane linie łączą P z nowymi środkami.`;
    },
    why: 'Algorytm potrzebuje punktu zaczepienia. Liczbę k podajemy z góry — algorytm sam jej nie wybierze. Start jest losowy, więc inne ziarno da inny początek.',
    apply: (s, env) => ({ ...s, phase: 3, start: lessonWorld(env).trace[0].centers.map((c) => [...c]) }),
  },
  {
    id: 'przypisz', title: 'Przypisz do najbliższego',
    what: (_s, env) => {
      const { centers, labels } = lessonWorld(env).trace[0];
      const d = centers.map((c) => sq(P, c)), np = nearest(P, centers);
      const tie = d.filter((x) => x === d[np]).length > 1 ? ' (remis rozstrzyga niższy numer)' : '';
      const sizes = centers.map((_, c) => labels.filter((l) => l === c).length);
      return `Każda kulka bierze kolor najbliższego środka. Gracz P: kwadraty odległości do środków 1, 2 i 3 wynoszą ${fmtList(d.map((x) => fmtInt(x)))}, więc P trafia do skupiska ${np + 1}${tie}. Skupiska liczą ${fmtList(sizes.map((x) => fmtInt(x)))} graczy.`;
    },
    why: `To pierwszy podział. Środki były wylosowane, więc nie muszą leżeć w środku swoich grup — poprawi to krok ${stepNo('przesun')}.`,
    formulas: (_s, env) => lessonWorld(env).trace[0].centers.map((c, i) => sqFormula(`kwadrat odległości P od środka ${i + 1}`, P, c)),
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 1.8, lead: 'Kulki po kolei biorą kolor najbliższego środka.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const w = lessonWorld(env), { centers, labels } = w.trace[0], np = nearest(P, centers);
        return cloudScene({ rows: w.rows, labels, colored: (i) => hashOrder(i, N) < t, centers, p: { pos: P, label: t > 0.5 ? np : -1 }, segments: centers.map((c, i) => ({ to: c, strong: t > 0.5 && i === np })), table: clusterTable(labels, centers), caption: 'Kulki biorą kolor najbliższego środka.' });
      },
    },
  },
  {
    id: 'przesun', title: 'Przesuń środek do średniej',
    what: (_s, env) => {
      const w = lessonWorld(env), cols = [0, 1, 2].map((j) => B_FOUR.map((r) => r[j]));
      const part = (name: string, xs: number[]): string => `${name}: ${xs.map((x) => fmtInt(x)).join(' + ')} = ${fmtInt(xs.reduce((a, b) => a + b, 0))}, ${fmtInt(xs.reduce((a, b) => a + b, 0))} / ${xs.length} = ${fmtInt(xs.reduce((a, b) => a + b, 0) / xs.length)}`;
      return `Nowy środek = średnia cech graczy w skupisku. Przykład na ${fmtCountCase(B_FOUR.length, 'graczu', 'graczach')} jednego skupiska — ${part('Arena', cols[0])}; ${part('teleporty', cols[1])}; ${part('sesja', cols[2])}. Nowy środek = ${v3(cols.map((xs) => xs.reduce((a, b) => a + b, 0) / xs.length))}.\n\nNa scenie każdy środek pojechał do średniej swoich graczy: ${fmtList(w.trace[1].centers.map((c, i) => `${i + 1} = ${v3(c, 1)}`))}.`;
    },
    why: 'Środek ma być „typowym” graczem swojego skupiska. Po przesunięciu część graczy może mieć bliżej do innego środka — dlatego trzeba ich przypisać na nowo.',
    formulas: () => ['Arena', 'teleporty', 'sesja'].map((name, j) => {
      const xs = B_FOUR.map((r) => r[j]), total = xs.reduce((a, b) => a + b, 0);
      return { result: { label: `nowy środek: ${name}`, value: total / xs.length, text: fmtInt(total / xs.length), tag: 'srodek' }, expr: [{ label: `suma: ${name}`, value: total, text: fmtInt(total) }, '/', { label: 'liczba graczy', value: xs.length, text: fmtInt(xs.length) }] };
    }),
    apply: (s) => ({ ...s, phase: 5 }),
    animate: {
      duration: 1.5, lead: 'Środki jadą do średnich swoich graczy.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const w = lessonWorld(env), a = w.trace[0].centers, b = w.trace[1].centers, e = ease(t);
        const centers = a.map((c, i) => c.map((v, j) => lerp(v, b[i][j], e)));
        return cloudScene({ rows: w.rows, labels: w.trace[0].labels, centers, table: clusterTable(w.trace[0].labels, centers), caption: 'Środki jadą do średnich swoich graczy.' });
      },
    },
  },
  {
    id: 'powtarzaj', title: 'Powtarzaj do spokoju', predict: predictRounds,
    what: (_s, env) => {
      const tr = lessonWorld(env).trace, r = roundsToCalm(tr);
      const changed = tr.slice(1).map((x) => fmtInt(x.changed));
      const sums = tr.map((x) => fmtInt(shownWcss(withinParts(env, x)).reduce((a, b) => a + b, 0)));
      return `Obrót = przesuń środki + przypisz graczy na nowo. Liczba graczy, którzy zmienili skupisko w kolejnych obrotach: ${changed.join(' → ')}. W obrocie nr ${fmtInt(r)} nikt nie zmienił skupiska, więc algorytm staje.\n\n[[suma kwadratów wewnątrz skupisk]] (within-cluster sum of squares, inertia) = suma po graczach (odległość do własnego środka)². Od startu przez kolejne obroty: ${sums.join(' → ')}. Ta suma maleje albo stoi — nigdy nie rośnie.`;
    },
    why: 'Przypisanie do najbliższego środka nie wydłuża żadnej odległości, a średnia to punkt o najmniejszej sumie kwadratów odległości do swoich graczy. Każdy obrót może więc tylko zmniejszyć sumę kwadratów, a różnych podziałów jest skończenie wiele — algorytm musi stanąć.',
    formulas: (_s, env) => {
      const tr = lessonWorld(env).trace, parts = shownWcss(withinParts(env, tr[tr.length - 1]));
      const expr: LiveFormula['expr'] = [];
      parts.forEach((x, i) => { if (i) expr.push('+'); expr.push({ label: `skupisko ${i + 1}`, value: x, text: fmtInt(x), tag: `s${i}` }); });
      const total = parts.reduce((a, b) => a + b, 0);
      return [{ result: { label: 'suma kwadratów wewnątrz skupisk', value: total, text: fmtInt(total), tag: 'wcss' }, expr, note: 'Każdy składnik zaokrąglony do całości; wynik to suma pokazanych składników.' }];
    },
    apply: (s, env) => ({ ...s, phase: 6, rounds: roundsToCalm(lessonWorld(env).trace) }),
    animate: {
      duration: 3, lead: 'Algorytm wykonuje kolejne obroty: przesuń, przypisz.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const w = lessonWorld(env), tr = w.trace, L = tr.length - 1;
        // obrót j: środki z tr[j] jadą do tr[j + 1] (pierwsza połowa), potem kolory z tr[j + 1]
        const u = 1 + t * (L - 1), j = Math.min(L - 1, Math.floor(u)), p = u - j;
        const from = tr[j].centers, to = tr[Math.min(L, j + 1)].centers, e = ease(Math.min(1, p * 2));
        const centers = from.map((c, i) => c.map((v, d) => lerp(v, to[i][d], e)));
        const labels = p < 0.5 ? tr[j].labels : tr[Math.min(L, j + 1)].labels;
        return cloudScene({ rows: w.rows, labels, centers, table: clusterTable(labels, centers), caption: `Obrót ${Math.min(L, j + 1)}.` });
      },
    },
  },
  {
    id: 'skala', title: 'Skala cech', controls: ['sekundy'],
    what: (_s, env) => {
      const w = lessonWorld(env), ps = inSeconds(P);
      const d = handNames.map((n) => Math.sqrt(sq(ps, inSeconds(HAND[n]))));
      const nb = nearest(ps, handNames.map((n) => inSeconds(HAND[n])));
      const z = (P[2] - w.meanSession) / w.sdSession;
      const agSec = agreement(w.sec.labels, w.truth, K_TRUE), agStd = agreement(w.curve[K_TRUE - 1].labels, w.truth, K_TRUE);
      const sessions = w.sec.centers.map((c) => c[2]).sort((a, b) => a - b);
      const dA = diffs(ps, inSeconds(HAND.A));
      return `Wracamy do gracza P z kroku ${stepNo('odleglosc')}, ale długość sesji zapisujemy w sekundach (${fmtInt(ps[2])} zamiast ${fmtInt(P[2])}). Kwadrat odległości do A: ${dA.map((x) => `${fmtInt(x)}²`).join(' + ')} = ${dA.map((x) => fmtInt(x * x)).join(' + ')} = ${fmtInt(sq(ps, inSeconds(HAND.A)))}. Odległości do A, B i C: ${d.slice(0, -1).map((x) => fmtFixed(x, 1)).join('; ')} i ${fmtFixed(d[d.length - 1], 1)} — teraz najbliżej jest ${handNames[nb]}. Zmiana jednostki jednej cechy zmieniła przydział.\n\nNa całych danych w sekundach skupiska układają się w plasterki po długości sesji (średnie sesji w skupiskach: ${fmtList(sessions.map((x) => `${fmtFixed(x, 1)} min`))}); do skupiska zgodnego z prawdziwym typem trafia ${pct(agSec)} graczy. Lekarstwo: standaryzacja (lekcja 1.9) — wynik z = (wartość − średnia) / odchylenie. Dla sesji P: (${fmtInt(P[2])} − ${fmtFixed(w.meanSession, 1)}) / ${fmtFixed(w.sdSession, 1)} = ${fmtFixed(z, 2)}. Po standaryzacji zgodność wynosi ${pct(agStd)}, w minutach i w sekundach tak samo. Od tego kroku liczymy na danych wystandaryzowanych. ${env.params.sekundy === true ? 'Przełącznik „Sesja w sekundach” jest włączony: scena pokazuje podział na surowych sekundach.' : 'Włącz przełącznik „Sesja w sekundach”, żeby zobaczyć podział na surowych sekundach.'}`;
    },
    why: 'Odległość dodaje do siebie liczby w różnych jednostkach. Bez wspólnej skali wygrywa cecha o największych liczbach. Po standaryzacji każda cecha ma odchylenie 1, więc minuty, teleporty i sekundy ważą tyle samo, a jednostka sesji przestaje mieć znaczenie.',
    formulas: (_s, env) => {
      const w = lessonWorld(env), z = (P[2] - w.meanSession) / w.sdSession;
      const ps = inSeconds(P);
      return [
        sqFormula('kwadrat odległości P–A, sesja w sekundach', ps, inSeconds(HAND.A)),
        { result: { label: 'wynik z sesji P', value: z, text: fmtFixed(z, 2) }, expr: ['(', { label: 'sesja P [min]', value: P[2], text: fmtInt(P[2]) }, '−', { label: 'średnia sesji', value: w.meanSession, text: fmtFixed(w.meanSession, 1) }, ')', '/', { label: 'odchylenie sesji', value: w.sdSession, text: fmtFixed(w.sdSession, 1) }], note: 'Średnia i odchylenie dokładne; pokazane w zaokrągleniu.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'ile', title: 'Ile skupisk: łokieć i sylwetka', controls: ['k'],
    what: (_s, env) => {
      const w = lessonWorld(env), k = kOf(env), f = w.curve[k - 1], best = bestKs(w.curve), e = elbowK(w.curve);
      return `Pod chmurą po lewej: [[suma kwadratów wewnątrz skupisk|suma kwadratów]] na danych wystandaryzowanych dla k = 1…6: ${w.curve.map((x) => fmtInt(x.wcss)).join(' → ')}. Przy k = 1 to (${fmtInt(N)} − 1) × 3: każda z trzech cech ma po standaryzacji odchylenie 1. Spadek łamie się przy k = ${e} — to [[łokieć]] (elbow method).\n\nPo prawej: [[sylwetka]] (silhouette). Sylwetka gracza = (b − a) / większe z (a, b), gdzie a = średnia odległość do graczy własnego skupiska, b = średnia odległość do graczy najbliższego obcego skupiska. Średnia sylwetka jest najwyższa przy k = ${fmtList(best.map((x) => fmtInt(x)), 'i')} (${sil2(w.curve[best[0] - 1].sil)}). Suwak „Liczba skupisk k”: teraz k = ${k}${k > 1 ? `, sylwetka ${sil2(f.sil)}` : ' — przy jednym skupisku sylwetki nie ma (brak obcego skupiska)'}.`;
    },
    why: 'Suma kwadratów spada, gdy dokładamy skupiska — przy k równym liczbie graczy byłaby zerem. Sama więc niczego nie rozstrzyga. Szukamy miejsca, w którym dalsze dzielenie przestaje się opłacać: łokcia i najwyższej sylwetki.',
    formulas: (_s, env) => {
      const w = lessonWorld(env), k = kOf(env), out: LiveFormula[] = [
        { result: { label: 'suma kwadratów przy k = 1', value: w.curve[0].wcss, text: fmtInt(w.curve[0].wcss), tag: 'wcss' }, expr: ['(', { label: 'liczba graczy', value: N, text: fmtInt(N) }, '−', '1', ')', '×', { label: 'liczba cech', value: 3, text: '3' }] },
      ];
      if (k > 1) {
        const sp = silhouettePoint(w.std, w.curve[k - 1].labels, 0);
        out.push({ result: { label: 'sylwetka gracza nr 1', value: sp.s, text: fmtFixed(sp.s, 2), tag: 'sylwetka' }, expr: ['(', { label: 'b: do najbliższego obcego', value: sp.b, text: fmtFixed(sp.b, 2) }, '−', { label: 'a: do swoich', value: sp.a, text: fmtFixed(sp.a, 2) }, ')', '/', { label: 'większe z (a, b)', value: Math.max(sp.a, sp.b), text: fmtFixed(Math.max(sp.a, sp.b), 2) }], note: 'a i b pokazane w zaokrągleniu; sylwetka z dokładnych.' });
      }
      return out;
    },
    apply: (s) => ({ ...s, phase: 8 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', predict: predictNone, controls: ['brak', 'k'],
    what: (_s, env) => {
      const w = lessonWorld(env), s3 = w.curve[K_TRUE - 1].sil, s0 = w.none.curve[K_TRUE - 1].sil;
      const noneSils = w.none.curve.slice(1).map((f) => f.sil), spread = Math.max(...noneSils) - Math.min(...noneSils);
      const real = bestKs(w.curve).includes(K_TRUE) && elbowK(w.curve) === K_TRUE;
      return `Przełącznik „Dane bez struktury” podmienia graczy na jedną chmurę bez typów (te same średnie i odchylenia cech). Algorytm i tak zwraca k skupisk. Przy k = ${K_TRUE} średnia sylwetka spada do ${sil2(s0)} (dane Stacji: ${sil2(s3)}, ${krotnie(s3 / s0)} więcej). Linia przerywana to sylwetka bez struktury dla k = 2…6: ${noneSils.map(sil2).join(' → ')} — ${spread <= 0.05 ? `prawie płasko: wszystkie między ${sil2(Math.min(...noneSils))} a ${sil2(Math.max(...noneSils))}, nic nie wystaje tak jak ${sil2(s3)} na danych Stacji` : 'bez szczytu tak wyraźnego jak w danych Stacji'}.\n\n${real ? `Odpowiedź: w danych Stacji trzy typy są prawdziwe — sylwetka ${sil2(s3)} i wyraźny łokieć przy k = ${K_TRUE}.` : `W tym losowaniu łokieć i szczyt sylwetki nie wskazują zgodnie k = ${K_TRUE}; sylwetka przy k = ${K_TRUE} wynosi ${sil2(s3)}.`} Dowodem nie jest to, że algorytm coś zwrócił, tylko porównanie z danymi bez struktury.`;
    },
    why: 'k-średnich zawsze odpowiada. Czy odpowiedź coś znaczy, sprawdzamy osobno: porównaniem z danymi bez struktury, a w lekcji 14.3 także stabilnością podziału.',
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

function withinParts(env: Env, st: { labels: number[]; centers: number[][] }): Float64Array {
  return withinClusterSumOfSquares(lessonWorld(env).rows, st.labels, st.centers).perCluster;
}

const lesson: Lesson<State> = {
  id: '14.1', title: 'Marketing chce trzech typów graczy — czy dane naprawdę się na nie dzielą?', part: 14, level: 'rdzeń', requires: ['1.9', '1.15'],
  defaultSeed: DEFAULT_SEED_141,
  question: `Mamy ${graczy(N)} Stacji, każdy opisany trzema liczbami z ostatniego miesiąca: minuty w Arenie na sesję, teleporty na sesję i długość sesji w minutach. Dział marketingu chce „trzech typów graczy” do kampanii. Algorytm grupujący zawsze zwróci trzy grupy — skąd wiadomo, czy to trzy prawdziwe typy, czy trzy kawałki jednej chmury?`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
