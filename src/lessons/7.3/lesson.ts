/**
 * Lekcja 7.3 — Dwa rodzaje błędów i moc. Stan: faza + histogram tasowań z 7.1 (jedyna rzecz zależna od ziarna
 * w krokach). Dzwony, granice i pola liczone są bez losowania z ustawień kroku (env.params).
 */
import { ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, DEFAULT_SEED_7_3, EFFECT, N, RESAMPLES_7_1, RESULT_7_1, SD, STEP_ALPHAS, STEP_ORDER, TARGET_POWER, bellHeights, fieldsOf, sessionsFor,
  shown, shuffleHist, stepNo, testOf, type Fields,
} from './model';
import { alphaText, faFormula, missFormula, powerFormula, seFormula, thrFormula } from './formulas';
import { bellScene, msText, pctText } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  hist: readonly number[];
  spread: number;
  pShuffle: number;
}

export const EFFECT_MAX = 4;
export const N_MIN = 10, N_MAX = 200, N_STEP = 10;

const params: ParamDef[] = [
  { id: 'efekt', label: 'Efekt buildu: skrócenie klatki', kind: 'slider', default: EFFECT, min: 0, max: EFFECT_MAX, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
  { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: N, min: N_MIN, max: N_MAX, step: N_STEP, format: (v) => fmtInt(v) },
  { id: 'alfa', label: 'Poziom istotności', kind: 'choice', default: String(ALPHA), options: STEP_ALPHAS.map((a) => ({ value: String(a), label: alphaText(a) })) },
];
const settings = (env: Env): { e: number; n: number; alpha: number } => ({
  e: Number(env.params.efekt ?? EFFECT), n: Number(env.params.n ?? N), alpha: Number(env.params.alfa ?? ALPHA),
});

// ───────────────────────────── wzory ─────────────────────────────

function zFormula(): LiveFormula {
  const s = shown(N, SD, ALPHA), t = testOf(RESULT_7_1, N, SD);
  return { result: { label: 'miara testowa', value: t.z, text: fmtFixed(t.z, 2), tag: 'wynik' },
    expr: [{ label: 'różnica z lekcji 7.1', value: RESULT_7_1, text: fmtNum(RESULT_7_1, 1), tag: 'wynik' }, '/', { label: 'błąd standardowy różnicy', value: s.se, text: msText(s.se, 3), tag: 'blad' }] };
}
function pFormula(): LiveFormula {
  const t = testOf(RESULT_7_1, N, SD);
  return { result: { label: 'wartość p z dzwonu', value: t.p, text: fmtFixed(t.p, 3) },
    expr: ['szansa, że wynik leży dalej od zera niż', { label: 'miara testowa (bez znaku, w szerokościach dzwonu)', value: Math.abs(t.z), text: fmtFixed(Math.abs(t.z), 2) }, ', po obu stronach'] };
}

// ───────────────────────────── obraz ─────────────────────────────

const fieldsAt = (env: Env): Fields => { const p = settings(env); return fieldsOf(-p.e, p.n, SD, p.alpha); };

function sceneAt(s: State, env: Env, anim: { blueT?: number; orangeT?: number } = {}): SceneSpec {
  const p = settings(env), f = fieldsAt(env), sh = shown(p.n, SD, p.alpha), ph = s.phase;
  const bell = bellHeights(0, f.se);
  const blueT = anim.blueT ?? (ph >= 1 ? 1 : 0);
  const blue = blueT >= 1 ? bell : blueT <= 0 ? s.hist : bell.map((b, i) => lerp(s.hist[i], b, blueT));
  const oT = anim.orangeT ?? (ph >= 4 ? 1 : 0);
  const guess = ph >= 5 && env.answers[PREDICT_ORANGE] !== undefined ? Number(env.answers[PREDICT_ORANGE]) : null;
  const caption = ph === 0 ? `Histogram ${fmtInt(RESAMPLES_7_1)} tasowań sesji, jak w lekcji 7.1: tyle potrafi sam przypadek.`
    : ph < 2 ? 'Niebieski dzwon: świat bez efektu.'
      : ph < 4 ? 'Niebieski dzwon: świat bez efektu. Przerywane linie: granice odrzucenia.'
      : 'Niebieski: świat bez efektu. Pomarańczowy: świat, w którym build skraca klatkę. Pełne słupki: alarm, blade: brak alarmu.';
  return bellScene({
    se: f.se, thr: f.thr, thrText: msText(sh.thr), blue, blueSplit: ph >= 3,
    orange: oT > 0 ? { center: lerp(0, -p.e, ease(oT)), opacity: Math.min(1, oT * 1.5), split: ph >= 5 } : null,
    bounds: ph >= 2, fields: ph >= 3 ? { f, blue: true, orange: ph >= 5 } : null, table: ph >= 5, guess, caption,
  });
}
const view = (s: State, env: Env): SceneSpec => sceneAt(s, env);

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_ORANGE = '7.3-p-pomaranczowy';
const F0 = fieldsOf(RESULT_7_1, N, SD, ALPHA);
const S0 = shown(N, SD, ALPHA);
export function orangeVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - F0.power);
  if (g >= 85) return 'daleko'; // „wynik był istotny, więc prawie cały dzwon” — nazwana pomyłka
  if (d <= 3) return 'trafione';
  return d <= 10 ? 'blisko' : 'daleko';
}
const gap = Math.round((EFFECT - S0.thr) * 100) / 100;
const predictOrange: PredictTask = {
  kind: 'predykcja', id: PREDICT_ORANGE, title: 'ile dzwonu za granicą',
  prompt: `Za chwilę wsunie się pomarańczowy dzwon: świat, w którym build naprawdę skraca klatkę o ${fmtNum(EFFECT, 1)} ms. Ma tę samą szerokość co niebieski, a środek na ${fmtNum(RESULT_7_1, 1)} ms. **Jaka część pomarańczowego dzwonu leży za granicą −${msText(S0.thr)} ms?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtNum(v)}%` },
  hints: [
    'Porównaj środek pomarańczowego dzwonu z położeniem granicy.',
    'Gdyby środek leżał dokładnie na granicy, za granicą byłaby dokładnie połowa dzwonu.',
    `Środek ${fmtNum(RESULT_7_1, 1)} leży ${msText(gap)} ms za granicą −${msText(S0.thr)}, czyli ${msText(gap)} / ${msText(S0.se, 3)} = ${fmtFixed(gap / S0.se, 2)} szerokości. To dokłada kilka punktów procentowych do połowy: ok. ${fmtPct(F0.power / 100)}.`,
  ],
  explanation: `Środek dzwonu stoi tuż za granicą, więc za nią leży nieco ponad połowa dzwonu: ${pctText(F0.power)}. Wynik z lekcji 7.1 to jeden punkt z tego dzwonu, taki, który akurat wypadł za granicą. Nie dowodzi, że test łapie taki efekt prawie zawsze.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = orangeVerdict(g);
    const comment = verdict === 'trafione' ? 'Dobre oko: środek dzwonu stoi tuż za granicą, więc za nią jest nieco ponad połowa.'
      : g > F0.power ? 'Wynik z lekcji 7.1 był istotny, ale to jeden punkt z dzwonu. Środek dzwonu leży tylko odrobinę za granicą, więc za nią jest nieco ponad połowa dzwonu, a nie prawie cały.'
        : 'Środek dzwonu leży już za granicą, więc za nią musi być ponad połowa dzwonu.';
    return { truthText: pctText(F0.power), verdict, comment };
  },
  revealAt: 'pola',
  samples: { correct: Math.round(F0.power), wrong: 92 },
};

// ───────────────────────────── kroki ─────────────────────────────

const N80 = sessionsFor(EFFECT, SD, ALPHA);
const N80_GRID = sessionsFor(EFFECT, SD, ALPHA, TARGET_POWER, N_STEP);
const F80 = fieldsOf(RESULT_7_1, N80_GRID, SD, ALPHA);
const ph = (k: number) => (s: State): State => ({ ...s, phase: k });

const steps: Array<Step<State>> = [
  {
    id: 'bez-efektu', title: 'Świat bez efektu',
    what: (s) => `Histogram tasowań wygładzamy w **niebieski dzwon**: świat, w którym build nic nie zmienia ([[hipoteza zerowa]]). Środek stoi na zerze. Szerokość dzwonu to [[błąd standardowy różnicy]]: odchylenie sesji × √(1/sesje przed + 1/sesje po) = ${fmtFixed(SD, 2)} × √(1/${N} + 1/${N}) = ${msText(S0.se, 3)} ms. W tym losowaniu typowy rozrzut różnic z tasowań wyszedł ${msText(s.spread, 3)} ms. Dzwon liczymy z prawdy Areny, a histogram z jednej próby ${fmtInt(2 * N)} sesji, dlatego te liczby nie muszą być równe.`,
    why: 'Szerokość dzwonu mówi, ile potrafi sam przypadek: o tyle zwykle odskakuje różnica średnich od zera, gdy build nic nie robi. Z tej jednej liczby bierze się wszystko dalej: granica, oba błędy i moc.',
    formulas: () => [seFormula(N)],
    apply: ph(1),
    animate: { duration: 1.6, lead: 'Klocki histogramu wygładzają się w krzywą.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(next, env, { blueT: ease(t) })) },
  },
  {
    id: 'granica', title: 'Granica i miara testowa',
    what: (s) => {
      const t = testOf(RESULT_7_1, N, SD);
      return `Stawiamy dwie przerywane linie. [[granica odrzucenia]] (rejection threshold) = ${fmtNum(S0.crit, 3)} × błąd standardowy różnicy = ${fmtNum(S0.crit, 3)} × ${msText(S0.se, 3)} = ${msText(S0.thr)} ms. To samo ${fmtNum(S0.crit, 3)} co [[mnożnik przedziału]] z lekcji 6.5. Wynik z lekcji 7.1 zamieniamy na [[miara testowa|miarę testową]] (test statistic): różnica / błąd standardowy różnicy = ${fmtNum(RESULT_7_1, 1)} / ${msText(S0.se, 3)} = ${fmtFixed(t.z, 2)}. Wynik leży ${fmtFixed(Math.abs(t.z), 2)} szerokości od zera, dalej niż ${fmtNum(S0.crit, 3)}. [[wartość p]] z dzwonu = szansa wyniku dalej niż ${fmtFixed(Math.abs(t.z), 2)} szerokości od zera = ${fmtFixed(t.p, 3)}. Histogram tasowań z kroku 1 daje w tym losowaniu wartość p ${fmtP(s.pShuffle)}.`;
    },
    why: `Decyzja „alarm” = wynik za granicą, czyli to samo co p < ${fmtNum(ALPHA)}. Porównanie miary testowej z ${fmtNum(S0.crit, 3)} nazywamy dalej „testem z dzwonu”: to szybkie przybliżenie [[test permutacyjny|testu permutacyjnego]] (dzwon z lekcji 6.3 zamiast histogramu tasowań). Jego dopracowana wersja to test t (lekcja 8.B3).`,
    formulas: () => [thrFormula(N, ALPHA), zFormula(), pFormula()],
    apply: ph(2),
  },
  {
    id: 'pierwszy', title: 'Pierwszy błąd',
    what: () => `Niebieskie pole za granicami wypełniamy pełnym kolorem: tak często świat bez efektu i tak daje wynik za granicą. Szansa fałszywego alarmu = poziom istotności = ${pctText(F0.fa / 2)} + ${pctText(F0.fa / 2)} = ${pctText(F0.fa)}. To [[błąd pierwszego rodzaju]] (type I error), czyli [[fałszywy alarm]] z lekcji 2.7. Blade pole między granicami to poprawny spokój: ${pctText(F0.calm)}.`,
    why: `Tę szansę wybieramy sami, ustawiając granicę: ${fmtNum(S0.crit, 3)} szerokości od zera daje ${fmtPct(ALPHA)} fałszywych alarmów. Nie zależy ona ani od liczby sesji, ani od wielkości efektu.`,
    formulas: () => [faFormula(F0)],
    apply: ph(3),
  },
  {
    id: 'z-efektem', title: 'Świat z efektem', predict: predictOrange,
    what: () => `Pomarańczowy dzwon wsuwa się na ${fmtNum(RESULT_7_1, 1)} ms. To [[hipoteza alternatywna]] (alternative hypothesis): świat, w którym build działa, tu z konkretną wielkością efektu — skraca klatkę o ${fmtNum(EFFECT, 1)} ms. Szerokość jest ta sama co niebieskiego (${msText(S0.se, 3)} ms), bo rozrzut sesji się nie zmienia.`,
    why: `Wynik z lekcji 7.1 to jeden punkt z pomarańczowego dzwonu. Dzwon pokazuje wszystkie wyniki, które mogły wyjść, gdyby build naprawdę dawał ${fmtNum(RESULT_7_1, 1)} ms. W kroku ${stepNo('pola')} policzymy, jaka ich część ląduje za granicą.`,
    apply: ph(4),
    animate: { duration: 1.6, lead: 'Pomarańczowy dzwon wsuwa się na scenę.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(next, env, { orangeT: t })) },
  },
  {
    id: 'pola', title: 'Cztery pola',
    what: () => `Pomarańczowe pole za granicą to [[moc testu]] (statistical power): moc = szansa, że wynik wyjdzie za granicę, gdy efekt jest = ${pctText(F0.powerLeft)} + ${pctText(F0.powerRight)} = ${pctText(F0.power)}. Reszta to przeoczenie: szansa przeoczenia = 100% − moc = ${pctText(F0.miss)}. To [[błąd drugiego rodzaju]] (type II error). Tabela zbiera cztery pola. Moc to [[czułość]] z lekcji 2.7, a poziom istotności to [[odsetek fałszywych alarmów]] z tej samej lekcji.`,
    why: `To odpowiedź na pierwszą część pytania: przy ${fmtInt(N)} + ${fmtInt(N)} sesjach test wykrywa taki build w ${pctText(F0.power)} badań. Prawie co drugi taki build zostałby przeoczony.`,
    formulas: () => [powerFormula(F0), missFormula(F0)],
    apply: ph(5),
  },
  {
    id: 'efekt', title: 'Pokrętło 1: efekt', controls: ['efekt'],
    what: (_s, env) => {
      const { e } = settings(env), f = fieldsAt(env);
      return `Suwak „Efekt buildu” przesuwa pomarańczowy dzwon. Teraz efekt to ${fmtFixed(e, 1)} ms, a moc ${pctText(f.power)}. Przy efekcie 0 moc spada do ${pctText(fieldsOf(0, N, SD, ALPHA).power)} — zostaje sam fałszywy alarm. Przy ${fmtFixed(EFFECT_MAX, 1)} ms rośnie do ${pctText(fieldsOf(-EFFECT_MAX, N, SD, ALPHA).power)}.`;
    },
    why: 'Moc nie jest cechą samego testu, tylko testu przy danej wielkości efektu. Mały efekt ginie w szumie, duży przebija się prawie zawsze.',
    formulas: (_s, env) => [powerFormula(fieldsAt(env)), missFormula(fieldsAt(env))],
    apply: ph(6),
  },
  {
    id: 'liczebnosc', title: 'Pokrętło 2: liczebność', controls: ['n'],
    what: (_s, env) => {
      const { n } = settings(env), f = fieldsAt(env), sh = shown(n, SD, ALPHA);
      return `Suwak „Sesji na grupę” zmienia liczebność. Oba dzwony zwężają się jak 1 / √(liczba sesji), a granice idą za nimi do środka. Przy ${fmtInt(n)} sesjach na grupę błąd standardowy różnicy wynosi ${msText(sh.se, 3)} ms, granica ${msText(sh.thr)} ms, moc ${pctText(f.power)}.${n === N80_GRID ? '' : ` Przy ${fmtInt(N80_GRID)} sesjach moc wynosi ${pctText(F80.power)}.`}`;
    },
    why: 'Więcej sesji rozsuwa światy: dzwony chudną, a odległość ich środków zostaje. Z trzech pokręteł tej lekcji tylko to podnosi moc bez ceny w fałszywych alarmach (tak samo działa mniejszy rozrzut sesji, zadanie 4). Kosztuje tylko czas zbierania danych.',
    formulas: (_s, env) => [seFormula(settings(env).n), thrFormula(settings(env).n, ALPHA), powerFormula(fieldsAt(env))],
    apply: ph(7),
  },
  {
    id: 'prog', title: 'Pokrętło 3: próg', controls: ['alfa'],
    what: (_s, env) => {
      const { alpha } = settings(env), f = fieldsAt(env), sh = shown(N, SD, alpha);
      const all = STEP_ALPHAS.map((a) => `${alphaText(a)} → granica ${msText(shown(N, SD, a).thr)} ms, moc ${pctText(fieldsOf(RESULT_7_1, N, SD, a).power)}`);
      return `Przełącznik poziomu istotności przesuwa granicę. Przy ${alphaText(alpha)}: granica = ${fmtNum(sh.crit, 3)} × ${msText(sh.se, 3)} = ${msText(sh.thr)} ms, fałszywe alarmy ${pctText(f.fa)}, moc ${pctText(f.power)}. Wszystkie trzy ustawienia: ${all.join('; ')}.`;
    },
    why: `Mniej fałszywych alarmów oznacza więcej przeoczeń. Przy tych samych danych oba błędy wymienia się jeden na drugi; żeby zmniejszyć oba naraz, trzeba więcej danych (krok ${stepNo('liczebnosc')}).`,
    formulas: (_s, env) => [thrFormula(N, settings(env).alpha), faFormula(fieldsAt(env)), powerFormula(fieldsAt(env))],
    apply: ph(8),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => `Przy ${fmtInt(N)} + ${fmtInt(N)} sesjach test wykrywa efekt ${fmtNum(RESULT_7_1, 1)} ms w ${pctText(F0.power)} przypadków. Moc ${fmtPct(TARGET_POWER)} przy poziomie istotności ${alphaText(ALPHA)} wymaga ${fmtInt(N80)} sesji na grupę; na suwaku co ${fmtInt(N_STEP)} to ${fmtInt(N80_GRID)} sesji i moc ${pctText(F80.power)}.`,
    why: `Pytanie lekcji ma dwie odpowiedzi. Dziś test przeoczyłby prawie co drugi taki build. Żeby wykrywać go w ${fmtPct(TARGET_POWER)} przypadków bez podnoszenia fałszywych alarmów ponad ${fmtPct(ALPHA)}, trzeba ${krotnie(N80 / N)} więcej sesji. Jak policzyć to z góry dla dowolnego efektu — lekcja 7.7.`,
    formulas: () => [powerFormula(F0)],
    apply: ph(9),
  },
];
if (steps.map((s) => s.id).join() !== STEP_ORDER.join()) throw new Error('7.3: kolejność kroków niezgodna z STEP_ORDER');

const P71 = testOf(RESULT_7_1, N, SD).p;
const lesson: Lesson<State> = {
  id: '7.3', title: 'Jak często test przeoczy prawdziwą poprawę?', part: 7, level: 'rdzeń', requires: ['7.2'], defaultSeed: DEFAULT_SEED_7_3,
  question: `Build 1.5 skrócił klatkę w Arenie o ${fmtNum(EFFECT, 1)} ms i przy ${fmtInt(N)} + ${fmtInt(N)} sesjach test ledwo to zauważył (p ≈ ${fmtNum(P71, 2)}). Gdyby build naprawdę dawał dokładnie ${fmtNum(RESULT_7_1, 1)} ms, jak często taki test w ogóle by to wykrył? I co zmienić, żeby wykrywał go w ${fmtPct(TARGET_POWER)} przypadków, nie podnosząc fałszywych alarmów ponad ${fmtPct(ALPHA)}?`,
  params,
  setup: (env) => { const h = shuffleHist(env); return { phase: 0, hist: h.heights, spread: h.spread, pShuffle: h.pShuffle }; },
  steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
