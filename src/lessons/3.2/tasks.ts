/**
 * Lekcja 3.2 — sześć zadań ze specyfikacji:
 *   1 liczbowe (dokładnie 3 przycięcia na 10 wejść), 2 predykcja na scenie (zakres ok. 95% dni przy 80 sesjach),
 *   3 manipulacja (dopasuj p do stosów — zadanie stałe części 3), 4 dobierz metodę (zadanie stałe),
 *   5 znajdź błąd, 6 liczbowe (dni z co najmniej 6 awariami w miesiącu).
 * Klucze liczone tymi samymi funkcjami co lekcja (binomialPmf, binomialSf ze src/stats/dist.ts).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LineSeries, Task, Vec3 } from '../../engine/types';
import { binomialDist } from '../../stats/dist';
import { DEFAULT_SEED, EX, K_ALARM, TWO_SD, MONTH_DAYS, N0, P0, P_SLIDER, STREAM_TASK_FIT, STREAM_TASK_RANGE, atLeast, dayCounts, drawSessions, paths, pmf, shareSd, stepNo, theoryMean, theorySd } from './model';
import { awarii, awariami, awariiD, dni, sesji, term } from './scene';
import { makeEnv } from '../../engine/env';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17, viewWidth: 23 };
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const onGrid = (p: number): number => Math.round(Math.min(1, Math.max(0, p)) * 100) / 100;
const krokNr = (id: Parameters<typeof stepNo>[0]): string => fmtInt(stepNo(id));

/** Histogram liczby sukcesów w dniach: stosy (dane) i obrys ze wzoru, oś 0…kMax. */
interface HistLook {
  counts: readonly number[];
  n: number;
  p: number;
  kMax: number;
  title: string;
  /** Tytuł osi poziomej, np. „liczba sesji z awarią w dniu”. */
  axisTitle: string;
  range?: [number, number];
  caption: string;
}
const H = { x0: -10, x1: 10, y0: -6.2, h: 11.4 };

function histScene(o: HistLook) {
  const bins = o.kMax + 1;
  const bw = (H.x1 - H.x0) / bins;
  const x = (k: number): number => H.x0 + bw * (k + 0.5);
  const totals: number[] = new Array(bins).fill(0);
  for (const c of o.counts) if (c <= o.kMax) totals[c] += 1;
  const days = o.counts.length;
  let top = Math.max(...totals);
  for (let k = 0; k <= o.kMax; k++) top = Math.max(top, days * pmf(k, o.n, o.p));
  const y = (v: number): number => H.y0 + (H.h * v) / Math.max(1, top * 1.08);
  const blocks: BlockItem[] = [];
  totals.forEach((c, k) => {
    if (c > 0) blocks.push({ key: k, pos: [x(k), (H.y0 + y(c)) / 2, 0], size: [bw * 0.84, y(c) - H.y0, 0.3], color: 'blue', tags: ['dane'], info: `${fmtInt(k)}: ${dni(c)}` });
  });
  const pts: Vec3[] = [[H.x0, H.y0, 0.5]];
  for (let k = 0; k <= o.kMax; k++) {
    const h = y(days * pmf(k, o.n, o.p));
    pts.push([x(k) - bw / 2, h, 0.5], [x(k) + bw / 2, h, 0.5]);
  }
  pts.push([H.x1, H.y0, 0.5]);
  const series: LineSeries[] = [{ key: 'obrys', points: pts, color: 'ink', width: 2.5, tags: ['wzor'] }];
  const extra: ActorSpec[] = [];
  const labels: LabelItem[] = [{ key: 'tytul', pos: [0, 7.4, 0], text: o.title, style: 'title', keepLit: true }];
  if (o.range) {
    const [a, b] = o.range;
    extra.push({ kind: 'plane', id: 'zakres', center: [(x(a) + x(b)) / 2, H.y0 + H.h / 2, -0.3], size: [x(b) - x(a) + bw, H.h], normal: 'z', color: 'accent', opacity: 0.14, tags: ['zakres'] });
    labels.push({ key: 'zakres', pos: [(x(a) + x(b)) / 2, H.y0 + H.h + 0.4, 0], text: `Twój zakres: ${fmtInt(a)}–${fmtInt(b)}`, style: 'value', color: 'accent', tags: ['zakres'] });
  }
  const step = o.kMax > 20 ? 5 : 1;
  const ticks = Array.from({ length: bins }, (_, k) => ({ t: (k + 0.5) / bins, ...(k % step === 0 ? { label: fmtInt(k) } : {}) }));
  const actors: ActorSpec[] = [
    ...extra,
    { kind: 'blocks', id: 'stosy', shape: 'box', items: blocks },
    { kind: 'lines', id: 'linie', series },
    { kind: 'axis', id: 'os-x', from: [H.x0, H.y0, 0], to: [H.x1, H.y0, 0], ticks, title: o.axisTitle },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM, actors, caption: o.caption };
}

// ───────────────────────────── zadanie 1 ─────────────────────────────

export const Z1 = { n: 10, k: 3, p: 0.3 };
const Z1_C = paths(Z1.n, Z1.k);
/** „(10 × 9 × 8) / (3 × 2 × 1)” z liczb zadania. */
const Z1_CALC = `(${Array.from({ length: Z1.k }, (_, i) => fmtInt(Z1.n - i)).join(' × ')}) / (${Array.from({ length: Z1.k }, (_, i) => fmtInt(Z1.k - i)).join(' × ')})`;
const Z1_PK = Z1.p ** Z1.k;
const Z1_QK = (1 - Z1.p) ** (Z1.n - Z1.k);
const Z1_ANS = pmf(Z1.k, Z1.n, Z1.p);

// ───────────────────────────── zadanie 2: zakres 95% ─────────────────────────────

export const Z2 = { n: N0 * 4, days: 500, kMax: 30, lo: 0.9, hi: 0.99 };
const Z2_TARGET = 0.95;
const Z2_DIST = binomialDist(Z2.n, P0);
export const Z2_RANGE: [number, number] = [Z2_DIST.quantile((1 - Z2_TARGET) / 2), Z2_DIST.quantile((1 + Z2_TARGET) / 2)];
export const z2Mass = (a: number, b: number): number => {
  let s = 0;
  for (let k = Math.max(0, Math.ceil(Math.min(a, b))); k <= Math.min(Z2.n, Math.floor(Math.max(a, b))); k++) s += pmf(k, Z2.n, P0);
  return s;
};
const Z2_ID = '3.2-z2';
/** Średnia ± 1 odchylenie w pełnych koszykach (typowa pomyłka: za wąsko). */
export const Z2_ONE: [number, number] = [Math.ceil(theoryMean(Z2.n, P0) - theorySd(Z2.n, P0)), Math.floor(theoryMean(Z2.n, P0) + theorySd(Z2.n, P0))];

interface RangeState {
  counts: number[];
}
const z2Demo: Demo<RangeState> = {
  params: [],
  intro: `${dni(Z2.days)} po ${fmtInt(Z2.n)} sesji z szansą awarii ${fmtNum(P0)}. Obrys: wzór dwumianowy. Zaznaczone pole: Twój zakres.`,
  init: (env) => ({ counts: dayCounts(drawSessions(env, Z2.days, Z2.n, P0, STREAM_TASK_RANGE), Z2.n) }),
  view(s, env) {
    const a = env.answers[Z2_ID];
    const range = Array.isArray(a) && a.length === 2 ? ([Math.min(+a[0], +a[1]), Math.max(+a[0], +a[1])] as [number, number]) : undefined;
    return histScene({ counts: s.counts, n: Z2.n, p: P0, kMax: Z2.kMax, title: `${dni(Z2.days)} po ${sesji(Z2.n)}: liczba awarii`, axisTitle: 'liczba sesji z awarią w dniu', range, caption: 'Stosy: dni z symulacji. Obrys: wzór dwumianowy. Pole: zakres z Twojej odpowiedzi.' });
  },
  formulas: () => [
    { result: term('średnia liczba awarii', theoryMean(Z2.n, P0), fmtNum(theoryMean(Z2.n, P0), 2)), expr: [term('n', Z2.n, fmtInt(Z2.n)), '×', term('p', P0, fmtNum(P0))] },
    { result: term('odchylenie', theorySd(Z2.n, P0), fmtFixed(theorySd(Z2.n, P0), 2)), expr: ['pierwiastek z (', term('n × p × (1 − p)', theorySd(Z2.n, P0) ** 2, fmtFixed(theorySd(Z2.n, P0) ** 2, 2)), ')'] },
  ],
};

// ───────────────────────────── zadanie 3: dopasuj p ─────────────────────────────

export const Z3 = { n: 25, days: 300, p: 0.3, tol: 0.02 };
interface FitState {
  p: number;
  counts: number[];
}
export const z3Counts = (seed: number): number[] => dayCounts(drawSessions(makeEnv(seed, {}), Z3.days, Z3.n, Z3.p, STREAM_TASK_FIT), Z3.n);
/** |p − średnia / n| ≤ 0,02, porównane na liczbach całkowitych: |p × 100 × dni × n / 100 − suma| ≤ 0,02 × dni × n. */
export function z3Gap(p: number, sum: number): number {
  return Math.round(onGrid(p) * 100) * ((Z3.days * Z3.n) / 100) - sum;
}
const Z3_LIMIT = Math.round(Z3.tol * Z3.days * Z3.n);
/** Przykład w podpowiedzi 3: środek stosów przy prawdziwym p. */
const Z3_EX = theoryMean(Z3.n, Z3.p);
const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const Z3_DEFAULT_SUM = sumOf(z3Counts(DEFAULT_SEED));

const z3Demo: Demo<FitState> = {
  params: [{ id: 'p', label: 'Parametr p obrysu', kind: 'slider', default: 0.5, min: P_SLIDER.min, max: P_SLIDER.max, step: P_SLIDER.step, format: (v) => fmtNum(v) }],
  intro: `${dni(Z3.days)}, codziennie ${sesji(Z3.n)}; stosy pokazują, w ilu dniach ile sesji miało przycięcie. Obrys: wzór dwumianowy z n = ${fmtInt(Z3.n)} i p z suwaka.`,
  init: (env) => ({ p: onGrid(num(env.params.p, 0.5)), counts: dayCounts(drawSessions(env, Z3.days, Z3.n, Z3.p, STREAM_TASK_FIT), Z3.n) }),
  view: (s) => histScene({ counts: s.counts, n: Z3.n, p: s.p, kMax: Z3.n, title: `obrys: n = ${fmtInt(Z3.n)}, p = ${fmtNum(s.p)}`, axisTitle: 'liczba sesji z przycięciem w dniu', caption: `Stosy: dane z ${dni(Z3.days)}. Obrys: wzór dwumianowy z p z suwaka.` }),
};

// ───────────────────────────── zadanie 6 ─────────────────────────────

const TAIL0 = atLeast(K_ALARM, N0, P0);
/** Zadanie 5: liczba awarii „dziś”. */
const Z5_TODAY = 2;
const Z6_ANS = MONTH_DAYS * TAIL0;
const PMF_K = pmf(K_ALARM, N0, P0);

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '3.2-z1',
    title: 'Przycięcia w Tunelu',
    prompt: `Ktoś wchodzi do Tunelu ${fmtInt(Z1.n)} razy. Przy każdym wejściu szansa przycięcia wynosi ${fmtNum(Z1.p)}, niezależnie od innych wejść.\n\n**Jaka jest szansa, że przycięć będzie dokładnie ${fmtInt(Z1.k)}?** Podaj wynik z dokładnością do trzech miejsc po przecinku.`,
    answer: Z1_ANS,
    tolerance: 0.003,
    answerText: fmtFixed(Z1_ANS, 3),
    mistakes: [
      { value: Z1_PK, tolerance: 0.002, message: `To szansa samych ${fmtInt(Z1.k)} przycięć: brakuje szansy, że pozostałe wejścia są gładkie, i liczby ścieżek.` },
      { value: Z1_PK * Z1_QK, tolerance: 0.0005, message: 'To szansa jednej konkretnej kolejności przycięć. Takich kolejności jest więcej — pomnóż przez ich liczbę.' },
      { value: Z1.p, tolerance: 0.005, message: 'To szansa przycięcia przy jednym wejściu, nie szansa wyniku całej serii wejść.' },
    ],
    solution: [
      'szansa dokładnie k = liczba ścieżek × p do potęgi k × (1 − p) do potęgi (n − k)',
      `liczba ścieżek = liczba kombinacji „${fmtInt(Z1.k)} z ${fmtInt(Z1.n)}” = ${Z1_CALC} = ${fmtInt(Z1_C)}`,
      `${fmtNum(Z1.p)} do potęgi ${fmtInt(Z1.k)} = ${fmtFixed(Z1_PK, 3)}; ${fmtNum(1 - Z1.p)} do potęgi ${fmtInt(Z1.n - Z1.k)} = ${fmtFixed(Z1_QK, 5)}`,
      `${fmtInt(Z1_C)} × ${fmtFixed(Z1_PK, 3)} × ${fmtFixed(Z1_QK, 5)} ≈ ${fmtFixed(Z1_ANS, 3)}`,
    ],
    hints: [
      `Wzór słowny z kroku ${krokNr('slupek')}: szansa dokładnie k = liczba ścieżek × p do potęgi k × (1 − p) do potęgi (n − k). Co jest tu n, k i p?`,
      `n = ${fmtInt(Z1.n)}, k = ${fmtInt(Z1.k)}, p = ${fmtNum(Z1.p)}. Liczba ścieżek to liczba kombinacji „${fmtInt(Z1.k)} z ${fmtInt(Z1.n)}”: ${Z1_CALC} = ${fmtInt(Z1_C)}.`,
      `${fmtNum(Z1.p)} do potęgi ${fmtInt(Z1.k)} = ${fmtFixed(Z1_PK, 3)}. ${fmtNum(1 - Z1.p)} do potęgi ${fmtInt(Z1.n - Z1.k)} = ${fmtFixed(Z1_QK, 5)}. Razem: ${fmtInt(Z1_C)} × ${fmtFixed(Z1_PK, 3)} × ${fmtFixed(Z1_QK, 5)} ≈ ${fmtFixed(Z1_ANS, 3)}.`,
    ],
    explanation: `Każda kolejność ${fmtInt(Z1.k)} przycięć i ${fmtInt(Z1.n - Z1.k)} gładkich wejść ma tę samą szansę ${fmtFixed(Z1_PK, 3)} × ${fmtFixed(Z1_QK, 5)}, a takich kolejności jest ${fmtInt(Z1_C)}. Wynik: ${fmtFixed(Z1_ANS, 3)}.`,
    samples: { correct: fmtFixed(Z1_ANS, 3), wrong: fmtFixed(Z1_PK, 3) },
  },
  {
    kind: 'predykcja',
    id: Z2_ID,
    title: 'Zakres zwykłych dni',
    prompt: `Zamiast ${fmtInt(N0)} sprawdzamy ${sesji(Z2.n)} dziennie; szansa awarii w sesji wynosi ${fmtNum(P0)}.\n\n**Zaznacz zakres liczby awarii, w którym zmieści się ok. ${fmtPct(Z2_TARGET)} dni.** Potem zobaczysz ${dni(Z2.days)} z symulacji.`,
    input: { type: 'range', min: 0, max: Z2.kMax, step: 1, format: (v) => fmtInt(v) },
    hints: [
      'Zacznij od środka: ile awarii średnio przy tej liczbie sesji?',
      `średnia = n × p = ${fmtInt(Z2.n)} × ${fmtNum(P0)} = ${fmtNum(theoryMean(Z2.n, P0))}; odchylenie = pierwiastek z (n × p × (1 − p)). Jedno odchylenie w każdą stronę to za mało.`,
      `odchylenie = pierwiastek z (${fmtInt(Z2.n)} × ${fmtNum(P0)} × ${fmtNum(1 - P0)}) = pierwiastek z ${fmtNum(theorySd(Z2.n, P0) ** 2, 2)} ≈ ${fmtFixed(theorySd(Z2.n, P0), 2)}. Ok. ${fmtPct(Z2_TARGET)} dni leży w zakresie średnia ± ${fmtInt(TWO_SD)} odchylenia: od ok. ${fmtNum(theoryMean(Z2.n, P0) - TWO_SD * theorySd(Z2.n, P0), 1)} do ok. ${fmtNum(theoryMean(Z2.n, P0) + TWO_SD * theorySd(Z2.n, P0), 1)}. Zaokrąglij do pełnych koszyków.`,
    ],
    explanation: `Ze wzoru: średnia ${fmtNum(theoryMean(Z2.n, P0))}, odchylenie ${fmtFixed(theorySd(Z2.n, P0), 2)}. Koszyki od ${fmtInt(Z2_RANGE[0])} do ${fmtInt(Z2_RANGE[1])} obejmują ${fmtPct(z2Mass(...Z2_RANGE), 0)} dni. Zakres średnia ± 1 odchylenie (od ${fmtInt(Z2_ONE[0])} do ${fmtInt(Z2_ONE[1])}) obejmuje tylko ${fmtPct(z2Mass(...Z2_ONE), 0)} dni.`,
    demo: z2Demo,
    reveal(answer, state) {
      const [a0, b0] = Array.isArray(answer) ? answer : [0, 0];
      const a = Math.min(a0, b0);
      const b = Math.max(a0, b0);
      const mass = z2Mass(a, b);
      const s = state as RangeState | undefined;
      const inData = s ? s.counts.filter((c) => c >= a && c <= b).length : 0;
      const same = a === Z2_RANGE[0] && b === Z2_RANGE[1];
      const truthText = `koszyki ${fmtInt(a)}–${fmtInt(b)} obejmują ${fmtPct(mass, 1)} dni ze wzoru${same ? '' : `; np. od ${fmtInt(Z2_RANGE[0])} do ${fmtInt(Z2_RANGE[1])} — ${fmtPct(z2Mass(...Z2_RANGE), 1)}`}`;
      const data = s ? ` W ${fmtInt(Z2.days)} dniach symulacji w Twoim zakresie ${verbFor(inData, 'zmieścił się', 'zmieściły się', 'zmieściło się')} ${dni(inData)} (${fmtPct(inData / Z2.days, 1)}).` : '';
      if (mass >= Z2.lo && mass <= Z2.hi) return { truthText, verdict: 'trafione', comment: `Trafione: zakres obejmuje ${fmtPct(mass, 1)} dni.${data}` };
      if (mass > Z2.hi) return { truthText, verdict: 'blisko', comment: `Za szeroko: zakres obejmuje ${fmtPct(mass, 1)} dni, prawie wszystkie. Można go zawęzić.${data}` };
      return {
        truthText,
        verdict: mass >= 0.6 ? 'blisko' : 'daleko',
        comment: `Za wąsko: zakres obejmuje tylko ${fmtPct(mass, 1)} dni. Średnia ± 1 odchylenie obejmuje ok. ${fmtPct(z2Mass(...Z2_ONE), 0)} dni, więc potrzeba szerzej — ok. ± ${fmtInt(TWO_SD)} odchylenia.${data}`,
      };
    },
    samples: { correct: Z2_RANGE, wrong: Z2_ONE },
  },
  {
    kind: 'manipulacja',
    id: '3.2-z3',
    title: 'Dopasuj p do stosów',
    prompt: `Codziennie sprawdzamy ${sesji(Z3.n)}. Stosy pokazują liczbę sesji z przycięciem w każdym z ${fmtInt(Z3.days)} dni; szansy przycięcia nie zdradzamy.\n\n**Ustaw p tak, żeby obrys pasował do stosów:** p ma się różnić od średniej liczby przycięć podzielonej przez ${fmtInt(Z3.n)} najwyżej o ${fmtNum(Z3.tol)}.`,
    demo: z3Demo,
    hints: [
      'Gdzie leży środek ciężkości stosów? Obrys powinien mieć środek w tym samym miejscu.',
      `Środek obrysu to średnia = n × p = ${fmtInt(Z3.n)} × p. Odczytaj, wokół którego koszyka skupiają się stosy.`,
      `p = średnia / ${fmtInt(Z3.n)}. Gdy stosy skupiają się np. wokół ${fmtNum(Z3_EX, 1)}, wychodzi p = ${fmtNum(Z3_EX, 1)} / ${fmtInt(Z3.n)} = ${fmtFixed(Z3_EX / Z3.n, 2)}. Dopracuj suwakiem — status mówi, w którą stronę.`,
    ],
    explanation: `Tak wygląda [[dopasowanie rozkładu]] dwumianowego przy znanym n: p = średnia liczba sukcesów / n. Dane wylosowano z p = ${fmtNum(Z3.p)}, ale dopasowujemy do danych, nie do prawdy, której nie znamy.`,
    check(state) {
      const s = state as FitState;
      const gap = z3Gap(s.p, sumOf(s.counts));
      if (Math.abs(gap) <= Z3_LIMIT) return { ok: true, status: `Obrys z p = ${fmtNum(s.p)} pasuje: środek obrysu leży przy środku stosów.` };
      return { ok: false, status: `Przy p = ${fmtNum(s.p)} obrys leży ${gap > 0 ? 'na prawo' : 'na lewo'} od stosów — ${gap > 0 ? 'zmniejsz' : 'zwiększ'} p.` };
    },
    samples: { correct: { p: onGrid(Z3_DEFAULT_SUM / (Z3.days * Z3.n)) }, wrong: { p: 0.5 } },
  },
  {
    kind: 'dobierz-metode',
    id: '3.2-z4',
    title: 'Czy to rozkład dwumianowy?',
    prompt: '**Do każdej sytuacji dobierz opis.** Dwumianowy wymaga stałej liczby powtórzeń, wyniku tak/nie, tej samej szansy i niezależności.',
    options: [
      { id: 'dwum', label: 'dwumianowy' },
      { id: 'zj', label: 'zero-jedynkowy' },
      { id: 'brak-n', label: 'nie: brak stałej liczby powtórzeń' },
      { id: 'zalezne', label: 'nie: powtórzenia zależne' },
      { id: 'zmienna', label: 'nie: szansa się zmienia' },
    ],
    scenarios: [
      { id: 'awarie50', text: `Liczba awarii wśród ${fmtInt(EX.daySessions)} losowych sesji dnia.`, correct: 'dwum', why: `Stałe n = ${fmtInt(EX.daySessions)}, każda sesja tak/nie, losowe sesje mają tę samą szansę i nie zależą od siebie.` },
      { id: 'jedna', text: 'Czy jedna sesja miała awarię.', correct: 'zj', why: 'Jedno powtórzenie z wynikiem tak/nie — to dwumianowy z n = 1, czyli zero-jedynkowy.' },
      { id: 'godzina', text: 'Liczba błędów serwera w ciągu godziny.', correct: 'brak-n', why: 'Nie ma listy powtórzeń, z której każde daje tak/nie — błędy pojawiają się w czasie. To zliczenie w oknie (lekcja 3.5).' },
      { id: 'serie', text: `Liczba przycięć w ${fmtInt(EX.entries)} kolejnych wejściach, gdy przycięcia chodzą seriami.`, correct: 'zalezne', why: 'Przycięcie zwiększa szansę następnego, więc wejścia nie są niezależne.' },
      { id: 'tydzien', text: `Liczba sesji z FPS poniżej ${fmtInt(EX.fps)} wśród ${fmtInt(EX.fpsSessions)} sesji z całego tygodnia, gdy w weekend jest tłok.`, correct: 'zmienna', why: 'Sesje z weekendu mają inną szansę niż z dni powszednich — jak w pułapce 1.' },
    ],
    hints: [
      'Dla każdej sytuacji sprawdź po kolei cztery warunki: stała liczba powtórzeń, wynik tak/nie, ta sama szansa, niezależność.',
      'Jeśli powtórzenie jest jedno — to szczególny przypadek. Jeśli nie da się policzyć powtórzeń — brak stałego n. Serie i tłok psują dwa różne warunki.',
      `Dwumianowy: ${fmtInt(EX.daySessions)} losowych sesji. Zero-jedynkowy: jedna sesja. Brak n: błędy w godzinie. Zależne: przycięcia seriami. Szansa się zmienia: tydzień z tłokiem w weekend.`,
    ],
    explanation: 'Rozkład dwumianowy to cztery warunki naraz. Każdy z trzech „nie” psuje jeden z nich, a zero-jedynkowy to dwumianowy z jednym powtórzeniem.',
    samples: {
      correct: { awarie50: 'dwum', jedna: 'zj', godzina: 'brak-n', serie: 'zalezne', tydzien: 'zmienna' },
      wrong: { awarie50: 'dwum', jedna: 'dwum', godzina: 'dwum', serie: 'zalezne', tydzien: 'zmienna' },
    },
  },
  {
    kind: 'znajdz-blad',
    id: '3.2-z5',
    title: 'Poprawka zadziałała?',
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje.**',
    context: `Szansa awarii w sesji: ${fmtPct(P0)}. Codziennie sprawdzamy ${sesji(N0)}.`,
    segments: [
      { id: 's1', text: `Wczoraj ${awarii(K_ALARM)} na ${fmtInt(N0)} (${fmtPct(K_ALARM / N0)}),`, isError: false, why: 'To zwykły opis danych: liczba i odsetek się zgadzają.' },
      { id: 's2', text: `dziś ${awarii(Z5_TODAY)} (${fmtPct(Z5_TODAY / N0)}),`, isError: false, why: 'Też poprawny opis danych.' },
      {
        id: 's3',
        text: `odsetek spadł ${krotnie(K_ALARM / Z5_TODAY)},`,
        isError: true,
        why: `Liczby się zgadzają, ale „spadek” sugeruje zmianę. Oba dni mieszczą się w zwykłym rozrzucie: dzień z co najwyżej ${awariami(Z5_TODAY)} zdarza się z szansą ok. ${fmtPct(1 - atLeast(Z5_TODAY + 1, N0, P0))}, a dzień z co najmniej ${fmtInt(K_ALARM)} — ok. ${fmtPct(TAIL0, 1)}. Odchylenie odsetka z ${sesji(N0)} to ok. ${fmtNum(Math.round(shareSd(N0, P0) * 100))} punktów.`,
      },
      { id: 's4', text: 'więc poprawka z wczorajszego wieczoru zadziałała.', isError: true, why: 'Z dwóch dni nie da się tego powiedzieć: taki skok zdarza się bez żadnej poprawki. Potrzeba wielu dni albo większej próby.' },
    ],
    correctReasoning: `Odchylenie odsetka z ${sesji(N0)} to ok. ${fmtNum(Math.round(shareSd(N0, P0) * 100))} punktów procentowych, więc ${fmtPct(K_ALARM / N0)} i ${fmtPct(Z5_TODAY / N0)} to zwykłe dni przy szansie ${fmtPct(P0)}. Żeby ocenić poprawkę, porównujemy wiele dni przed i po albo sprawdzamy więcej sesji (lekcja 7.1, część 11).`,
    hints: [
      'Opis danych jest prawdziwy. Szukaj miejsca, w którym z opisu robi się wniosek o zmianie.',
      `Jak często przy szansie ${fmtPct(P0)} zdarza się dzień z ${fmtInt(K_ALARM)} awariami, a jak często z ${fmtInt(Z5_TODAY)}? Wyniki z kroku ${krokNr('odpowiedz')} i z obrysu.`,
      `Szansa co najwyżej ${awariiD(Z5_TODAY)} ≈ ${fmtFixed(1 - atLeast(Z5_TODAY + 1, N0, P0), 2)}, co najmniej ${fmtInt(K_ALARM)} ≈ ${fmtFixed(TAIL0, 3)}. Oba dni są zwyczajne, więc „spadek ${krotnie(K_ALARM / Z5_TODAY)}” to szum, a wniosek o poprawce nie ma podstaw. Błędne: trzeci i czwarty fragment.`,
    ],
    explanation: `Dwa dni po ${sesji(N0)} to za mało, żeby odróżnić skutek poprawki od zwykłego rozrzutu. Odsetek z małej próby skacze o kilka punktów bez żadnej przyczyny.`,
    samples: { correct: ['s3', 's4'], wrong: ['s1'] },
  },
  {
    kind: 'liczbowe',
    id: '3.2-z6',
    title: 'Ile takich dni w miesiącu',
    prompt: `Szansa awarii w sesji wynosi ${fmtPct(P0)}, codziennie sprawdzamy ${sesji(N0)}, nic się nie zmienia.\n\n**Ile dni w ${fmtInt(MONTH_DAYS)}-dniowym miesiącu będzie średnio miało co najmniej ${awariiD(K_ALARM)}?** Podaj z dokładnością do jednego miejsca po przecinku.`,
    answer: Z6_ANS,
    tolerance: 0.1,
    answerText: fmtFixed(Z6_ANS, 1),
    mistakes: [
      { value: 0, tolerance: 0.05, message: 'Przy stałej szansie takie dni i tak się zdarzają — rzadko, ale nie nigdy.' },
      { value: TAIL0, tolerance: 0.01, message: 'To szansa dla jednego dnia. Pytanie jest o liczbę takich dni w całym miesiącu.' },
      { value: MONTH_DAYS * PMF_K, tolerance: 0.05, message: `Policzone dni z dokładnie ${awariami(K_ALARM)}. Pytanie jest o co najmniej ${fmtInt(K_ALARM)} — dolicz dni z większą liczbą awarii.` },
    ],
    solution: [
      `szansa co najmniej ${awariiD(K_ALARM)} w jednym dniu ≈ ${fmtFixed(TAIL0, 4)} (krok ${krokNr('odpowiedz')})`,
      'średnia liczba takich dni = liczba dni × szansa dla jednego dnia',
      `${fmtInt(MONTH_DAYS)} × ${fmtFixed(TAIL0, 4)} ≈ ${fmtFixed(Z6_ANS, 1)}`,
    ],
    hints: [
      `Zacznij od szansy dla jednego dnia — policzyliśmy ją w kroku ${krokNr('odpowiedz')}.`,
      `Szansa co najmniej ${awariiD(K_ALARM)} w dniu ≈ ${fmtFixed(TAIL0, 4)}. Średnia liczba takich dni to [[wartość oczekiwana]] z lekcji 2.9: liczba dni × szansa.`,
      `${fmtInt(MONTH_DAYS)} × ${fmtFixed(TAIL0, 4)} = ${fmtFixed(MONTH_DAYS * Number(fmtFixed(TAIL0, 4).replace(',', '.')), 3)} ≈ ${fmtFixed(Z6_ANS, 1)}.`,
    ],
    explanation: `Średnio ${fmtFixed(Z6_ANS, 1)} takiego dnia w miesiącu — bez żadnej zmiany w grze. Dzień z ${awariami(K_ALARM)} na ${fmtInt(N0)} to więc coś, co zobaczysz ok. ${fmtCount(Math.round(Z6_ANS), 'raz', 'razy', 'razy')} w miesiącu.`,
    samples: { correct: fmtFixed(Z6_ANS, 1), wrong: '0' },
  },
];
