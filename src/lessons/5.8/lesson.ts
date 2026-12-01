/**
 * Lekcja 5.8 — Próbkowanie grupowe i wielostopniowe.
 * Stan: faza, jedno badanie (20 sesji × 500 próbek; udziały, liczby w Arenie, pokazane próbki) i wyniki
 * 1 000 powtórzeń badania (krok 3). Liczby pochodne (udział, błędy, efekt) liczone w locie z modelu.
 */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DEFAULT_SEED_58, DEFAULT_SPLIT, ICC, INTERVAL_S, MINUTES, PER_SESSION, P_ARENA, REPS, SESSIONS, SPLITS, STREAM_SIM, TOTAL,
  correctedSe, deffOf, drawStudy, effOf, iccFromCounts, naiveSePts, repeatStudy, round, sampleVariance, sdSample, shareVariance,
  spreadVerdict, stepNo, threeSessions, type Study,
} from './model';
import { fmtPts, sessionsTable, stationScene, type HistOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  study: Study;
  sims: number[];
}

const setup = (env: Env): State => ({ phase: 0, study: drawStudy(env), sims: [] });

// ── liczby pochodne ──
const totalIn = (s: State): number => s.study.counts.reduce((a, b) => a + b, 0);
const pHat = (s: State): number => totalIn(s) / TOTAL;
const naive = (s: State): number => naiveSePts(pHat(s), TOTAL);
const DEFF = deffOf(PER_SESSION);
const corrected = (s: State, deff: number = DEFF): number => correctedSe(naive(s), deff);
const simSd = (s: State): number => sdSample(s.sims);
const pctText = (s: State): string => fmtPct(pHat(s), 1);
const selSplit = (env: Env): number => Number(env.params.podzial ?? DEFAULT_SPLIT);
const flat = (env: Env): boolean => env.params.splaszcz === true;

// ── tabela podziałów budżetu (krok 7) ──
function splitsTable(s: State, env: Env): OverlaySpec {
  const sel = selSplit(env);
  return {
    kind: 'table', id: 'sesje', title: `Ten sam budżet ${fmtInt(TOTAL)} próbek`, columns: ['efekt schematu', 'efektywnie', 'prawdziwy błąd'], placement: 'corner',
    rows: SPLITS.map((S) => {
      const m = TOTAL / S;
      const d = deffOf(m);
      const strong = S === sel;
      return { header: `${fmtInt(S)} × ${fmtInt(m)}`, cells: [
        { text: fmtFixed(d, 1), strong, tag: strong ? 'podzial' : undefined },
        { text: fmtFixed(effOf(TOTAL, m), 1), strong, tag: strong ? 'podzial' : undefined },
        { text: fmtFixed(correctedSe(naive(s), d), 2), strong, tag: strong ? 'podzial' : undefined },
      ] };
    }),
  };
}

function histOf(s: State, phase: number, count?: number): HistOpts | undefined {
  if (phase < 3) return undefined;
  const c = pHat(s) * 100;
  const k = phase >= 8 ? 2 : 1;
  const bands: HistOpts['bands'] = phase >= 5
    ? [
      { id: 'prawdziwy', center: c, half: k * corrected(s), color: 'accent', tag: 'prawdziwy' },
      { id: 'naiwny', center: c, half: k * naive(s), color: 'blueSoft', tag: 'naiwny' },
    ]
    : undefined;
  const label = count !== undefined ? 'powtórzenia badania' : `typowy rozrzut: ${fmtPts(simSd(s), 2)}`;
  return { results: s.sims, count, bands, label };
}

const CAPTIONS: string[] = [
  'Stacja z góry. Arena ma obwódkę. Dane jeszcze nie leżą na scenie.',
  'Każde piętro to jedna sesja; widać co piątą próbkę.',
  'Kolega liczy każdą kulkę jako osobną obserwację.',
  'W głębi: wyniki powtórzeń badania. Przerywana linia — prawdziwy udział w modelu.',
  'Trzy smugi: próbki jednej sesji mają prawie jeden kolor.',
  'Pasy wokół wyniku: ± jeden błąd — wąski naiwny, szeroki prawdziwy.',
  'Szeroki pas pasuje do histogramu, wąski — nie.',
  'Tabela w rogu: ten sam budżet w czterech podziałach.',
  'Pasy ± dwa błędy: wąski naiwny, szeroki prawdziwy.',
];

function sceneAt(s: State, env: Env, opts: { phase?: number; appear?: number; count?: number } = {}): SceneSpec {
  const phase = opts.phase ?? s.phase;
  const showData = phase >= 1;
  const three = threeSessions(s.study.counts, s.study.m);
  const pctOf = (i: number): string => `sesja ${i + 1} — ${fmtPct(s.study.counts[i] / s.study.m, 1)}`;
  const caption = phase === 4 ? `Trzy smugi: ${pctOf(three.high)}, ${pctOf(three.low)}, ${pctOf(three.half)} próbek w Arenie. Próbki jednej sesji mają prawie jeden kolor.` : CAPTIONS[phase];
  const table = !showData || (opts.appear !== undefined && opts.appear < 1) ? undefined : phase === 7 ? splitsTable(s, env) : sessionsTable(s.study, pctText(s));
  return stationScene({
    study: showData ? s.study : null,
    flat: flat(env),
    appear: opts.appear,
    hist: histOf(s, phase, opts.count),
    table,
    emphasize: phase === 4 ? [`s${three.high}`, `s${three.low}`, `s${three.half}`] : undefined,
    caption,
  });
}
const view = (s: State, env: Env): SceneSpec => sceneAt(s, env);

// ── wzory ──
const T = { pts: (label: string, v: number, d: number, tag?: string) => ({ label, value: v, text: fmtFixed(v, d), tag }) };

export function shareFormula(s: State): LiveFormula {
  return { result: { label: 'udział w Arenie', value: pHat(s), text: pctText(s), tag: 'w-arenie' },
    expr: [{ label: 'próbki w Arenie', value: totalIn(s), text: fmtInt(totalIn(s)), tag: 'w-arenie' }, '/', { label: 'wszystkie próbki', value: TOTAL, text: fmtInt(TOTAL) }] };
}
export function naiveFormula(s: State): LiveFormula {
  const p = pHat(s);
  return { result: T.pts('błąd naiwny [punkty procentowe]', naive(s), 3, 'naiwny'),
    expr: ['√(', T.pts('udział', p, 3), '×', T.pts('(1 − udział)', 1 - p, 3), '/', { label: 'liczba próbek', value: TOTAL, text: fmtInt(TOTAL) }, ') × 100'] };
}
function iccFormula(s: State): LiveFormula {
  const measured = iccFromCounts(s.study.counts, s.study.m);
  return { result: T.pts('korelacja wewnątrzgrupowa', ICC, 2),
    expr: [T.pts('wariancja udziałów między sesjami', shareVariance(), 3), '/', T.pts('wariancja pojedynczej próbki', sampleVariance(), 2)],
    note: `Obie wariancje wynikają z modelu (wariancja próbki = ${fmtNum(P_ARENA, 1)} × ${fmtNum(1 - P_ARENA, 1)} = ${fmtNum(sampleVariance(), 2)}). Zmierzona z tych ${fmtInt(SESSIONS)} sesji w tym losowaniu: ${measured === null ? '—' : fmtFixed(measured, 2)}.` };
}
function deffFormula(m: number): LiveFormula {
  return { result: T.pts('efekt schematu', deffOf(m), 1, 'efekt'),
    expr: ['1 + (', { label: 'próbek w sesji', value: m, text: fmtInt(m) }, '− 1) ×', T.pts('korelacja wewnątrzgrupowa', ICC, 1)] };
}
function correctedFormula(s: State, deff: number): LiveFormula {
  return { result: T.pts('prawdziwy błąd [punkty procentowe]', corrected(s, deff), 2, 'prawdziwy'),
    expr: [T.pts('błąd naiwny', round(naive(s), 3), 3, 'naiwny'), '×', T.pts('pierwiastek z efektu schematu', round(Math.sqrt(deff), 3), 3, 'efekt')],
    note: 'Uwaga: sąsiednie w czasie próbki są do siebie jeszcze bardziej podobne niż dowolne dwie z sesji — tę zależność w czasie pomijamy (lekcja 10.2).' };
}
function effFormula(m: number): LiveFormula {
  return { result: T.pts('efektywna liczebność', effOf(TOTAL, m), 1, 'efektywna'),
    expr: [{ label: 'liczba próbek', value: TOTAL, text: fmtInt(TOTAL) }, '/', T.pts('efekt schematu', deffOf(m), 1, 'efekt')] };
}

// ── predykcja kroku 3 ──
export const PREDICT_SPREAD = '5.8-p-rozrzut';
const DEFAULT_STATE: State = (() => {
  const env = makeEnv(DEFAULT_SEED_58, {});
  return { phase: 3, study: drawStudy(env), sims: repeatStudy(env.rng(STREAM_SIM), REPS) };
})();
const NAIVE_MODEL = naiveSePts(P_ARENA, TOTAL);
/** Komentarz do odpowiedzi „daleko” w kroku 3 — osobno dla trzech pomyłek. */
export function farComment(guess: number, sd: number, naiveSe: number): string {
  if (Math.abs(guess - naiveSe) < Math.abs(guess - sd)) {
    return `To bliżej błędu naiwnego (${fmtFixed(naiveSe, 3)}) niż wyniku. Błąd naiwny zakłada, że każda z ${fmtInt(TOTAL)} próbek jest osobną obserwacją. Próbki jednej sesji powtarzają się nawzajem, więc ${fmtInt(TOTAL)} wierszy to dużo mniej niż ${fmtInt(TOTAL)} obserwacji.`;
  }
  if (guess > sd) return `Za dużo. Gdyby liczyły się tylko sesje, błąd wyniósłby ok. ${fmtPts(naiveSePts(P_ARENA, SESSIONS), 1)}. Próbki w środku sesji też coś wnoszą, więc prawdziwy rozrzut jest mniejszy.`;
  return 'Za mało, choć kierunek dobry: rozrzut jest dużo większy niż naiwny.';
}
const predictSpread: PredictTask = {
  kind: 'predykcja', id: PREDICT_SPREAD, title: 'rozrzut powtórzeń',
  prompt: `Powtarzamy całe badanie ${fmtInt(REPS)} razy, za każdym razem z nowymi ${fmtInt(SESSIONS)} sesjami po ${fmtInt(PER_SESSION)} próbek. **Jaki będzie typowy rozrzut wyniku** w punktach procentowych?`,
  input: { type: 'slider', min: 0, max: 10, step: 0.1, format: (v) => fmtPts(v, 1) },
  hints: [
    'Pomyśl, ile różnych sesji naprawdę widzisz w tych danych.',
    `Gdyby liczyły się tylko sesje, błąd byłby jak dla ${fmtInt(SESSIONS)} obserwacji: pierwiastek z (${fmtNum(P_ARENA, 1)} × ${fmtNum(1 - P_ARENA, 1)} / ${fmtInt(SESSIONS)}) × 100, czyli ok. ${fmtNum(naiveSePts(P_ARENA, SESSIONS), 0)} punktów procentowych. Prawda leży między tym a błędem naiwnym.`,
    `Rachunek, który wyjaśni krok ${stepNo('efekt')}: ${fmtFixed(NAIVE_MODEL, 3)} × pierwiastek z (1 + ${fmtInt(PER_SESSION - 1)} × ${fmtNum(ICC, 1)}) = ${fmtFixed(NAIVE_MODEL, 3)} × ${fmtFixed(Math.sqrt(DEFF), 3)}, czyli ok. ${fmtFixed(correctedSe(NAIVE_MODEL, DEFF), 1)} punktu procentowego.`,
  ],
  explanation: `Rozrzut powtórzeń jest około ${krotnie(Math.sqrt(DEFF), 0)} większy niż błąd naiwny, bo próbki jednej sesji są do siebie podobne. Skąd dokładnie ten mnożnik — kroki ${stepNo('podobne')}–${stepNo('efekt')}.`,
  reveal: (answer, state) => {
    const s = state as State;
    const sd = simSd(s);
    const verdict = spreadVerdict(Number(answer), sd, naive(s));
    const comment = verdict === 'trafione'
      ? `Dobrze. Wzór z kroku ${stepNo('efekt')} daje ${fmtFixed(corrected(s), 2)} — symulacja i rachunek dają podobny rozrzut.`
      : verdict === 'blisko'
        ? `Kierunek dobry — rozrzut jest dużo większy niż błąd naiwny. Dokładną liczbę da efekt schematu w kroku ${stepNo('efekt')}.`
        : farComment(Number(answer), sd, naive(s));
    return { truthText: fmtPts(sd, 2), verdict, comment };
  },
  samples: { correct: Math.round(simSd(DEFAULT_STATE) * 10) / 10, wrong: 0.5 },
};

// ── kroki ──
const phaseTo = (phase: number) => (s: State): State => ({ ...s, phase });
const CONTROLS = ['splaszcz'];

const steps: Array<Step<State>> = [
  {
    id: 'stopnie', title: 'Dwa stopnie losowania', controls: CONTROLS,
    what: `Najpierw losujemy ${fmtCount(SESSIONS, 'sesję', 'sesje', 'sesji')} — każda dostaje na scenie własne piętro. Potem z każdej bierzemy ${fmtInt(PER_SESSION)} próbek pozycji (co ${fmtNum(INTERVAL_S, 1)} s przez ${fmtInt(MINUTES)} minut), razem ${fmtInt(TOTAL)}. Losowanie całych grup to [[próbkowanie grupowe]] (cluster sampling). Gdy z wylosowanych grup bierzemy dopiero elementy, to [[próbkowanie wielostopniowe]] (multistage sampling): najpierw sesje, potem próbki.`,
    why: 'Tak wygląda każda tabela pozycji: wiersze przychodzą paczkami z sesji. [[jednostka losowania|Jednostką losowania]] jest sesja, a próbka to tylko wiersz w jej środku.',
    apply: phaseTo(1),
    animate: { duration: 2.5, lead: 'Losujemy sesje; każda wnosi paczkę próbek.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(next, env, { appear: t })) },
  },
  {
    id: 'kolega', title: 'Liczymy jak kolega', controls: CONTROLS,
    what: (s) => `Liczymy jak kolega. Udział w Arenie = ${fmtInt(totalIn(s))} / ${fmtInt(TOTAL)} = ${pctText(s)}. Błąd naiwny = pierwiastek z (${fmtFixed(pHat(s), 3)} × ${fmtFixed(1 - pHat(s), 3)} / ${fmtInt(TOTAL)}) × 100 = ${fmtPts(naive(s), 3)}.`,
    why: 'Ten wzór zakłada, że każda z próbek to osobna, niezależna obserwacja — jak w [[prosta próba losowa|prostej próbie losowej]]. To punkt wyjścia; sprawdzimy go, powtarzając całe badanie.',
    formulas: (s) => [shareFormula(s), naiveFormula(s)],
    apply: phaseTo(2),
  },
  {
    id: 'symulacja', title: 'Symulacja prawdy', controls: CONTROLS, predict: predictSpread,
    what: (s) => `Powtarzamy całe badanie ${fmtInt(REPS)} razy: za każdym razem nowe ${fmtInt(SESSIONS)} sesji po ${fmtInt(PER_SESSION)} próbek. Histogram w głębi sceny zbiera wyniki. Ich typowy rozrzut (odchylenie przez (liczba powtórzeń − 1)) w tym losowaniu: ${fmtPts(simSd(s), 2)}. Przerywana linia to prawdziwy udział w modelu: ${fmtPct(P_ARENA)}.`,
    why: (s) => `Rozrzut powtórzeń to dokładnie to, co [[błąd standardowy]] ma przewidzieć. Wyszedł ${krotnie(simSd(s) / naive(s))} większy niż błąd naiwny ${fmtFixed(naive(s), 3)} — naiwny rachunek kłamie. Skąd ta różnica, pokażą następne kroki.`,
    apply: (s, env) => ({ ...s, phase: 3, sims: repeatStudy(env.rng(STREAM_SIM), REPS) }),
    animate: { duration: 3, lead: 'Powtarzamy badanie: nowe sesje, nowe próbki, nowy wynik.', frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(next, env, { count: Math.ceil(t * REPS) })) },
  },
  {
    id: 'podobne', title: 'Próbki jednej sesji są podobne', controls: CONTROLS,
    what: (s) => {
      const t = threeSessions(s.study.counts, s.study.m);
      const p = (i: number): string => fmtPct(s.study.counts[i] / s.study.m, 1);
      return `Trzy wyróżnione smugi: sesja ${t.high + 1} ma ${p(t.high)} próbek w Arenie, sesja ${t.low + 1} — ${p(t.low)}, sesja ${t.half + 1} — ${p(t.half)}. Próbki jednej sesji mówią prawie to samo: gdzie w tej sesji lubi przebywać awatar. Miarą tego podobieństwa jest [[korelacja wewnątrzgrupowa]] (intraclass correlation): korelacja wewnątrzgrupowa = wariancja udziałów między sesjami / wariancja pojedynczej próbki = ${fmtNum(shareVariance(), 3)} / ${fmtNum(sampleVariance(), 2)} = ${fmtFixed(ICC, 2)}.`;
    },
    why: `Korelacja ${fmtFixed(ICC, 2)} znaczy, że ${fmtPct(ICC)} [[wariancja|wariancji]] próbek to różnice między sesjami. Kolejna próbka z tej samej sesji w dużej części powtarza to, co mówią poprzednie — wnosi mniej niż próbka z nowej sesji.`,
    formulas: (s) => [iccFormula(s)],
    apply: phaseTo(4),
  },
  {
    id: 'efekt', title: 'Efekt schematu', controls: CONTROLS,
    what: (s) => `[[efekt schematu]] (design effect) mówi, ile razy wariancja wyniku przy danym schemacie jest większa (albo mniejsza) niż przy prostej próbie losowej tej samej liczebności. Przy losowaniu całych sesji zwykle większa: efekt schematu = 1 + (próbek w sesji − 1) × korelacja = 1 + ${fmtInt(PER_SESSION - 1)} × ${fmtNum(ICC, 1)} = ${fmtFixed(DEFF, 1)}. Prawdziwy błąd = błąd naiwny × pierwiastek z efektu = ${fmtFixed(naive(s), 3)} × ${fmtFixed(Math.sqrt(DEFF), 3)} = ${fmtPts(corrected(s), 2)}. Histogram z kroku ${stepNo('symulacja')} dał ${fmtFixed(simSd(s), 2)}.`,
    why: 'To mnożnik, który naprawia naiwny rachunek: wariancję mnożymy przez efekt schematu, a błąd (pierwiastek z wariancji) — przez pierwiastek z efektu.',
    formulas: (s) => [deffFormula(PER_SESSION), correctedFormula(s, DEFF)],
    apply: phaseTo(5),
  },
  {
    id: 'efektywna', title: 'Efektywna liczebność', controls: CONTROLS,
    what: `[[efektywna liczebność]] (effective sample size) = liczba próbek / efekt schematu = ${fmtInt(TOTAL)} / ${fmtFixed(DEFF, 1)} = ${fmtFixed(effOf(TOTAL, PER_SESSION), 1)}. Tyle niezależnych próbek dałoby taki sam błąd jak nasze ${fmtInt(TOTAL)}.`,
    why: `To odpowiedź na pytanie lekcji: ${fmtInt(TOTAL)} próbek z ${fmtInt(SESSIONS)} sesji niesie tyle informacji, co ok. ${fmtInt(Math.round(effOf(TOTAL, PER_SESSION)))} niezależnych. Efektywna liczebność zawsze leży między liczbą sesji (${fmtInt(SESSIONS)}) a liczbą próbek (${fmtInt(TOTAL)}).`,
    formulas: () => [effFormula(PER_SESSION)],
    apply: phaseTo(6),
  },
  {
    id: 'budzet', title: 'Inny podział budżetu', controls: ['podzial', 'splaszcz'],
    what: (s, env) => {
      const S = selSplit(env);
      const m = TOTAL / S;
      const d = deffOf(m);
      return `Ten sam budżet ${fmtInt(TOTAL)} próbek, podział ${fmtInt(S)} sesji × ${fmtInt(m)} ${m === 1 ? 'próbka' : 'próbek'}. Efekt schematu = 1 + ${fmtInt(m - 1)} × ${fmtNum(ICC, 1)} = ${fmtFixed(d, 1)}. Efektywna liczebność = ${fmtInt(TOTAL)} / ${fmtFixed(d, 1)} = ${fmtFixed(effOf(TOTAL, m), 1)}. Prawdziwy błąd = ${fmtFixed(naive(s), 3)} × ${fmtFixed(Math.sqrt(d), 3)} = ${fmtPts(correctedSe(naive(s), d), 2)}.`;
    },
    why: 'Przy tej samej liczbie wierszy więcej sesji z mniejszą liczbą próbek daje wielokrotnie więcej informacji. Przełączaj podział (suwak „Sesji × próbek w sesji”) i porównaj wiersze tabeli w rogu.',
    formulas: (s, env) => {
      const m = TOTAL / selSplit(env);
      return [deffFormula(m), effFormula(m), correctedFormula(s, deffOf(m))];
    },
    apply: phaseTo(7),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: CONTROLS,
    what: (s) => {
      const se = round(corrected(s), 2);
      const shown = round(pHat(s) * 100, 1);
      const margin = round(2 * se, 2);
      return `Wynik: ${pctText(s)} ± zasięg błędu (19 z 20), czyli 2 × ${fmtFixed(se, 2)} = ${fmtPts(margin, 2)}: od ${fmtFixed(shown - margin, 1)}% do ${fmtFixed(shown + margin, 1)}%. Kolega podałby 2 × ${fmtFixed(round(naive(s), 3), 3)} = ${fmtFixed(2 * round(naive(s), 3), 3)} — przedział ${krotnie(se / round(naive(s), 3))} za wąski.`;
    },
    why: 'Decyzja dla następnego badania: jeśli drogie są sesje (np. nagrania), a nie wiersze, bierz więcej sesji i rzadszy zapis w każdej. Rzadszy zapis ma swoje koszty dla trajektorii — o tym lekcje 5.13 i 5.14.',
    formulas: (s) => [{ result: T.pts('zasięg błędu (19 z 20) [punkty procentowe]', 2 * round(corrected(s), 2), 2, 'prawdziwy'), expr: ['2 ×', T.pts('prawdziwy błąd', round(corrected(s), 2), 2, 'prawdziwy')] }],
    apply: phaseTo(8),
  },
];

const lesson: Lesson<State> = {
  id: '5.8',
  title: `${fmtInt(TOTAL)} próbek z ${fmtInt(SESSIONS)} sesji — ile to naprawdę obserwacji?`,
  part: 5,
  level: 'rdzeń',
  requires: ['5.6'],
  defaultSeed: DEFAULT_SEED_58,
  question: (s) => `Chcesz wiedzieć, jaką część czasu awatary spędzają w Arenie. Masz ${fmtInt(TOTAL)} próbek pozycji: ${fmtInt(SESSIONS)} wylosowanych sesji, z każdej po ${fmtInt(PER_SESSION)} próbek (co ${fmtNum(INTERVAL_S, 1)} s przez ${fmtInt(MINUTES)} minut). ${fmtInt(totalIn(s))} próbek ${verbFor(totalIn(s), 'leży', 'leżą', 'leży')} w Arenie, czyli ${pctText(s)}. Kolega liczy [[błąd standardowy]] jak dla ${fmtInt(TOTAL)} niezależnych obserwacji: ±${fmtPts(naive(s), 3)}. Ile tych obserwacji jest „naprawdę” i jaki jest prawdziwy błąd?`,
  params: [
    { id: 'splaszcz', label: 'Spłaszcz piętra', help: 'Sprowadza smugi wszystkich sesji na podłogę Stacji.', kind: 'toggle', default: false },
    { id: 'podzial', label: 'Sesji × próbek w sesji', kind: 'choice', default: String(DEFAULT_SPLIT), options: SPLITS.map((S) => ({ value: String(S), label: `${fmtInt(S)} × ${fmtInt(TOTAL / S)}` })) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
