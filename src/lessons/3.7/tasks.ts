/**
 * Lekcja 3.7 — cztery zadania ze specyfikacji:
 *   1 liczbowe: odchylenie liczby startów na Tarasie przy 300 startach (√(300 × 1/6 × 5/6) ≈ 6,45);
 *   2 manipulacja „dopasuj udział Holu do samplera po zmianie kodu” (zadanie stałe części 3);
 *   3 dobierz metodę: zero-jedynkowy / kategoryczny / dwumianowy / wielomianowy (zadanie stałe);
 *   4 predykcja na scenie: w ilu na 1000 zwyczajnych dni któraś strefa wyjdzie poza ±2 odchylenia (ok. 163).
 * Klucze liczone z tych samych stałych co lekcja (model.ts → src/stats/dist.ts).
 */
import { makeEnv } from '../../engine/env';
import { fmtCountCase, fmtFixed, fmtInt } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, Env, LabelItem, LineSeries, SceneSpec, Task } from '../../engine/types';
import { axisTicks } from '../../engine/scales';
import { DEFAULT_SEED, HOL, K, N_DAY, N_POINTS, POINTS_IN, PROBS, P_ANY_OUT, STREAM_TASK_DAYS, STREAM_TASK_FIT, ZONE_NAMES, Z1, Z1_ANSWER, Z1_P, Z2, Z4, drawDays, outsideZones, round, zoneShares, z2Fits } from './model';
import { ONE_PCT, SDK, calendarActor, dni, p3, p4, startow, term, zoneTag } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 17.3, viewWidth: 23 };
const LEFT = -11;
const TITLE_Y = 7.85;
const LEGEND_Y = 7.15;
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const label = (key: string, pos: [number, number, number], text: string, extra: Partial<LabelItem> = {}): LabelItem => ({ key, pos, text, style: 'normal', ...extra });

function scene(actors: ActorSpec[], labels: LabelItem[], title: string, legend: string, caption: string): SceneSpec {
  const all = [...labels, label('tytul', [LEFT, TITLE_Y, 0], title, { style: 'title', anchor: 'left', keepLit: true }), label('legenda', [LEFT, LEGEND_Y, 0], legend, { style: 'muted', anchor: 'left' })];
  return { camera: CAM, actors: [...actors, { kind: 'labels', id: 'podpisy', items: all }], caption };
}

// ───────────────────────────── zadanie 1 ─────────────────────────────

const Z1_MEAN = Z1.n * Z1_P;
const Z1_P4 = round(Z1_P, 4);
const Z1_Q4 = round(1 - Z1_P, 4);
const Z1_VAR = round(Z1.n * Z1_P4 * Z1_Q4, 2);
const Z1_POISSON = Math.sqrt(Z1_MEAN);
const Z1_HOL = Math.sqrt(Z1.n * PROBS[HOL] * (1 - PROBS[HOL]));
const TARAS_PTS = `${fmtInt(POINTS_IN[Z1.zone])} / ${fmtInt(N_POINTS)}`;
const HOL_PTS = `${fmtInt(POINTS_IN[HOL])} z ${fmtInt(N_POINTS)}`;
const Z1_TEXT = fmtFixed(round(Z1_ANSWER, 3), 3);

// ───────────────────────────── zadanie 2: dopasuj udział Holu ─────────────────────────────

export const Z2_ID = '3.7-z2';
export interface FitState {
  share: number;
  counts: number[];
}
/** Przykład w podpowiedzi 3: tyle startów w Holu dałby udział z danych zadania. */
const Z2_EX = Math.round(Z2.n * Z2.share);
const BARS = { x0: -7.4, pitch: 3.9, w: 2.4, y0: -6.3, h: 11.4, max: 500 };
const onGrid = (v: number): number => round(Math.min(0.8, Math.max(0, v)), 2);
export const z2Counts = (env: Env): number[] => Array.from(drawDays(env.rng(STREAM_TASK_FIT), 1, Z2.n, zoneShares(Z2.share)));

/** Status zadania 2 przy danym udziale (eksport do testów). */
export function z2Check(s: FitState): { ok: boolean; status: string } {
  const hol = s.counts[HOL];
  const head = `Model: udział Holu ${fmtFixed(s.share, 2)}, czyli obrys Holu na ${fmtInt(Math.round(Z2.n * s.share))} startach`;
  if (z2Fits(s.share, hol)) return { ok: true, status: `${head}. Pasuje: udział w modelu różni się od odsetka Holu w danych najwyżej o ${fmtFixed(Z2.tol, 2)}.` };
  return Math.round(s.share * 100) * Z2.n > 100 * hol
    ? { ok: false, status: `${head}: obrys Holu stoi nad słupkiem, a obrysy innych stref — pod ich słupkami. Zmniejsz udział.` }
    : { ok: false, status: `${head}: obrys Holu stoi pod słupkiem, a obrysy innych stref — nad ich słupkami. Zwiększ udział.` };
}

const fitDemo: Demo<FitState> = {
  params: [{ id: 'udzial', label: 'Udział Holu w modelu (reszta po równo)', kind: 'slider', default: Z2.start, min: 0, max: 0.8, step: 0.01, format: (v) => fmtFixed(v, 2) }],
  intro: `Sampler punktu startu po zmianie kodu: ${startow(Z2.n)} rozdzielonych między pięć stref. Obrysy pokazują, ile startów dałby model z udziałem Holu z suwaka; pozostałe cztery strefy dzielą resztę po równo.`,
  init: (env) => ({ share: onGrid(num(env.params.udzial, Z2.start)), counts: z2Counts(env) }),
  view(s) {
    const probs = zoneShares(s.share);
    const unit = BARS.h / BARS.max;
    const bars: BlockItem[] = [];
    const series: LineSeries[] = [];
    const labels: LabelItem[] = [];
    s.counts.forEach((c, z) => {
      const x = BARS.x0 + z * BARS.pitch;
      bars.push({ key: z, pos: [x, BARS.y0 + (c * unit) / 2, 0], size: [BARS.w, Math.max(0.02, c * unit), 0.2], color: 'blue', tags: ['dane', zoneTag(z)], info: `${ZONE_NAMES[z]}: ${startow(c)}` });
      const e = Math.min(BARS.max, Z2.n * probs[z]);
      const y = BARS.y0 + e * unit;
      series.push({ key: `m${z}`, points: [[x - BARS.w / 2 - 0.15, BARS.y0, 0.5], [x - BARS.w / 2 - 0.15, y, 0.5], [x + BARS.w / 2 + 0.15, y, 0.5], [x + BARS.w / 2 + 0.15, BARS.y0, 0.5]], color: 'ink', width: 2, tags: ['wzor', zoneTag(z)] });
      labels.push(label(`ile-${z}`, [x, BARS.y0 + Math.max(c, e) * unit + 0.45, 0], fmtInt(c), { style: 'value', tags: [zoneTag(z)] }));
      labels.push(label(`n-${z}`, [x, BARS.y0 - 0.5, 0], ZONE_NAMES[z], { style: 'muted' }));
    });
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
      { kind: 'lines', id: 'obrysy', series },
      { kind: 'axis', id: 'os-y', from: [BARS.x0 - BARS.w / 2 - 0.6, BARS.y0, 0], to: [BARS.x0 - BARS.w / 2 - 0.6, BARS.y0 + BARS.h, 0], ticks: axisTicks([0, BARS.max], 5, fmtInt), tickDir: [-1, 0, 0] },
    ];
    return scene(actors, labels, `Sampler po zmianie kodu: ${startow(Z2.n)}`, 'słupki: dane (liczba nad słupkiem) · obrys: model z suwaka', 'Słupki: starty w strefach z nowego samplera. Obrysy: ile startów dałby model z udziałem Holu z suwaka.');
  },
  formulas(s) {
    const probs = zoneShares(s.share);
    return [
      { result: term('starty w Holu według modelu', Z2.n * s.share, fmtInt(Math.round(Z2.n * s.share)), zoneTag(HOL)), expr: [term('wszystkie starty', Z2.n, fmtInt(Z2.n)), '×', term('udział Holu', s.share, fmtFixed(s.share, 2))] },
      { result: term('udział każdej innej strefy', probs[1], p4(probs[1])), expr: ['(', '1', '−', term('udział Holu', s.share, fmtFixed(s.share, 2)), ')', '/', term('liczba innych stref', K - 1, fmtInt(K - 1))] },
    ];
  },
};

const Z2_DEFAULT = onGrid(z2Counts(makeEnv(DEFAULT_SEED, {}))[HOL] / Z2.n);

// ───────────────────────────── zadanie 4: 1000 zwyczajnych dni ─────────────────────────────

export const Z4_ID = '3.7-z4';
export interface DaysState {
  flags: Uint8Array;
  zone: number[];
}
export function z4State(env: Env): DaysState {
  const pool = drawDays(env.rng(STREAM_TASK_DAYS), Z4.days, N_DAY, PROBS);
  const flags = new Uint8Array(Z4.days);
  const zone = new Array(K).fill(0);
  for (let d = 0; d < Z4.days; d++) {
    const out = outsideZones(pool, d, N_DAY, PROBS);
    flags[d] = out.length > 0 ? 1 : 0;
    for (const z of out) zone[z]++;
  }
  return { flags, zone };
}
const anyOf = (s: DaysState): number => s.flags.reduce((a, b) => a + b, 0);
const Z4_TRUTH = Z4.days * round(P_ANY_OUT, 4);
const P_ANY_IN = round(1 - P_ANY_OUT, 4);

const daysDemo: Demo<DaysState> = {
  params: [],
  init: z4State,
  view(s) {
    const x = anyOf(s);
    const cal = calendarActor({ x0: -10.5, x1: 10.5, y0: -6.6, y1: 5.8 }, s.flags, Z4.days, 40, 'kalendarz');
    return scene([cal], [], `${dni(Z4.days)} zwyczajnych: z alarmem ${fmtInt(x)}`, `komórka: jeden dzień · pomarańczowa: któraś strefa poza ±${SDK} odchylenia`, `Każdy dzień: ${startow(N_DAY)}, losowanie działa dobrze. Pomarańczowe komórki: dni, w których któraś z pięciu stref odbiega od średniej o więcej niż ${SDK} odchylenia.`);
  },
  formulas(s) {
    const x = anyOf(s);
    return [
      { result: term('dni z alarmem — ze wzoru', Z4_TRUTH, fmtFixed(Z4_TRUTH, 1), 'alarm'), expr: [term('liczba dni', Z4.days, fmtInt(Z4.days)), '×', '(', '1', '−', term('szansa, że wszystkie strefy są w paśmie', P_ANY_IN, p4(P_ANY_IN)), ')'] },
      { result: term('odsetek dni z alarmem w tej symulacji', x / Z4.days, p3(x / Z4.days), 'alarm'), expr: [term('dni z alarmem', x, fmtInt(x), 'alarm'), '/', term('liczba dni', Z4.days, fmtInt(Z4.days))] },
    ];
  },
};

export function z4Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g >= Z4.lo && g <= Z4.hi) return 'trafione';
  if (g >= Z4.lo / 2 && g <= (Z4.hi * 3) / 2) return 'blisko';
  return 'daleko';
}
const ONE_ZONE = 50;
const FIVE_ZONES = 250;

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '3.7-z1',
    title: 'Rozrzut startów na Tarasie',
    prompt: `Awatar startuje w losowym z sześciu punktów; jeden z nich leży na Tarasie. W dniu jest ${startow(Z1.n)}.\n\n**Jakie jest odchylenie standardowe liczby startów na Tarasie?** Podaj z dwoma miejscami po przecinku.`,
    answer: Z1_ANSWER,
    tolerance: 0.05,
    answerText: `${Z1_TEXT} (ok. ${fmtFixed(round(Z1_ANSWER, 2), 2)})`,
    mistakes: [
      { value: Z1_MEAN, tolerance: 0.5, message: 'To średnia liczba startów na Tarasie, a pytanie jest o rozrzut wokół niej.' },
      { value: Z1_VAR, tolerance: 0.1, message: 'To wariancja. Odchylenie standardowe to jej pierwiastek.' },
      { value: Z1_POISSON, tolerance: 0.03, message: 'To pierwiastek ze średniej — wzór Poissona. Tu liczba startów jest stała, więc trzeba jeszcze pomnożyć przez (1 − szansa).' },
      { value: Z1_HOL, tolerance: 0.03, message: `Tak wychodzi przy szansie ${HOL_PTS}. Taras ma jeden punkt startu, a nie tyle co Hol.` },
    ],
    solution: [
      `szansa Tarasu = punkty na Tarasie / wszystkie punkty = ${TARAS_PTS} = ${p4(Z1_P)}`,
      `wariancja = n × szansa × (1 − szansa) = ${fmtInt(Z1.n)} × ${p4(Z1_P)} × ${p4(1 - Z1_P)} = ${fmtFixed(Z1_VAR, 2)}`,
      `odchylenie = pierwiastek z ${fmtFixed(Z1_VAR, 2)} ≈ ${Z1_TEXT}`,
    ],
    hints: [
      'Patrz tylko na Taras: każdy start albo trafia na Taras, albo nie. Jaki to rozkład i jaka jest szansa „tak”?',
      `Liczba startów w jednej strefie ma rozkład dwumianowy (lekcja 3.2): odchylenie = pierwiastek z (n × szansa × (1 − szansa)). Taras ma ${fmtInt(POINTS_IN[Z1.zone])} punkt z ${fmtInt(N_POINTS)}.`,
      `szansa = ${TARAS_PTS} = ${p4(Z1_P)}. wariancja = ${fmtInt(Z1.n)} × ${p4(Z1_P)} × ${p4(1 - Z1_P)} = ${fmtFixed(Z1_VAR, 2)}. odchylenie = pierwiastek z ${fmtFixed(Z1_VAR, 2)} ≈ ${Z1_TEXT}.`,
    ],
    explanation: `Jedna strefa to „sukces kontra reszta”, więc działa wzór dwumianowy: pierwiastek z (${fmtInt(Z1.n)} × ${p4(Z1_P)} × ${p4(1 - Z1_P)}) = pierwiastek z ${fmtFixed(Z1_VAR, 2)} ≈ ${Z1_TEXT}. Średnio ${fmtInt(Z1_MEAN)} startów, zwykle od ok. ${fmtInt(Math.round(Z1_MEAN - 2 * Z1_ANSWER))} do ${fmtInt(Math.round(Z1_MEAN + 2 * Z1_ANSWER))}.`,
    samples: { correct: fmtFixed(round(Z1_ANSWER, 2), 2), wrong: fmtFixed(round(Z1_POISSON, 2), 2) },
  },
  {
    kind: 'manipulacja',
    id: Z2_ID,
    title: 'Dopasuj udział Holu do nowego samplera',
    prompt: `Po zmianie kodu sampler punktu startu dał ${startow(Z2.n)}; słupki pokazują, ile trafiło do każdej strefy. Nie wiemy, z jaką szansą losuje teraz Hol.\n\n**Ustaw udział Holu (reszta stref po równo) tak, żeby obrysy pasowały do słupków:** udział w modelu ma się różnić od odsetka Holu w danych najwyżej o ${fmtFixed(Z2.tol, 2)}.`,
    demo: fitDemo,
    hints: [
      `Odsetek Holu w danych to wysokość słupka Holu podzielona przez ${fmtInt(Z2.n)}.`,
      `Przy poprawnym samplerze udział Holu wynosiłby ${HOL_PTS}, czyli ${p4(PROBS[HOL])}. Czy słupek Holu jest wyższy, czy niższy niż ${fmtInt(Z2.n)} × ${p4(PROBS[HOL])} = ${fmtInt(Math.round(Z2.n * PROBS[HOL]))}?`,
      `udział = starty w Holu / ${fmtInt(Z2.n)}. Na przykład przy ${fmtCountCase(Z2_EX, 'starcie', 'startach')}: ${fmtInt(Z2_EX)} / ${fmtInt(Z2.n)} = ${fmtFixed(Z2_EX / Z2.n, 2)}. Policz to dla liczby nad słupkiem Holu, zaokrąglij do dwóch miejsc i ustaw suwak.`,
    ],
    explanation: `Rozkład wielomianowy z pięcioma strefami ma tu jeden parametr do ustalenia — udział Holu; pozostałe strefy dzielą resztę po równo. Dopasowanie to więc jedno działanie: udział = starty w Holu / ${fmtInt(Z2.n)}. Wychodzi wyraźnie więcej niż ${p4(PROBS[HOL])}, a przy ${fmtCountCase(Z2.n, 'starcie', 'startach')} odchylenie odsetka Holu to tylko ok. ${fmtFixed(Math.sqrt((PROBS[HOL] * (1 - PROBS[HOL])) / Z2.n), 3)} — taka różnica nie jest przypadkiem. Sampler po zmianie kodu faworyzuje Hol.`,
    check: (state) => z2Check(state as FitState),
    samples: { correct: { udzial: Z2_DEFAULT }, wrong: { udzial: Z2.start } },
  },
  {
    kind: 'dobierz-metode',
    id: '3.7-z3',
    title: 'Który rozkład',
    prompt: '**Do każdej wielkości z telemetrii dobierz rozkład.**',
    options: [
      { id: 'zj', label: 'zero-jedynkowy' },
      { id: 'kat', label: 'kategoryczny' },
      { id: 'dwu', label: 'dwumianowy' },
      { id: 'wiel', label: 'wielomianowy' },
    ],
    scenarios: [
      { id: 'strefa', text: 'Strefa startu jednego awatara.', correct: 'kat', why: 'Jedno losowanie, pięć możliwych stref o ustalonych szansach — rozkład kategoryczny.' },
      { id: 'piec', text: `Liczby startów w pięciu strefach ze ${startow(N_DAY)}.`, correct: 'wiel', why: `Wiele losowań, a wynik to pięć liczb naraz, które sumują się do ${fmtInt(N_DAY)} — rozkład wielomianowy.` },
      { id: 'hol', text: `Liczba startów w Holu ze ${startow(N_DAY)}.`, correct: 'dwu', why: 'Jedna strefa kontra cała reszta: liczba sukcesów w ustalonej liczbie losowań — rozkład dwumianowy (lekcja 3.2).' },
      { id: 'czy', text: 'Czy dany awatar zaczął w Holu.', correct: 'zj', why: 'Jedno losowanie, odpowiedź tak albo nie — rozkład zero-jedynkowy (lekcja 3.1).' },
    ],
    hints: [
      'Przy każdym opisie zapytaj: ile losowań (jedno czy wiele) i ile możliwych wyników ma każde (dwa czy kilka)?',
      'Jedno losowanie: dwa wyniki — zero-jedynkowy, kilka wyników — kategoryczny. Wiele losowań: liczymy jedną kategorię — dwumianowy, wszystkie kategorie naraz — wielomianowy.',
      `Strefa jednego awatara: jedno losowanie, pięć wyników → kategoryczny. Pięć liczb ze ${startow(N_DAY)} → wielomianowy. Liczba w Holu ze ${startow(N_DAY)} → dwumianowy. Czy start w Holu → zero-jedynkowy.`,
    ],
    explanation: 'Cztery rozkłady tworzą tabelkę dwa na dwa: jedno losowanie albo wiele, dwie kategorie albo kilka. Zero-jedynkowy (jedno, dwie), kategoryczny (jedno, kilka), dwumianowy (wiele, dwie), wielomianowy (wiele, kilka). Dwumianowy wraca też wtedy, gdy z wielomianowego bierzesz jedną kategorię kontra resztę.',
    samples: {
      correct: { strefa: 'kat', piec: 'wiel', hol: 'dwu', czy: 'zj' },
      wrong: { strefa: 'zj', piec: 'dwu', hol: 'dwu', czy: 'zj' },
    },
  },
  {
    kind: 'predykcja',
    id: Z4_ID,
    title: 'Ile dni z alarmem',
    prompt: `Losowanie punktu startu działa dobrze. Każdego dnia jest ${startow(N_DAY)}, a alarm dzwoni, gdy którakolwiek z pięciu stref odbiega od swojej średniej o więcej niż ${SDK} odchylenia standardowe.\n\n**W ilu na ${fmtInt(Z4.days)} zwyczajnych dni alarm zadzwoni?** Potem symulacja puści ${dni(Z4.days)}.`,
    input: { type: 'number', min: 0, max: Z4.days, step: 1, format: (v) => dni(v) },
    demo: daysDemo,
    hints: [
      `Zacznij od jednej strefy: jak często pojedyncza strefa przekracza ${SDK} odchylenia? Potem pomyśl o pięciu naraz.`,
      `Jedna strefa: ok. ${ONE_PCT} dni. Pięć stref daje więcej okazji do alarmu, ale nie są od siebie niezależne — są związane sumą.`,
      `Rachunek dokładny: szansa, że wszystkie pięć stref mieści się w paśmie, to ${p4(P_ANY_IN)}. Alarm: 1 − ${p4(P_ANY_IN)} = ${p4(1 - P_ANY_IN)}. Na ${dni(Z4.days)}: ${fmtInt(Z4.days)} × ${p4(1 - P_ANY_IN)} = ${fmtFixed(Z4_TRUTH, 1)}, czyli ok. ${fmtInt(Math.round(Z4_TRUTH))}.`,
    ],
    explanation: `Ze wzoru ${fmtInt(Z4.days)} × ${p4(1 - P_ANY_IN)} = ${fmtFixed(Z4_TRUTH, 1)}: alarm średnio w 1 zwyczajnym dniu na ${fmtInt(Math.round(1 / P_ANY_OUT))}. Próg dobry dla jednej strefy daje dużo fałszywych alarmów, gdy sprawdzamy pięć stref naraz.`,
    reveal(answer, state) {
      const s = state as DaysState;
      const g = Math.round(Number(answer));
      const x = anyOf(s);
      const truthText = `ze wzoru ok. ${fmtInt(Math.round(Z4_TRUTH))}; w tej symulacji ${fmtInt(x)}`;
      const data = ` W tej symulacji alarm zadzwonił w ${fmtInt(x)} z ${fmtInt(Z4.days)} dni.`;
      // nazwane pomyłki („5%” jednej strefy, „5 × 5%”) zawsze „daleko”, przed progami
      const verdict = Math.abs(g - ONE_ZONE) <= 10 || Math.abs(g - FIVE_ZONES) <= 15 ? 'daleko' : z4Verdict(g);
      let comment: string;
      if (Math.abs(g - ONE_ZONE) <= 10) comment = `To odsetek „5%” dla jednej strefy. Ale stref jest pięć, a alarm dzwoni, gdy wystarczy jedna — fałszywych alarmów robi się ok. ${fmtInt(Math.round(Z4_TRUTH))} na ${fmtInt(Z4.days)}.`;
      else if (Math.abs(g - FIVE_ZONES) <= 15) comment = `To „5 × 5%”. Przy jednej strefie jest raczej ok. ${ONE_PCT}, a do tego dni z dwiema wystającymi strefami liczyłoby się podwójnie — a takie dni się zdarzają, bo strefy są związane sumą. Wychodzi ok. ${fmtInt(Math.round(Z4_TRUTH))}.`;
      else if (verdict === 'trafione') comment = `Trafione: ze wzoru ${fmtInt(Z4.days)} × ${p4(1 - P_ANY_IN)} = ${fmtFixed(Z4_TRUTH, 1)}.`;
      else if (g < Z4_TRUTH) comment = `Za mało. Na jedną strefę to ok. ${ONE_PCT} dni, a stref jest pięć: ze wzoru ${fmtFixed(Z4_TRUTH, 1)} dnia na ${fmtInt(Z4.days)}.`;
      else comment = `Za dużo. Pięć stref nie daje pięć razy więcej alarmów, bo często wystają dwie naraz: ze wzoru ${fmtFixed(Z4_TRUTH, 1)} dnia na ${fmtInt(Z4.days)}.`;
      return { truthText, verdict, comment: comment + data };
    },
    samples: { correct: Math.round(Z4_TRUTH), wrong: ONE_ZONE },
  },
];

/** Do testów. */
export const _forTests = { Z2_DEFAULT, Z4_TRUTH };
