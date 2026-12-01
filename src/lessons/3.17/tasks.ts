/**
 * Lekcja 3.17 — zadania: odchylenie mieszanki (Tunel), kto jest kim (Bayes), dolina (predykcja na scenie),
 * dopasowanie mieszanki do histogramu Warsztatu, dobór rozkładu do opisu, znajdź błąd (percentyle).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, FindErrorTask, ManipulationTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { generateMixture, zoneFrameMs } from '../../world';
import {
  ABOVE_AVG, BIN, BUDGET, DIFF, P95, H_STRONG, H_WEAK, M_STRONG, M_WEAK, MEAN, Q_AVG, Q_MIX, Q_STRONG, Q_WEAK, SD, STREAM_DATA, TUNEL_W, W_WEAK, WS_N, WS_SD, WS_W, WS_ZONE,
  binGroups, dataSplit, humps, mixPdf, twoGroups, type Data, type Mix,
} from './model';
import { WIDE_BOX, WIDE_CAM, chartActors, mixCurves, niceMax } from './scene';

// ───────────────────────────── 1. odchylenie mieszanki ─────────────────────────────

const T1_WITHIN = SD * SD;
const T1_BETWEEN = TUNEL_W * (1 - TUNEL_W) * DIFF * DIFF;
const T1_VAR = T1_WITHIN + T1_BETWEEN;
const z1: NumericTask = {
  kind: 'liczbowe', id: '3.17-z1', title: 'Odchylenie całości w Tunelu', unit: 'ms',
  prompt: `Tunel: ${fmtPct(TUNEL_W)} sesji na słabym sprzęcie (środek ${fmtNum(M_WEAK)} ms), ${fmtPct(1 - TUNEL_W)} na mocnym (środek ${fmtNum(M_STRONG)} ms), odchylenie w każdej grupie ${fmtNum(SD)} ms. **Ile wynosi odchylenie całości?** Podaj w ms z dokładnością do setnych.`,
  answer: Math.sqrt(T1_VAR), tolerance: 0.03, answerText: `${fmtFixed(Math.sqrt(T1_VAR), 2)} ms`,
  mistakes: [
    { value: SD, message: 'To tylko rozrzut wewnątrz grup. Brakuje części między grupami: środki leżą daleko od siebie.' },
    { value: Math.sqrt(T1_BETWEEN), message: 'To tylko rozrzut między grupami. Dodaj wariancję wewnątrz grup, zanim weźmiesz pierwiastek.' },
    { value: Math.sqrt(T1_WITHIN + TUNEL_W * DIFF * DIFF), message: 'Między grupami mnożysz przez oba udziały: słabego i mocnego.' },
    { value: T1_VAR, message: 'To wariancja całości. Odchylenie to jej pierwiastek.' },
  ],
  hints: [
    'Rozbij rozrzut na część wewnątrz grup i część między grupami. Dodaje się wariancje, nie odchylenia.',
    `Wewnątrz grup: ${fmtNum(SD)} × ${fmtNum(SD)} = ${fmtNum(T1_WITHIN)}. Między grupami: ${fmtNum(TUNEL_W)} × ${fmtNum(1 - TUNEL_W)} × ${fmtNum(DIFF)} × ${fmtNum(DIFF)} = ${fmtNum(T1_BETWEEN, 2)}.`,
    `wariancja = ${fmtNum(T1_WITHIN)} + ${fmtNum(T1_BETWEEN, 2)} = ${fmtNum(T1_VAR, 2)}; odchylenie = pierwiastek z ${fmtNum(T1_VAR, 2)} ≈ ${fmtFixed(Math.sqrt(T1_VAR), 2)} ms`,
  ],
  solution: [
    `zmienność wewnątrz grup = ${fmtNum(SD)} × ${fmtNum(SD)} = ${fmtNum(T1_WITHIN)}`,
    `zmienność między grupami = udział słabego × udział mocnego × (różnica środków)² = ${fmtNum(TUNEL_W)} × ${fmtNum(1 - TUNEL_W)} × ${fmtNum(DIFF)} × ${fmtNum(DIFF)} = ${fmtNum(T1_BETWEEN, 2)}`,
    `wariancja całości = ${fmtNum(T1_WITHIN)} + ${fmtNum(T1_BETWEEN, 2)} = ${fmtNum(T1_VAR, 2)}, odchylenie = pierwiastek z ${fmtNum(T1_VAR, 2)} ≈ ${fmtFixed(Math.sqrt(T1_VAR), 2)} ms`,
  ],
  explanation: `Odchylenie całości (${fmtFixed(Math.sqrt(T1_VAR), 2)} ms) jest ponad dwa razy większe niż w każdej grupie, choć żadna grupa nie jest „niestabilna”: większość rozrzutu to różnica sprzętu.`,
  samples: { correct: fmtFixed(Math.sqrt(T1_VAR), 2), wrong: fmtNum(SD) },
};

// ───────────────────────────── 2. kto jest kim ─────────────────────────────

/** Odstępstwo od specyfikacji (21 ms): krok 6 liczy już sesję 21 ms, więc zadanie bierze sesję 20 ms. */
export const Z2_X = 20;
const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;
const HW = r4(H_WEAK(Z2_X));
const HS = r4(H_STRONG(Z2_X));
const NW = W_WEAK * HW;
const NS = (1 - W_WEAK) * HS;
const z2: NumericTask = {
  kind: 'liczbowe', id: '3.17-z2', title: 'Kto jest kim',
  prompt: `Sesja w Arenie miała średnio ${fmtInt(Z2_X)} ms. Wysokość dzwonu słabego sprzętu w ${fmtInt(Z2_X)} ms to ${fmtFixed(HW, 4)}, mocnego ${fmtFixed(HS, 4)}; udziały: słaby ${fmtPct(W_WEAK)}, mocny ${fmtPct(1 - W_WEAK)}. **Jaka jest szansa, że to sesja na słabym sprzęcie?** Podaj ułamek z dokładnością do setnych.`,
  answer: NW / (NW + NS), tolerance: 0.01, answerText: fmtFixed(NW / (NW + NS), 2),
  mistakes: [
    { value: HW / (HW + HS), tolerance: 0.01, message: 'Porównujesz same wysokości krzywych. Grupy mają różne udziały — każdą wysokość pomnóż najpierw przez udział grupy.' },
    { value: W_WEAK, tolerance: 0.01, message: `To sam udział słabego sprzętu, zanim zobaczyliśmy czas sesji. Czas ${fmtInt(Z2_X)} ms zmienia tę szansę.` },
  ],
  hints: [
    'To wzór Bayesa z lekcji 2.7, tylko zamiast szans stoją wysokości krzywych.',
    `Liczniki: ${fmtNum(W_WEAK)} × ${fmtFixed(HW, 4)} = ${fmtNum(NW, 5)} dla słabego i ${fmtNum(1 - W_WEAK)} × ${fmtFixed(HS, 4)} = ${fmtNum(NS, 5)} dla mocnego.`,
    `szansa słabego = ${fmtNum(NW, 5)} / (${fmtNum(NW, 5)} + ${fmtNum(NS, 5)}) = ${fmtNum(NW, 5)} / ${fmtNum(NW + NS, 5)} ≈ ${fmtFixed(NW / (NW + NS), 2)}`,
  ],
  solution: [
    `słaby: waga × wysokość = ${fmtNum(W_WEAK)} × ${fmtFixed(HW, 4)} = ${fmtNum(NW, 5)}`,
    `mocny: waga × wysokość = ${fmtNum(1 - W_WEAK)} × ${fmtFixed(HS, 4)} = ${fmtNum(NS, 5)}`,
    `szansa słabego = ${fmtNum(NW, 5)} / (${fmtNum(NW, 5)} + ${fmtNum(NS, 5)}) ≈ ${fmtFixed(NW / (NW + NS), 2)}`,
  ],
  explanation: `W ${fmtInt(Z2_X)} ms krzywa mocnego sprzętu jest wyższa, a do tego mocnych sesji jest więcej. Obie rzeczy ciągną szansę słabego w dół, poniżej jego udziału ${fmtPct(W_WEAK)}.`,
  samples: { correct: fmtFixed(NW / (NW + NS), 2), wrong: fmtNum(W_WEAK) },
};

// ───────────────────────────── 3. dolina (predykcja na scenie) ─────────────────────────────

const VALLEY_MAX = 8;
const VALLEY_STEP = 0.1;
interface ValleyState {
  diff: number;
  lamp: number | null;
}
/** Odstępstwo od specyfikacji (odchylenie 2 ms): predykcja przed krokiem 4 pyta już o 2 ms, więc zadanie bierze 1,5 ms. */
export const Z3_SD = 1.5;
const valleyMix = (d: number): Mix => twoGroups(0.5, d, Z3_SD);
/** Werdykt z3: próg = 2 × 1,5 = 3 ms; „każda różnica daje dwa garby” (≤ 2) → daleko. */
export function z3Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const truth = 2 * Z3_SD;
  if (Math.abs(g - truth) <= 0.5) return 'trafione';
  if (g <= 2) return 'daleko';
  return Math.abs(g - truth) <= 1.5 ? 'blisko' : 'daleko';
}
const valleyDemo: Demo<ValleyState> = {
  params: [],
  init: () => ({ diff: 0, lamp: null }),
  view: (s) => ({
    camera: WIDE_CAM,
    actors: [
      ...chartActors({
        id: 'dolina', box: WIDE_BOX, domain: [8, 32], yMax: 140, xStep: 4, xTitle: 'czas [ms]', yTitle: 'sesje w koszyku',
        curves: mixCurves(valleyMix(s.diff), 1000 * BIN),
      }),
      { kind: 'blocks', id: 'lampka', shape: 'sphere', items: [{ key: 'l', pos: [6.6, 4.4, 0.3], size: 0.45, color: s.lamp === null ? 'grid' : 'accent', glow: s.lamp !== null, info: 'lampka: zapala się przy pierwszym ustawieniu z dwoma garbami' }] },
      { kind: 'labels', id: 'dolina-stan', items: [{ key: 'd', pos: [6.1, 4.4, 0.3], text: `różnica środków ${fmtFixed(s.diff, 1)} ms`, style: 'value', anchor: 'right' }] },
    ],
    caption: s.lamp === null ? `Udziały po równo, odchylenie w grupach ${fmtNum(Z3_SD)} ms. Przycisk przesuwa środki od siebie.` : 'Lampka świeci: krzywa ma dwa garby.',
  }),
  actions: [
    {
      id: 'przesun',
      label: `Przesuń środki od 0 do ${fmtInt(VALLEY_MAX)} ms`,
      *run() {
        let cur: ValleyState = { diff: 0, lamp: null };
        for (let i = 0; i * VALLEY_STEP <= VALLEY_MAX + 1e-9; i++) {
          const d = Math.round(i * VALLEY_STEP * 10) / 10;
          cur = { diff: d, lamp: cur.lamp ?? (humps(valleyMix(d)) >= 2 ? d : null) };
          yield cur;
        }
        return cur;
      },
      progress: (s) => s.diff / VALLEY_MAX,
    },
  ],
  intro: `Najpierw wpisz odpowiedź. Potem uruchom przycisk: środki rozjadą się od 0 do ${fmtInt(VALLEY_MAX)} ms, a lampka zapali się przy pierwszym ustawieniu z dwoma garbami.`,
};
const z3: PredictTask = {
  kind: 'predykcja', id: '3.17-z3', title: 'Od kiedy dolina',
  prompt: `Dwie grupy sesji po równo, w każdej odchylenie ${fmtNum(Z3_SD)} ms. **Od jakiej różnicy środków histogram dostaje dolinę między garbami?** Wpisz liczbę w ms.`,
  input: { type: 'number', min: 0, max: 20, step: 0.1, unit: 'ms' },
  hints: ['Porównaj różnicę środków z odchyleniem jednej grupy.', 'Przy różnicy równej jednemu odchyleniu wciąż widać jeden garb.', `Próg to 2 odchylenia grupy: 2 × ${fmtNum(Z3_SD)} = ${fmtNum(2 * Z3_SD)} ms.`],
  explanation: `Przy równych udziałach dolina pojawia się, gdy środki dzieli ponad 2 odchylenia grupy, tu ponad ${fmtNum(2 * Z3_SD)} ms. Węższe grupy rozdzielają się przy mniejszej różnicy. Przy nierównych udziałach potrzeba więcej.`,
  reveal: (answer) => {
    const g = Number(answer);
    const verdict = z3Verdict(g);
    const comment =
      g <= 2
        ? 'Mała różnica nie daje doliny: dwa dzwony zlewają się w jeden szeroki garb.'
        : verdict === 'trafione'
          ? 'Dobrze: dwa odchylenia grupy.'
          : Math.abs(g - 2 * SD) <= 0.5
            ? `To próg dla odchylenia ${fmtNum(SD)} ms z kroku 4; tu grupy są węższe.`
            : 'Uruchom przycisk na scenie i patrz, kiedy zapali się lampka.';
    return { truthText: `ponad ${fmtNum(2 * Z3_SD)} ms`, verdict, comment };
  },
  demo: valleyDemo,
  samples: { correct: 2 * Z3_SD, wrong: 2 * SD + 1 },
};

// ───────────────────────────── 4. dopasuj mieszankę (Warsztat) ─────────────────────────────

const WS_DOMAIN: [number, number] = [6, 26];
interface FitState {
  data: Data;
  bins: number[][];
  yMax: number;
  mix: Mix;
  truth: { w: number; right: number; left: number };
}
const fitDemo: Demo<FitState> = {
  params: [
    { id: 'udzial', label: 'Udział prawego garbu (%)', kind: 'slider', default: 50, min: 5, max: 95, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'prawy', label: 'Środek prawego garbu (ms)', kind: 'slider', default: 22, min: 10, max: 26, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'lewy', label: 'Środek lewego garbu (ms)', kind: 'slider', default: 10, min: 6, max: 20, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
  ],
  init: (env) => {
    const m = generateMixture({ zone: WS_ZONE, n: WS_N, weakShare: WS_W, sdMs: WS_SD }, env.rng(STREAM_DATA));
    const data: Data = { values: Array.from(m.value), hw: Array.from(m.hardware) };
    const bins = binGroups(data.values, data.hw, WS_DOMAIN, BIN);
    const split = dataSplit(data);
    const w = Number(env.params.udzial) / 100;
    const mix: Mix = { comps: [{ w, m: Number(env.params.prawy) }, { w: 1 - w, m: Number(env.params.lewy) }], sd: WS_SD };
    let peak = 0;
    bins[0].forEach((_, j) => (peak = Math.max(peak, bins[0][j] + bins[2][j])));
    for (let x = WS_DOMAIN[0]; x <= WS_DOMAIN[1]; x += 0.1) peak = Math.max(peak, WS_N * BIN * mixPdf(mix, x));
    return { data, bins, yMax: niceMax(1.05 * peak), mix, truth: { w: split.groups[0].n / WS_N, right: split.groups[0].mean, left: split.groups[2].mean } };
  },
  view: (s) => ({
    camera: WIDE_CAM,
    actors: chartActors({ id: 'warsztat', box: WIDE_BOX, domain: WS_DOMAIN, yMax: s.yMax, xStep: 2, xTitle: 'średni czas klatki sesji w Warsztacie [ms]', yTitle: 'sesje w koszyku', bins: s.bins, curves: mixCurves(s.mix, WS_N * BIN) }),
    caption: `${fmtInt(WS_N)} sesji, bez kolumny sprzętu. Odchylenie w każdej grupie ${fmtNum(WS_SD)} ms.`,
  }),
  intro: 'Przesuwaj suwaki, aż gruba krzywa mieszanki położy się na klockach.',
};
const fitCheck = (s: FitState): { ok: boolean; status: string } => {
  const w = s.mix.comps[0].w;
  const r = s.mix.comps[0].m;
  const l = s.mix.comps[1].m;
  const parts: string[] = [];
  if (Math.abs(w - s.truth.w) > 0.04) parts.push(w < s.truth.w ? 'udział prawego garbu za mały' : 'udział prawego garbu za duży');
  if (Math.abs(r - s.truth.right) > 0.5) parts.push(r < s.truth.right ? 'prawy środek za bardzo w lewo' : 'prawy środek za bardzo w prawo');
  if (Math.abs(l - s.truth.left) > 0.5) parts.push(l < s.truth.left ? 'lewy środek za bardzo w lewo' : 'lewy środek za bardzo w prawo');
  return parts.length === 0 ? { ok: true, status: 'Krzywa pasuje do histogramu.' } : { ok: false, status: `Jeszcze nie: ${parts.join('; ')}.` };
};
const WS_RIGHT = zoneFrameMs(WS_ZONE, 0);
const WS_LEFT = zoneFrameMs(WS_ZONE, 2);
const z4: ManipulationTask = {
  kind: 'manipulacja', id: '3.17-z4', title: 'Dopasuj mieszankę do Warsztatu',
  prompt: `Histogram ${fmtInt(WS_N)} sesji w Warsztacie, bez kolumny sprzętu. Odchylenie w każdej grupie wynosi ${fmtNum(WS_SD)} ms. **Ustaw udział prawego garbu (słaby sprzęt) i oba środki tak, by krzywa mieszanki pasowała do klocków.**`,
  hints: ['Środki stawiaj nad szczytami garbów.', 'Udział prawego garbu to część wszystkich klocków, która leży w prawym garbie.', 'Policz klocki na prawo od doliny między garbami i podziel przez liczbę wszystkich sesji.'],
  explanation: `Prawda generatora: ${fmtPct(WS_W)} sesji słabych ze środkiem ${fmtNum(WS_RIGHT, 2)} ms i ${fmtPct(1 - WS_W)} mocnych ze środkiem ${fmtNum(WS_LEFT, 2)} ms. Tak samo, tylko automatycznie, dopasowuje mieszankę funkcja GaussianMixture w Pythonie.`,
  demo: fitDemo,
  check: (s) => fitCheck(s as FitState),
  samples: { correct: { udzial: Math.round(100 * WS_W), prawy: Math.round(WS_RIGHT * 10) / 10, lewy: WS_LEFT }, wrong: { udzial: 60, prawy: 15, lewy: 12 } },
};

// ───────────────────────────── 5. dobierz rozkład ─────────────────────────────

const z5: MethodTask = {
  kind: 'dobierz-metode', id: '3.17-z5', title: 'Jaki rozkład pasuje do opisu',
  prompt: 'Do każdego opisu dobierz rozkład, który najlepiej go oddaje.',
  options: [
    { id: 'mieszanka', label: 'mieszanka' },
    { id: 'normalny', label: 'normalny' },
    { id: 'lognormalny', label: 'logarytmiczno-normalny' },
    { id: 'poisson', label: 'Poissona' },
  ],
  scenarios: [
    { id: 'arena', text: 'Średni czas klatki sesji w Arenie, gdzie grają dwie klasy sprzętu.', correct: 'mieszanka', why: 'Dwie grupy o różnych środkach: każda ma swój dzwon, całość to ich ważona suma.' },
    { id: 'spokojna', text: 'Czas klatki jednego sprzętu w spokojnej strefie.', correct: 'normalny', why: 'Suma wielu drobnych, niezależnych wpływów daje dzwon (lekcja 3.9).' },
    { id: 'dlugosc', text: 'Długość sesji w minutach.', correct: 'lognormalny', why: 'Wielkość dodatnia z długim ogonem w prawo: jej logarytm jest dzwonem (lekcja 3.12).' },
    { id: 'piki', text: 'Czasy klatek, z których 2% to piki zbierania śmieci.', correct: 'mieszanka', why: 'Dwie grupy klatek: zwykłe i piki. Mała grupa pików daje gruby prawy ogon.' },
    { id: 'teleporty', text: 'Liczba teleportów na minutę w Holu; wariancja jest bliska średniej.', correct: 'poisson', why: 'Zliczenia zdarzeń w oknie czasu, wariancja ≈ średnia: znak rozkładu Poissona (lekcja 3.5).' },
    { id: 'bledy', text: 'Liczba błędów na użytkownika, gdy część użytkowników ma wadliwą wersję klienta.', correct: 'mieszanka', why: 'Dwie grupy użytkowników z różną częstością błędów. Taka mieszanka ma wariancję większą niż średnia.' },
  ],
  hints: ['Zapytaj, czy w danych mogą siedzieć różne grupy.', 'Zliczenia zdarzeń w oknie to inna rodzina niż czasy; czasy dodatnie z długim ogonem to jeszcze inna.', 'Mieszanka: Arena, piki, wadliwy klient. Normalny: spokojna strefa. Logarytmiczno-normalny: długość sesji. Poissona: teleporty.'],
  explanation: 'Mieszanka pasuje wszędzie tam, gdzie dane pochodzą z kilku grup o różnych środkach albo różnych częstościach.',
  samples: {
    correct: { arena: 'mieszanka', spokojna: 'normalny', dlugosc: 'lognormalny', piki: 'mieszanka', teleporty: 'poisson', bledy: 'mieszanka' },
    wrong: { arena: 'normalny', spokojna: 'normalny', dlugosc: 'lognormalny', piki: 'mieszanka', teleporty: 'poisson', bledy: 'poisson' },
  },
};

// ───────────────────────────── 6. znajdź błąd ─────────────────────────────

const z6: FindErrorTask = {
  kind: 'znajdz-blad', id: '3.17-z6', title: 'Percentyl całości z percentyli grup',
  prompt: 'Analityk składa wnioski o Arenie z liczb dla grup sprzętu. **Wskaż błędne fragmenty.**',
  context: `Arena: ${fmtPct(W_WEAK)} sesji słabych (środek ${fmtNum(M_WEAK)} ms, p95 = ${fmtFixed(Q_WEAK, 1)} ms), ${fmtPct(1 - W_WEAK)} mocnych (środek ${fmtNum(M_STRONG)} ms, p95 = ${fmtFixed(Q_STRONG, 1)} ms).`,
  segments: [
    { id: 'srednia', text: `Średnia całości to ${fmtNum(W_WEAK)} × ${fmtNum(M_WEAK)} + ${fmtNum(1 - W_WEAK)} × ${fmtNum(M_STRONG)} = ${fmtNum(MEAN, 1)} ms,`, isError: false, why: 'Poprawne: średnia całości to średnia ważona średnich grup.' },
    { id: 'p95', text: `p95 całości = ${fmtNum(W_WEAK)} × ${fmtFixed(Q_WEAK, 1)} + ${fmtNum(1 - W_WEAK)} × ${fmtFixed(Q_STRONG, 1)} = ${fmtFixed(Q_AVG, 1)} ms,`, isError: true, why: `Błąd: percentyle się nie uśredniają. Prawdziwy p95 całości to ${fmtFixed(Q_MIX, 1)} ms — miejsce, w którym suma ważonych dystrybuant grup przecina ${fmtNum(P95)}.` },
    { id: 'piec', text: `więc tylko ${fmtPct(1 - P95)} sesji przekracza ${fmtFixed(Q_AVG, 1)} ms,`, isError: true, why: `Błąd: powyżej ${fmtFixed(Q_AVG, 1)} ms leży ${fmtPct(ABOVE_AVG)} sesji, bo prawie cały słaby sprzęt jest powyżej tej wartości.` },
    { id: 'slaby', text: `a budżet ${fmtInt(BUDGET)} ms łamie przede wszystkim słaby sprzęt.`, isError: false, why: `Poprawne: wśród sesji powyżej ${fmtInt(BUDGET)} ms słabe stanowią prawie wszystkie.` },
  ],
  correctReasoning: `Średnia całości to średnia ważona środków grup: ${fmtNum(MEAN, 1)} ms. Percentyla tak złożyć nie wolno. Składamy dystrybuanty: szansa poniżej danego czasu = ${fmtNum(W_WEAK)} × szansa słabego poniżej + ${fmtNum(1 - W_WEAK)} × szansa mocnego poniżej, i szukamy czasu, przy którym ta suma wynosi ${fmtNum(P95)}: ${fmtFixed(Q_MIX, 1)} ms.`,
  hints: ['Sprawdź, które wielkości wolno uśredniać z wagami grup.', 'Średnia — tak. A percentyl? Pomyśl, ile słabych sesji leży powyżej wyniku ze średniej percentyli.', `Prawdziwy p95 całości to ${fmtFixed(Q_MIX, 1)} ms, a powyżej ${fmtFixed(Q_AVG, 1)} ms leży ${fmtPct(ABOVE_AVG)} sesji.`],
  explanation: 'Średnie się składają z wagami, percentyle nie. Percentyl całości czytamy z sumy ważonych dystrybuant.',
  samples: { correct: ['p95', 'piec'], wrong: ['srednia'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5, z6];
