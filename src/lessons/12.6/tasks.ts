import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { BlockItem, CameraSpec, Demo, Env, LabelItem, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import { mean, median } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { kaplanMeier, medianSurvival } from '../../stats/survival';
import { ARENA, DEFAULT_SEED_X, DEFAULT_WORLD, SESSION_MEDIAN_MIN, SHORT_MEDIAN_MIN, STREAM_WEEK, dwellOf, simulateWeek, type Dwell } from './model';
import { methodsScene, sek } from './scene';

// ───────────────────────────── zadanie 1: Kaplan–Meier na 10 wizytach ─────────────────────────────

export const Z1_TIMES = [20, 35, 40, 50, 60, 75, 90, 110, 130, 150] as const;
export const Z1_EVENTS = [1, 1, 0, 1, 1, 0, 1, 0, 1, 0] as const;
const Z1_TEXT = Z1_TIMES.map((t, i) => `${fmtInt(t)}${Z1_EVENTS[i] ? '' : '+'}`).join(', ');
const Z1_KM = kaplanMeier([...Z1_TIMES], [...Z1_EVENTS]).rows;
export const Z1_MEDIAN = medianSurvival([...Z1_TIMES], [...Z1_EVENTS]).time;
const Z1_DONE = Z1_TIMES.filter((_, i) => Z1_EVENTS[i] === 1);
/** Ostatnia chwila z odsetkiem jeszcze nad 0,5 (typowa pomyłka). */
const Z1_LAST_ABOVE = Z1_KM.filter((r) => r.survival > 0.5).at(-1)!.time;
const f3 = (x: number): string => fmtFixed(x, 3);
const chain = Z1_KM.filter((r) => r.time <= Z1_MEDIAN).map((r) => `${fmtInt(r.time)} s: narażonych ${fmtInt(r.atRisk)}, wyszło ${fmtInt(r.events)}, odsetek ${f3(r.survival)}`);

const CAM_Z1: CameraSpec = { mode: 'ortho', position: [1, 0, 30], target: [1, 0, 0], viewHeight: 9, viewWidth: 19 };
function z1Scene(): SceneSpec {
  const X0 = -6, X1 = 9, T = 160, x = (t: number): number => X0 + (t / T) * (X1 - X0), y = (i: number): number => 3.6 - i * 0.8;
  const ends: BlockItem[] = [], labels: LabelItem[] = [];
  Z1_TIMES.forEach((t, i) => {
    ends.push(Z1_EVENTS[i] ? { key: i, pos: [x(t), y(i), 0.05], size: [0.28, 0.28, 0.28], color: 'orange', tags: ['wyjscie'] } : { key: i, pos: [x(t), y(i), 0.05], size: [0.1, 0.5, 0.05], color: 'blue', tags: ['urwana'] });
    labels.push({ key: `t${i}`, pos: [x(t) + 0.3, y(i), 0], text: `${fmtInt(t)}${Z1_EVENTS[i] ? '' : '+'} s`, style: 'value', anchor: 'left' });
  });
  return { camera: CAM_Z1, caption: 'Kulka: gracz wyszedł z Areny. Kreska: wizytę urwał koniec sesji.',
    actors: [
      { kind: 'axis', id: 'os', from: [X0, -4.2, 0], to: [X1, -4.2, 0], ticks: axisTicks([0, T], 4, fmtInt), tickDir: [0, -1, 0], title: 'czas od wejścia [s]' },
      { kind: 'lines', id: 'wizyty', series: Z1_TIMES.map((t, i) => ({ key: i, points: [[X0, y(i), 0], [x(t), y(i), 0]], color: 'blueSoft', width: 3 })) },
      { kind: 'blocks', id: 'konce', shape: 'sphere', items: ends.filter((e) => e.color === 'orange') },
      { kind: 'blocks', id: 'urwane', shape: 'box', items: ends.filter((e) => e.color === 'blue') },
      { kind: 'labels', id: 'podpisy', items: labels },
    ] };
}

const z1: NumericTask = {
  kind: 'liczbowe', id: '12.6-z1', title: 'Mediana czasu w strefie z cenzurowaniem', unit: 's',
  prompt: `Dziesięć wizyt w Arenie [s], „+” = urwana końcem sesji: ${Z1_TEXT}. **Policz medianę czasu wizyty krzywą Kaplana–Meiera.**`,
  answer: Z1_MEDIAN, tolerance: 0.5, answerText: `${fmtInt(Z1_MEDIAN)} s`,
  mistakes: [
    { value: median([...Z1_TIMES]), message: 'To zwykła mediana dziesięciu liczb: urwane wizyty policzone jak zakończone. Urwanie nie jest wyjściem.' },
    { value: median(Z1_DONE), message: 'To mediana samych zakończonych wizyt: urwane wyrzucone, a to głównie długie wizyty.' },
    { value: Z1_LAST_ABOVE, message: 'W tej chwili odsetek wizyt jeszcze trwających jest wciąż powyżej 0,5. Mediana to pierwsza chwila, w której spada do 0,5 lub niżej.' },
  ],
  hints: [
    'Idź po kolei przez chwile wyjść (bez „+”). W każdej licz narażonych: wizyty, które trwały co najmniej tyle — także urwane później.',
    `Pierwsze trzy czynniki: ${Z1_KM.slice(0, 3).map((r) => `${fmtInt(r.atRisk - r.events)}/${fmtInt(r.atRisk)}`).join(', ')}. Urwana wizyta odpada z narażonych dopiero po swojej chwili.`,
    `Pełny łańcuch: ${chain.join('; ')}. Pierwsza chwila z odsetkiem 0,5 lub niżej to ${fmtInt(Z1_MEDIAN)} s.`,
  ],
  solution: [
    'szansa przetrwania chwili = 1 − wyszli / narażeni; odsetek wizyt jeszcze trwających = iloczyn tych szans',
    ...Z1_KM.filter((r) => r.time <= Z1_MEDIAN).map((r, k, a) => (k === 0
      ? `${fmtInt(r.time)} s: 1 × (1 − ${fmtInt(r.events)} / ${fmtInt(r.atRisk)}) → ${f3(r.survival)}`
      : `${fmtInt(r.time)} s: ${f3(a[k - 1].survival)} × ${fmtInt(r.atRisk - r.events)} / ${fmtInt(r.atRisk)} → ${f3(r.survival)}`)),
    `Urwane wizyty (${Z1_TIMES.filter((_, i) => !Z1_EVENTS[i]).map((t) => `${fmtInt(t)}+`).join(', ')}) nie obniżają krzywej, tylko zmniejszają liczbę narażonych w następnych chwilach.`,
    `mediana = pierwsza chwila z odsetkiem ≤ 0,5 = ${fmtInt(Z1_MEDIAN)} s`,
  ],
  explanation: `Odsetek spada do 0,5 lub niżej dopiero w ${fmtInt(Z1_MEDIAN)} s. Zwykła mediana dałaby ${fmtNum(median([...Z1_TIMES]), 1)} s, bo urwane wizyty skracałyby się do chwili urwania.`,
  demo: { params: [], init: () => ({}), view: () => z1Scene() },
  samples: { correct: fmtInt(Z1_MEDIAN), wrong: fmtNum(median([...Z1_TIMES]), 1) },
};

// ───────────────────────────── zadanie 2: odsetek przejść ─────────────────────────────

export const Z2_TUNNEL = 209, Z2_WORKSHOP = 137, Z2_TOTAL = Z2_TUNNEL + Z2_WORKSHOP;
const z2: NumericTask = {
  kind: 'liczbowe', id: '12.6-z2', title: 'Szansa przejścia z danych', unit: '%',
  prompt: `Z ${fmtInt(Z2_TOTAL)} wyjść z Areny ${fmtInt(Z2_TUNNEL)} prowadziło do Tunelu, ${fmtInt(Z2_WORKSHOP)} do Warsztatu. **Jaka jest szansa przejścia Arena → Warsztat?** Podaj w procentach z jednym miejscem po przecinku.`,
  answer: (100 * Z2_WORKSHOP) / Z2_TOTAL, tolerance: 0.2, answerText: fmtPct(Z2_WORKSHOP / Z2_TOTAL, 1),
  mistakes: [
    { value: (100 * Z2_WORKSHOP) / Z2_TUNNEL, tolerance: 0.2, message: 'Podzieliłeś przez liczbę przejść w drugą stronę (do Tunelu). Mianownik to wszystkie wyjścia z Areny.' },
    { value: (100 * Z2_TUNNEL) / Z2_TOTAL, tolerance: 0.2, message: 'To szansa przejścia Arena → Tunel, nie do Warsztatu.' },
    { value: Z2_WORKSHOP / Z2_TOTAL, tolerance: 0.2, message: 'To ułamek, a pytanie prosi o procenty: pomnóż przez 100.' },
  ],
  hints: [
    'Mianownik to wszystkie wyjścia z Areny, niezależnie od tego, dokąd prowadziły.',
    `${fmtInt(Z2_WORKSHOP)} + ${fmtInt(Z2_TUNNEL)} = ${fmtInt(Z2_TOTAL)} — to wszystkie wyjścia.`,
    `${fmtInt(Z2_WORKSHOP)} / ${fmtInt(Z2_TOTAL)} = ${fmtPct(Z2_WORKSHOP / Z2_TOTAL, 1)}`,
  ],
  solution: [`odsetek przejść Arena → Warsztat = przejścia Arena → Warsztat / wszystkie wyjścia z Areny = ${fmtInt(Z2_WORKSHOP)} / ${fmtInt(Z2_TOTAL)} = ${fmtPct(Z2_WORKSHOP / Z2_TOTAL, 1)}`],
  explanation: 'Wiersz tabeli przejść sumuje się do 100%: każde wyjście z Areny prowadzi albo do Tunelu, albo do Warsztatu.',
  samples: { correct: fmtNum((100 * Z2_WORKSHOP) / Z2_TOTAL, 1), wrong: fmtNum((100 * Z2_WORKSHOP) / Z2_TUNNEL, 1) },
};

// ───────────────────────────── zadanie 3: co podać projektantowi ─────────────────────────────

const z3: Task = {
  kind: 'wybor', id: '12.6-z3', title: 'Liczba dla projektanta',
  prompt: 'Którą liczbę podać projektantowi jako „typowy czas wizyty w Arenie”?',
  options: [
    { id: 'km', text: 'medianę Kaplana–Meiera z przedziałem z bootstrapu po sesjach', correct: true, why: 'Urwane wizyty pracują jako „co najmniej tyle”, a przedział uwzględnia, że jedna sesja ma kilka wizyt.' },
    { id: 'wszystkie', text: 'medianę wszystkich wizyt z tygodnia', correct: false, why: 'Kusi, bo to „wszystkie dane”. Ale urwane wizyty liczą się jak zakończone, więc wynik jest zaniżony.' },
    { id: 'zakonczone', text: 'średnią z wizyt zakończonych wyjściem', correct: false, why: 'Kusi, bo „bez niepewnych”. Ale wyrzuca głównie długie wizyty, a do tego średnia przy długim ogonie ma inne znaczenie niż typowa wizyta.' },
    { id: 'dzien', text: 'medianę z ostatniego dnia', correct: false, why: 'Kusi, bo dane są świeże. Ale wizyt jest mało, a przy eksporcie w trakcie dnia jeszcze więcej z nich jest urwanych.' },
  ],
  hints: [
    'Które metody gubią informację z urwanych wizyt?',
    'Odpada każda metoda, która urwaną wizytę traktuje jak zakończoną albo ją wyrzuca.',
    'Zostaje mediana z cenzurowaniem; przedział liczymy, losując całe sesje, bo wizyty jednej sesji nie są niezależne.',
  ],
  explanation: 'Mediana Kaplana–Meiera korzysta z urwanych wizyt, a bootstrap po sesjach daje uczciwy przedział (jednostką jest sesja, lekcja 12.1).',
  samples: { correct: ['km'], wrong: ['wszystkie'] },
};

// ───────────────────────────── zadanie 4: krótsze sesje ─────────────────────────────

export const Z4_WEEKS = 25, STREAM_Z4 = 7;
export interface Z4State { first: Dwell; long: { naive: number; km: number }; short: { naive: number; km: number } }
function z4Init(env: Env): Z4State {
  const rng = env.rng(STREAM_Z4), acc = { long: { naive: [] as number[], km: [] as number[] }, short: { naive: [] as number[], km: [] as number[] } };
  let first: Dwell | null = null;
  for (let w = 0; w < Z4_WEEKS; w++) {
    const seed = w === 0 ? null : rng.fork();
    const base = (): Rng => (seed ? seed.clone() : env.rng(STREAM_WEEK));
    const dl = dwellOf(simulateWeek(base(), DEFAULT_WORLD).visits, ARENA), ds = dwellOf(simulateWeek(base(), { ...DEFAULT_WORLD, medianMin: SHORT_MEDIAN_MIN }).visits, ARENA);
    if (w === 0) first = dl;
    acc.long.naive.push(dl.naive); acc.long.km.push(dl.km); acc.short.naive.push(ds.naive); acc.short.km.push(ds.km);
  }
  const avg = (xs: number[]): number => mean(xs.filter(Number.isFinite));
  return { first: first!, long: { naive: avg(acc.long.naive), km: avg(acc.long.km) }, short: { naive: avg(acc.short.naive), km: avg(acc.short.km) } };
}
/** Odpowiedź z symulacji: naiwna spada o ≥ 3 s, KM zmienia się < 3 s (średnio z tygodni). */
export function z4Truth(s: Z4State): string {
  const naiveDown = s.short.naive < s.long.naive - 3, kmStays = Math.abs(s.short.km - s.long.km) < 3;
  if (naiveDown && kmStays) return 'naiwna';
  if (naiveDown && s.short.km < s.long.km) return 'obie';
  return 'zadna';
}
const z4Demo: Demo<Z4State> = {
  params: [], init: z4Init,
  view: (s) => withCaption(s),
};
function withCaption(s: Z4State): SceneSpec {
  const sc = methodsScene(s.first, s.first.km, `Jeden tydzień z sesjami o medianie ${fmtInt(SESSION_MEDIAN_MIN)} min. Co się stanie przy ${fmtInt(SHORT_MEDIAN_MIN)} min?`);
  return { ...sc, actors: sc.actors.map((a) => (a.kind === 'labels' ? { ...a, items: a.items.filter((i) => i.key !== 'prawda') } : a.kind === 'lines' ? { ...a, series: a.series.filter((l) => l.key !== 'prawda') } : a)) };
}
const Z4_OPTIONS = [
  { id: 'obie', text: 'obie spadną' },
  { id: 'naiwna', text: 'naiwna spadnie, Kaplan–Meier zostanie ok. tam, gdzie był' },
  { id: 'zadna', text: 'obie zostaną' },
];
const z4: PredictTask = {
  kind: 'predykcja', id: '12.6-z4', title: 'Krótszy tryb gry',
  prompt: `Sesje skracają się z mediany ${fmtInt(SESSION_MEDIAN_MIN)} min do ${fmtInt(SHORT_MEDIAN_MIN)} min (np. nowy, krótki tryb gry); gracze w Arenie zachowują się tak samo. **Co stanie się z medianą naiwną (urwane jak zakończone) i z medianą Kaplana–Meiera wizyty w Arenie?**`,
  input: { type: 'choice', options: Z4_OPTIONS },
  hints: [
    'Co krótsze sesje robią z wizytami: zmieniają to, jak długo gracz chce zostać, czy to, jak często zapis się urywa?',
    'Więcej wizyt będzie urwanych. Która metoda myli urwanie z wyjściem?',
    'Naiwna mediana skraca więcej wizyt do chwili urwania, więc spada. Kaplan–Meier traktuje urwanie jako „co najmniej tyle”, więc zostaje ok. przy tej samej wartości, tylko z szerszym przedziałem — o ile koniec sesji nie zależy od tego, co dzieje się w Arenie.',
  ],
  explanation: 'Krótsze sesje urywają więcej wizyt, ale nie zmieniają tego, jak długo gracz zostałby w Arenie. Naiwna mediana to miesza, Kaplan–Meier nie, o ile koniec sesji nie zależy od tego, co dzieje się w Arenie (tu sesję skraca tryb gry, nie Arena).',
  demo: z4Demo,
  reveal(answer, state) {
    const s = state as Z4State, truth = z4Truth(s);
    const truthText = `średnio z ${fmtInt(Z4_WEEKS)} tygodni: naiwna ${sek(s.long.naive)} → ${sek(s.short.naive)}, Kaplan–Meier ${sek(s.long.km)} → ${sek(s.short.km)}`;
    const ok = answer === truth;
    return { truthText, verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Tak: krótsze sesje urywają więcej wizyt, a urwanie zaniża tylko naiwną medianę. Kaplan–Meier ma przy tym szerszy przedział.'
        : answer === 'obie' ? 'Kusi, bo „krótsze sesje, krótsze wizyty”. Ale gracz w Arenie zachowuje się tak samo; zmienia się tylko to, jak często zapis urywa wizytę.'
          : 'Naiwna mediana nie zostaje: więcej wizyt jest urwanych, a ona liczy je jak zakończone.' };
  },
  samples: { correct: z4Truth(z4Init(makeEnv(DEFAULT_SEED_X, {}))), wrong: 'obie' },
};

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const z5: Task = {
  kind: 'znajdz-blad', id: '12.6-z5', title: 'Notatka z panelu',
  prompt: 'Notatka analityka do panelu Areny. Które zdania są błędne?',
  context: 'Panel liczy wizyty z próbek pozycji zapisywanych co sekundę.',
  segments: [
    { id: 's1', text: 'Wizyty sklejamy z kolejnych próbek w tej samej strefie.', isError: false, why: 'Tak definiujemy wizytę: od pierwszej próbki w strefie do pierwszej próbki poza nią.' },
    { id: 's2', text: 'Mediana wizyty w Arenie liczona jest ze wszystkich wizyt.', isError: true, why: 'Urwane wizyty liczą się wtedy jak zakończone, więc mediana jest zaniżona. Potrzebny Kaplan–Meier.' },
    { id: 's3', text: 'Z Tunelu połowa idzie do Areny, więc połowa graczy wchodzących do Tunelu z Holu zawraca.', isError: true, why: 'Tabela pierwszego rzędu nie mówi nic o tym, skąd gracze przyszli. Czy gracze z Holu zawracają, rozstrzyga dopiero tabela drugiego rzędu (pułapka „Z Tunelu pół na pół”).' },
    { id: 's4', text: 'Przedział mediany liczymy bootstrapem po sesjach.', isError: false, why: 'Jedna sesja ma kilka wizyt, więc losujemy całe sesje, nie pojedyncze wizyty.' },
  ],
  hints: [
    'Szukaj zdań, które mylą urwanie z wyjściem albo wyciągają z tabeli więcej, niż ona mówi.',
    'Jedno błędne zdanie dotyczy mediany, drugie — tabeli przejść.',
    'Błędne: mediana ze wszystkich wizyt (urwane jak zakończone) i wniosek o zawracaniu z tabeli pierwszego rzędu.',
  ],
  correctReasoning: 'Wizyty sklejone z próbek są w porządku, przedział bootstrapem po sesjach też. Mediana musi uwzględniać urwane wizyty (Kaplan–Meier), a o tym, skąd gracze przyszli do Tunelu, mówi dopiero tabela drugiego rzędu.',
  explanation: 'Dwa błędy: urwane wizyty policzone jak zakończone i wniosek o pamięci ruchu z tabeli, która pamięć z założenia pomija.',
  samples: { correct: ['s2', 's3'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
