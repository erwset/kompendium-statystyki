/**
 * Lekcja 7.7 — Planowanie: moc, liczebność, najmniejszy wykrywalny efekt. Stan: faza + wynik symulacji kroku 7
 * (jedyna rzecz zależna od ziarna). Rachunek planu jest bez losowania: jedna funkcja `nExact` z mnożnikami z normalQuantile.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, DEFAULT_SEED_7_7, EFFECT, EFFECT_71, GOAL_PCT, MEAN, N_71, PER_DAY, POWER, SD, SIMS, STEP_ORDER, STREAM_SIM, mdeOf, msOfPct,
  nNeeded, planSimulation, powerOf, round, seNeeded, shownMde, shownPlan, stepNo, type SimState,
} from './model';
import { calcScene, calcTable, sidesText, type CurveView } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; sim: SimState | null }

export const N_VALUES = [20, 40, 73, 100, 160, 200, 500, 1000, 1469, 2000, 5000];
const params: ParamDef[] = [
  { id: 'efekt', label: 'Efekt (% średniej)', kind: 'slider', default: GOAL_PCT, min: 0.5, max: 10, step: 0.5,
    format: (v) => `${fmtNum(v, 1)}% (${fmtFixed(msOfPct(v), 3)} ms)` },
  { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: N_71, values: N_VALUES, format: (v) => fmtInt(v) },
];
const effPct = (s: State, env: Env): number => (s.phase === 5 ? Number(env.params.efekt ?? GOAL_PCT) : GOAL_PCT);
const nSet = (s: State, env: Env): number => (s.phase === 6 ? Number(env.params.n ?? N_71) : N_71);

const N_PLAN = nNeeded(EFFECT, SD);
const N_HALF = nNeeded(msOfPct(GOAL_PCT / 2), SD);
const S0 = shownPlan(EFFECT);
const M40 = shownMde(N_71);
const ms3 = (x: number): string => `${fmtFixed(x, 3)} ms`;
const days = (n: number): string => `${fmtFixed(n / PER_DAY, 1)} dnia`;

// ───────────────────────────── wzory ─────────────────────────────

export function effectFormula(pct: number): LiveFormula {
  const e = msOfPct(pct);
  return { result: { label: 'efekt', value: e, text: fmtNum(e, 5), tag: 'z' },
    expr: [{ label: 'cel (ułamek średniej)', value: pct / 100, text: fmtNum(pct / 100, 3) }, '×', { label: 'średnia Areny', value: MEAN, text: fmtFixed(MEAN, 2) }] };
}
function multFormula(): LiveFormula {
  return { result: { label: 'mnożnik', value: S0.mult, text: fmtNum(S0.mult, 4) },
    expr: [{ label: 'mnożnik progu', value: S0.zc, text: fmtNum(S0.zc, 4), tag: 'granica' }, '+', { label: 'mnożnik mocy', value: S0.zp, text: fmtNum(S0.zp, 4), tag: 'z' }] };
}
function seFormula(): LiveFormula {
  return { result: { label: 'potrzebny błąd standardowy różnicy', value: S0.se, text: fmtFixed(S0.se, 4) },
    expr: [{ label: 'efekt', value: S0.e, text: fmtNum(S0.e, 5), tag: 'z' }, '/', { label: 'mnożnik', value: S0.mult, text: fmtNum(S0.mult, 4) }] };
}
export function nFormula(effect: number): LiveFormula {
  const s = shownPlan(effect);
  return { result: { label: 'sesji na grupę (przed zaokrągleniem w górę)', value: s.raw, text: fmtFixed(s.raw, 2), tag: 'liczebnosc' },
    expr: [{ label: '2 × mnożnik²', value: s.k, text: fmtFixed(s.k, 3) }, '×', { label: 'odchylenie²', value: s.v, text: fmtFixed(s.v, 3) }, '/',
      { label: 'efekt²', value: s.e2, text: fmtNum(s.e2, 6) }] };
}
export function daysFormula(n: number): LiveFormula {
  return { result: { label: 'dni na grupę', value: round(n / PER_DAY, 1), text: fmtFixed(n / PER_DAY, 1), tag: 'dni' },
    expr: [{ label: 'sesji na grupę', value: n, text: fmtInt(n), tag: 'liczebnosc' }, '/', { label: 'sesji dziennie', value: PER_DAY, text: fmtInt(PER_DAY) }] };
}
function rule16Formula(): LiveFormula {
  const r = round((16 * S0.v) / S0.e2, 1);
  return { result: { label: 'reguła 16: sesji na grupę', value: r, text: fmtFixed(r, 1) },
    expr: ['16 ×', { label: 'odchylenie²', value: S0.v, text: fmtFixed(S0.v, 3) }, '/', { label: 'efekt²', value: S0.e2, text: fmtNum(S0.e2, 6) }] };
}
export function mdeFormula(n: number): LiveFormula {
  const m = shownMde(n);
  return { result: { label: `najmniejszy wykrywalny efekt przy ${fmtInt(n)} sesjach`, value: m.mde, text: fmtFixed(m.mde, 2), tag: 'z' },
    expr: [{ label: 'mnożnik', value: m.mult, text: fmtNum(m.mult, 4) }, '×', { label: 'odchylenie', value: m.sd, text: fmtFixed(m.sd, 3) }, '×',
      { label: '√(2 / sesje na grupę)', value: m.root, text: fmtFixed(m.root, 4) }] };
}
export function simFormula(sim: SimState): LiveFormula {
  return { result: { label: 'moc z symulacji', value: sim.hits / SIMS, text: `${fmtFixed((100 * sim.hits) / SIMS, 1)}%`, tag: 'wykrycie' },
    expr: [{ label: 'liczba alarmów', value: sim.hits, text: fmtInt(sim.hits), tag: 'wykrycie' }, '/', { label: 'liczba eksperymentów', value: SIMS, text: fmtInt(SIMS) }] };
}

// ───────────────────────────── obraz ─────────────────────────────

function curveOf(point: [number, number] | null): CurveView {
  return { xMin: 0.1, xMax: 2, ticks: [0.1, 0.5, 1, 1.5, 2], tickDigits: 1, title: 'efekt, który chcemy wykryć (ms)', nOf: (x) => nNeeded(x, SD), point, perDay: PER_DAY };
}

function sceneAt(s: State, env: Env, dotsShown?: number): SceneSpec {
  const ph = s.phase, pct = effPct(s, env), eff = msOfPct(pct), n = nSet(s, env), nEff = nNeeded(eff, SD);
  const se = ph === 6 ? SD * Math.sqrt(2 / n) : seNeeded(eff);
  const point: [number, number] | null = ph < 4 ? null : ph === 6 ? [mdeOf(SD, n), n] : [eff, nEff];
  const dash = '—';
  const table = calcTable([
    ['efekt', `${ms3(eff)} (${fmtNum(pct, 1)}% średniej)`, 'potrzebny błąd standardowy różnicy', ph >= 3 ? `${fmtFixed(seNeeded(eff), 4)} ms` : dash],
    ['odchylenie sesji', `${fmtFixed(SD, 2)} ms`, 'sesji na grupę', ph >= 4 ? fmtInt(nEff) : dash],
    ['poziom istotności', `${fmtNum(ALPHA)}, ${sidesText(2)}`, `dni przy ${fmtInt(PER_DAY)} sesjach dziennie`, ph >= 4 ? fmtFixed(nEff / PER_DAY, 1) : dash],
    ['moc', fmtPct(POWER), `wykrywalne przy ${fmtInt(n)} sesjach na grupę`, ph >= 6 ? `${fmtFixed(mdeOf(SD, n), 2)} ms` : dash],
  ]);
  const caption = ph < 2 ? 'Lewy rysunek: świat bez efektu (niebieski) i z efektem (pomarańczowy). Przerywana linia: granica alarmu.'
    : ph < 4 ? 'Oś lewego rysunku liczymy w szerokościach dzwonu (błąd standardowy różnicy). Klamry: 1,96 + 0,84 szerokości = efekt.'
      : ph < 7 ? 'Prawy rysunek: ile sesji na grupę potrzeba dla danego efektu (skala logarytmiczna). Punkt: bieżące ustawienie.'
        : 'Kwadraty: miary testowe 200 eksperymentów. Podświetlone wyszły za granicą, czyli test dał alarm.';
  const dots = ph >= 7 && s.sim ? { zs: s.sim.zs, shown: dotsShown ?? s.sim.zs.length } : null;
  return calcScene({ plan: { alpha: ALPHA, power: POWER, sides: 2 }, se, unit: ' ms', unitDigits: 3, brackets: ph >= 2, curve: ph >= 4 ? curveOf(point) : null, dots, table, caption });
}
const view = (s: State, env: Env): SceneSpec => sceneAt(s, env);

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_HALF = '7.7-p-polowa';
const RATIO = N_HALF / N_PLAN;
export function halfVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - 2) <= 0.25) return 'daleko'; // „połowa efektu = dwa razy więcej” — nazwana pomyłka
  const d = Math.abs(g - RATIO);
  if (d <= 0.25) return 'trafione';
  return d <= 1 ? 'blisko' : 'daleko';
}
const predictHalf: PredictTask = {
  kind: 'predykcja', id: PREDICT_HALF, title: 'połowa efektu',
  prompt: `Cel zmienia się z ${fmtNum(GOAL_PCT)}% na ${fmtNum(GOAL_PCT / 2)}%: build ma skrócić klatkę o połowę mniej. Odchylenie, próg i moc zostają. **Ile razy więcej sesji na grupę trzeba zebrać?**`,
  input: { type: 'number', min: 1, max: 20, step: 0.1, format: (v) => krotnie(v) },
  hints: [
    'Pomyśl, co dzieje się z potrzebną szerokością dzwonu, gdy efekt maleje o połowę.',
    'Szerokość dzwonu musi zmaleć dwa razy, a szerokość maleje jak 1 / √(liczba sesji).',
    `Dwa razy węższy dzwon wymaga (2)² = 4 razy więcej sesji: ${fmtInt(N_HALF)} / ${fmtInt(N_PLAN)} = ${fmtNum(RATIO, 1)}.`,
  ],
  explanation: `Liczebność rośnie z kwadratem odwrotności efektu: połowa efektu to cztery razy więcej sesji (${fmtInt(N_HALF)} zamiast ${fmtInt(N_PLAN)}), czyli ${days(N_HALF)} zamiast ${days(N_PLAN)}.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = halfVerdict(g);
    const comment = verdict === 'trafione' ? 'Tak: dzwon musi być dwa razy węższy, a to kosztuje cztery razy więcej sesji.'
      : Math.abs(g - 2) <= 0.25 ? 'Kusi proporcja: pół efektu, dwa razy więcej danych. Ale szerokość dzwonu maleje jak 1 / √(liczba sesji): żeby zwęzić go dwa razy, trzeba cztery razy więcej sesji.'
        : 'Szerokość dzwonu maleje jak 1 / √(liczba sesji). Dwa razy węższy dzwon to (2)² = 4 razy więcej sesji.';
    return { truthText: `${krotnie(RATIO)} (${fmtInt(N_HALF)} zamiast ${fmtInt(N_PLAN)} sesji)`, verdict, comment };
  },
  samples: { correct: round(RATIO, 1), wrong: 2 },
};

// ───────────────────────────── kroki ─────────────────────────────

const ph = (k: number) => (s: State): State => ({ ...s, phase: k });
const P40 = powerOf(EFFECT, SD, N_71), P71 = powerOf(EFFECT_71, SD, N_71);
const R16 = round((16 * S0.v) / S0.e2, 1);

const steps: Array<Step<State>> = [
  {
    id: 'odwrocone', title: 'Pytanie odwrócone',
    what: `W lekcji 7.3 [[moc testu]] zależała od czterech rzeczy: efektu, rozrzutu, liczby sesji i progu. Teraz trzy z nich ustalamy z góry, a liczbę sesji wyliczymy. Efekt to cel buildu: efekt = ${fmtNum(GOAL_PCT)}% × średnia = ${fmtNum(GOAL_PCT / 100, 3)} × ${fmtFixed(MEAN, 2)} = ${fmtNum(EFFECT, 5)} ms. Zespół uznaje go za próg ważności z lekcji 7.5: mniejsza zmiana nikogo nie obchodzi. Rozrzut: odchylenie sesji ${fmtFixed(SD, 2)} ms z danych sprzed wdrożenia. Próg: [[poziom istotności]] ${fmtNum(ALPHA)}, ${sidesText(2)}. Moc: ${fmtPct(POWER)}, czyli 4 przypadki na 5. Tabela u dołu zbiera te wejścia.`,
    why: 'Plan badania zaczyna się od efektu, który ma znaczenie, a nie od danych, które akurat są. Bez ustalonego efektu nie da się powiedzieć, czy danych jest dość.',
    formulas: () => [effectFormula(GOAL_PCT)],
    apply: ph(1),
  },
  {
    id: 'odleglosc', title: 'Odległość między światami',
    what: `Pod dzwonami pojawiają się klamry. Oś lewego rysunku mierzymy w szerokościach dzwonu; szerokość to [[błąd standardowy różnicy]]. [[granica odrzucenia|Granica odrzucenia]] stoi ${fmtNum(S0.zc, 2)} szerokości od zera: to daje ${fmtPct(ALPHA)} fałszywych alarmów. Żeby ${fmtPct(POWER)} pomarańczowego dzwonu leżało za granicą, jego środek musi stać jeszcze ${fmtNum(S0.zp, 2)} szerokości dalej: w każdym dzwonie ${fmtPct(POWER)} pola leży na prawo od punktu, który stoi ${fmtNum(S0.zp, 2)} szerokości na lewo od środka. Tym punktem ma być granica. Razem: efekt = (${fmtNum(S0.zc, 2)} + ${fmtNum(S0.zp, 2)}) × błąd standardowy różnicy.`,
    why: `Cały rachunek to jedna odległość mierzona w szerokościach dzwonu. Efekt jest ustalony, więc zostaje pytanie: jak wąskie muszą być dzwony, żeby między zerem a efektem zmieściło się ${fmtFixed(S0.mult, 2)} szerokości?`,
    formulas: () => [multFormula()],
    apply: ph(2),
  },
  {
    id: 'blad', title: 'Potrzebny błąd standardowy',
    what: `Odwracamy równanie z kroku ${stepNo('odleglosc')}: błąd standardowy różnicy = efekt / mnożnik = ${fmtNum(S0.e, 5)} / ${fmtNum(S0.mult, 4)} = ${fmtFixed(S0.se, 4)} ms. Tyle może wynosić szerokość dzwonu. Tabela pokazuje ją w wierszu „potrzebny błąd standardowy różnicy”.`,
    why: `Wiemy już, jak wąskie muszą być dzwony. Szerokość zależy tylko od rozrzutu sesji i ich liczby, więc w kroku ${stepNo('liczebnosc')} wyliczymy z niej liczbę sesji.`,
    formulas: () => [seFormula()],
    apply: ph(3),
  },
  {
    id: 'liczebnosc', title: 'Liczebność',
    what: `Z lekcji 6.6: błąd standardowy różnicy = odchylenie × √(1 / sesje na grupę + 1 / sesje na grupę) = odchylenie × √(2 / sesje na grupę). Odwracamy: sesji na grupę = 2 × odchylenie² / błąd² = 2 × mnożnik² × odchylenie² / efekt². Składniki: 2 × ${fmtNum(S0.mult, 4)} × ${fmtNum(S0.mult, 4)} = ${fmtFixed(S0.k, 3)}; odchylenie² = ${fmtFixed(S0.sd, 3)} × ${fmtFixed(S0.sd, 3)} = ${fmtFixed(S0.v, 3)}; efekt² = ${fmtNum(S0.e, 5)} × ${fmtNum(S0.e, 5)} = ${fmtNum(S0.e2, 6)}. Liczebność = ${fmtFixed(S0.k, 3)} × ${fmtFixed(S0.v, 3)} / ${fmtNum(S0.e2, 6)} = ${fmtFixed(S0.raw, 2)}, w górę do pełnej sesji: **${fmtInt(N_PLAN)} sesji na grupę**. Dni: ${fmtInt(N_PLAN)} / ${fmtInt(PER_DAY)} = ${fmtFixed(N_PLAN / PER_DAY, 1)}. Na prawym rysunku pojawia się krzywa potrzebnej liczebności, a punkt pokazuje nasz plan.`,
    why: `To odpowiedź na pierwszą część pytania: ${fmtInt(N_PLAN)} sesji przed i tyle samo po. Przy ${fmtInt(PER_DAY)} sesjach dziennie to ${days(N_PLAN)} na grupę, czyli pełny tydzień przed wdrożeniem i pełny tydzień po. Zaokrąglamy zawsze w górę: ${fmtInt(N_PLAN - 1)} sesji dałoby moc odrobinę poniżej ${fmtPct(POWER)}.`,
    formulas: () => [nFormula(EFFECT), daysFormula(N_PLAN)],
    apply: ph(4),
  },
  {
    id: 'polowa', title: 'Połowa efektu', predict: predictHalf, controls: ['efekt'],
    what: (s, env) => {
      const pct = effPct(s, env), e = msOfPct(pct), n = nNeeded(e, SD);
      return `Przy celu ${fmtNum(GOAL_PCT / 2)}% (${fmtNum(msOfPct(GOAL_PCT / 2), 5)} ms) potrzeba ${fmtInt(N_HALF)} sesji na grupę: ${fmtInt(N_HALF)} / ${fmtInt(N_PLAN)} = ${krotnie(RATIO)} więcej niż przy ${fmtNum(GOAL_PCT)}%, a dni: ${fmtInt(N_HALF)} / ${fmtInt(PER_DAY)} = ${fmtFixed(N_HALF / PER_DAY, 1)}. Suwak „Efekt” stoi teraz na ${fmtNum(pct, 1)}% (${ms3(e)}): ${fmtInt(n)} sesji na grupę, ${days(n)}. Punkt na krzywej idzie za suwakiem.`;
    },
    why: `Połowa efektu oznacza dzwony dwa razy węższe, a szerokość maleje jak 1 / √(liczba sesji), więc sesji trzeba cztery razy więcej. Liczebność rośnie z kwadratem odwrotności efektu: drobne efekty są drogie. To to samo prawo pierwiastka co w lekcji 5.20.`,
    formulas: (s, env) => { const e = msOfPct(effPct(s, env)); return [nFormula(e), daysFormula(nNeeded(e, SD))]; },
    apply: ph(5),
  },
  {
    id: 'mde', title: 'Reguła 16 i najmniejszy wykrywalny efekt', controls: ['n'],
    what: (s, env) => {
      const n = nSet(s, env), m = shownMde(n);
      return `Mnożnik 2 × ${fmtNum(S0.mult, 4)} × ${fmtNum(S0.mult, 4)} = ${fmtFixed(S0.k, 3)} to prawie 16. Stąd reguła 16: sesji na grupę ≈ 16 × odchylenie² / efekt² (zapowiadała ją lekcja 5.20). Dla naszego planu: 16 × ${fmtFixed(S0.v, 3)} / ${fmtNum(S0.e2, 6)} = ${fmtFixed(R16, 1)}, niewiele więcej niż dokładne ${fmtInt(N_PLAN)}. Wzór da się też odwrócić: przy danej liczbie sesji szukamy efektu, przy którym środek pomarańczowego dzwonu stoi ${fmtFixed(S0.mult, 2)} szerokości od zera. To [[najmniejszy wykrywalny efekt]] (minimum detectable effect, MDE) = mnożnik × odchylenie × √(2 / sesje na grupę). Przy ${fmtInt(N_71)} sesjach jak w lekcji 7.1: ${fmtNum(M40.mult, 4)} × ${fmtFixed(M40.sd, 3)} × ${fmtFixed(M40.root, 4)} = ${fmtFixed(M40.mde, 2)} ms, czyli ${fmtFixed(M40.mde, 2)} / ${fmtFixed(MEAN, 2)} = ${fmtPct(M40.mde / MEAN)} średniej. Suwak „Sesji na grupę” stoi na ${fmtInt(n)}: ${fmtNum(m.mult, 4)} × ${fmtFixed(m.sd, 3)} × ${fmtFixed(m.root, 4)} = ${fmtFixed(m.mde, 2)} ms.`;
    },
    why: `Badanie z lekcji 7.1 (${fmtInt(N_71)} + ${fmtInt(N_71)} sesji) mogło rzetelnie wykryć tylko poprawę o co najmniej ${fmtFixed(M40.mde, 2)} ms. Build 1.5 dawał ${fmtNum(EFFECT_71, 1)} ms, mniej niż ta granica, stąd moc tylko ${fmtPct(P71)}. Najmniejszy wykrywalny efekt odpowiada na pytanie, co da się wykryć, gdy liczba sesji jest z góry dana.`,
    formulas: (s, env) => [rule16Formula(), mdeFormula(nSet(s, env))],
    apply: ph(6),
  },
  {
    id: 'symulacja', title: 'Sprawdzenie symulacją',
    what: (s) => {
      const sim = s.sim!, gap = Math.abs((100 * sim.hits) / SIMS - POWER * 100);
      return `Puszczamy ${fmtInt(SIMS)} eksperymentów ze świata Areny: w każdym ${fmtInt(N_PLAN)} sesji przed i ${fmtInt(N_PLAN)} po, a build naprawdę skraca klatkę o ${fmtNum(EFFECT, 5)} ms. Każdy kwadrat na lewym rysunku to miara testowa jednego eksperymentu; podświetlone wyszły za granicą (p < ${fmtNum(ALPHA)}). W tym losowaniu: moc z symulacji = liczba alarmów / liczba eksperymentów = ${fmtInt(sim.hits)} / ${fmtInt(SIMS)} = ${fmtFixed((100 * sim.hits) / SIMS, 1)}%. Wzór obiecywał ${fmtPct(POWER)}; różnica to ${fmtFixed(gap, 1)} punktu procentowego. Całą procedurę, od efektu przez liczbę sesji do sprawdzenia, nazywamy [[analiza mocy|analizą mocy]] (power analysis).`;
    },
    why: `Wzór opiera się na przybliżeniu dzwonem i na odchyleniu znanym z góry. Symulacja bierze sesje ze świata, z trzema klasami sprzętu, i szacuje odchylenie z danych. Typowy rozrzut częstości przy ${fmtInt(SIMS)} eksperymentach to √(${fmtNum(POWER)} × ${fmtNum(1 - POWER)} / ${fmtInt(SIMS)}), czyli ok. ${fmtFixed(Math.sqrt((POWER * (1 - POWER)) / SIMS) * 100, 1)} punktu procentowego; różnica tej wielkości to szum symulacji, a nie błąd wzoru.`,
    formulas: (s) => (s.sim ? [simFormula(s.sim)] : []),
    apply: (s, env) => ({ ...s, phase: 7, sim: planSimulation(env.seed, () => env.rng(STREAM_SIM)) }),
    animate: { duration: 2.5, lead: `Eksperymenty pojawiają się jeden po drugim; liczymy, ile z nich dało alarm.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(next, env, Math.floor(t * SIMS))) },
  },
  {
    id: 'jednostka', title: 'Jednostka i czas',
    what: `Liczba ${fmtInt(N_PLAN)} dotyczy jednostek niezależnych, tu sesji. Próbki czasu klatki z jednej sesji są do siebie podobne i nie liczą się jak osobne obserwacje: albo liczymy sesje, albo liczymy wzór dla pojedynczych próbek (z ich odchyleniem) i mnożymy wynik przez [[efekt schematu]] z lekcji 5.8. Okno zbierania obejmuje pełne tygodnie: tydzień przed i tydzień po, żeby w obu grupach były te same dni tygodnia (pułapka z lekcji 7.1).`,
    why: `„${fmtInt(N_PLAN)}” to sesje, a nie ${fmtInt(N_PLAN)} próbek czasu klatki. Tyle próbek z kilku sesji dałoby moc dużo mniejszą, niż obiecuje wzór (pułapka 2). Pełne tygodnie chronią przed różnicą, która bierze się z dni tygodnia, a nie z buildu.`,
    apply: ph(8),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Tydzień przed wdrożeniem i tydzień po: ${fmtInt(N_PLAN)} sesji na grupę, ${days(N_PLAN)} przy ${fmtInt(PER_DAY)} sesjach dziennie. To wystarcza, żeby wykryć poprawę o ${fmtNum(GOAL_PCT)}% z mocą ${fmtPct(POWER)} przy ${fmtPct(ALPHA)} fałszywych alarmów. Przy ${fmtInt(N_71)} sesjach na grupę najmniejszy wykrywalny efekt to ${fmtFixed(M40.mde, 2)} ms (${fmtPct(M40.mde / MEAN)} średniej), a moc dla ${fmtNum(EFFECT, 5)} ms wynosi tylko ${fmtPct(P40, 1)}.`,
    why: `Test poprawy o ${fmtNum(GOAL_PCT)}% na ${fmtInt(N_71)} sesjach prawie na pewno wyszedłby „nieistotny” i nic by to nie znaczyło: takie badanie nie mogło tej poprawy zauważyć. Moc planuje się przed zebraniem danych, nie po.`,
    formulas: () => [mdeFormula(N_71)],
    apply: ph(9),
  },
];
if (steps.map((s) => s.id).join() !== STEP_ORDER.join()) throw new Error('7.7: kolejność kroków niezgodna z STEP_ORDER');

const lesson: Lesson<State> = {
  id: '7.7', title: 'Ile sesji zebrać, zanim zaczniemy porównywać?', part: 7, level: 'rdzeń', requires: ['7.3'], defaultSeed: DEFAULT_SEED_7_7,
  question: `Build 1.6 ma skrócić czas klatki w Arenie o ${fmtNum(GOAL_PCT)}%, czyli ok. ${fmtNum(EFFECT, 1)} ms. Arena ma ok. ${fmtInt(PER_DAY)} sesji dziennie. Ile sesji przed i ile po trzeba zebrać, żeby test zauważył taką poprawę w 4 przypadkach na 5 (przy ${fmtPct(ALPHA)} fałszywych alarmów)? Ile dni to potrwa i co, jeśli mamy tylko ${fmtInt(N_71)} sesji na grupę, jak w lekcji 7.1?`,
  params,
  setup: () => ({ phase: 0, sim: null }),
  steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
