/**
 * Lekcja 8.C0 — Pary kontra grupy. Te same dane 12 graczy liczone testem grup (Welch) i testem na różnicach w parach.
 * Stan: faza (liczba wykonanych kroków) i pozycja suwaka korelacji (krok 6; krok 7 pokazuje świat z korelacją 0).
 */
import { ease, phase as phaseOf } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { sum } from '../../stats/describe';
import {
  DEFAULT_SEED_C0, FIXED, N, POST, POWER_OFFLINE, POWER_SIM, PRE, RHO_SHOWN, RHO_STEPS, STREAM_LAYOUT, postWithRho, shown, statsAtRho,
} from './model';
import {
  STEP_LAYOUT, changeText, compareTable, levelsFor, pText, pairScene, rhoText, sdDiffText, covText, sdText, seText, tText, varText, type PairPicture,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  rho: number;
  /** Poziomy klocków rzędu „przed” w pionie (z ziarna). */
  levelsPre: readonly number[];
}

export const STEP_ORDER = ['dane', 'grupy', 'nitki', 'roznica', 'test', 'dlaczego', 'kiedy', 'odpowiedz'] as const;
type StepId = (typeof STEP_ORDER)[number];
const stepNo = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
const reached = (s: State, id: StepId): boolean => s.phase >= stepNo(id);

export const PREDICT_THREADS = '8.C0-p-nitki';
const FX = shown(FIXED);
const POWER_TEXT = (x: number): string => (x >= 0.01 ? fmtPct(x) : fmtPct(x, 1));

const setup = (env: Env): State => ({ phase: 0, rho: RHO_SHOWN, levelsPre: levelsFor(env.rng(STREAM_LAYOUT), STEP_LAYOUT, PRE, POST, FIXED.diffs).levelsPre });

function stepRho(env: Env): number {
  const v = Number(env.params.rho);
  return RHO_STEPS.some((r) => Math.abs(r - v) < 1e-9) ? v : RHO_SHOWN;
}

function picture(s: State, env: Env, over: Partial<PairPicture> = {}): SceneSpec {
  const post = postWithRho(s.rho);
  const st = statsAtRho(s.rho);
  const sh = shown(st);
  const lv = levelsFor(env.rng(STREAM_LAYOUT), STEP_LAYOUT, PRE, post, st.diffs);
  const cell = (se: number, t: number, p: number): { change: number; se: number; t: number; p: number } => ({ change: sh.change, se, t, p });
  const table = reached(s, 'grupy') ? compareTable(cell(sh.seGroups, sh.tGroups, st.pGroups), reached(s, 'test') ? cell(sh.sePairs, sh.tPairs, st.pPairs) : null) : undefined;
  const caption = s.rho !== RHO_SHOWN
    ? `Świat z korelacją przed–po ${fmtNum(s.rho, 3)}: te same średnie i odchylenia grup, inne pary.`
    : reached(s, 'roznica')
      ? 'Górne rzędy: czasy graczy. Dolny pas: różnice w parach w tej samej skali (1 ms = ta sama długość).'
      : reached(s, 'nitki')
        ? 'Nitka łączy klocki tego samego gracza: w lewo — czas spadł, w prawo — wzrósł.'
        : 'Każdy klocek to jeden gracz: u góry przed buildem, niżej po.';
  return pairScene({
    pre: PRE, post, ...lv, levelsPre: s.levelsPre, means: reached(s, 'dane') ? 1 : 0, grow: 1, threads: reached(s, 'nitki') ? 1 : 0, diffs: reached(s, 'roznica') ? 1 : 0,
    layout: STEP_LAYOUT, ...(table ? { table } : {}), caption, ...over,
  });
}
const view = (s: State, env: Env): SceneSpec => picture(s, env);

// ───────────────────────────── wzory ─────────────────────────────

const t = (label: string, value: number, text: string, tag?: string): { label: string; value: number; text: string; tag?: string } => ({ label, value, text, ...(tag ? { tag } : {}) });

function changeFormula(): LiveFormula {
  return {
    result: t('zmiana średniej', FX.change, changeText(FX.change), 'zmiana'),
    expr: [t('średnia po', FIXED.meanPost, fmtFixed(FIXED.meanPost, 1), 'po'), '−', t('średnia przed', FIXED.meanPre, fmtFixed(FIXED.meanPre, 1), 'przed')],
  };
}
function groupsFormulas(s: State): LiveFormula[] {
  const sh = shown(statsAtRho(s.rho));
  return [
    {
      result: t('szum grup (błąd standardowy różnicy)', sh.seGroups, seText(sh.seGroups), 'szum-grupy'),
      expr: ['pierwiastek z (', t('wariancja przed', sh.varPre, varText(sh.varPre)), '/', t('liczba graczy', N, fmtInt(N)), '+', t('wariancja po', sh.varPost, varText(sh.varPost)), '/', t('liczba graczy', N, fmtInt(N)), ')'],
    },
    { result: t('t grup', sh.tGroups, tText(sh.tGroups), 't-grupy'), expr: [t('zmiana średniej', sh.change, changeText(sh.change)), '/', t('szum grup', sh.seGroups, seText(sh.seGroups))] },
  ];
}
function pairsFormulas(s: State): LiveFormula[] {
  const sh = shown(statsAtRho(s.rho));
  return [
    {
      result: t('szum par (błąd standardowy średniej różnic)', sh.sePairs, seText(sh.sePairs), 'szum-pary'),
      expr: [t('odchylenie różnic', sh.sdDiff, sdDiffText(sh.sdDiff)), '/', t('pierwiastek z liczby graczy', Math.sqrt(N), fmtFixed(Math.sqrt(N), 3))],
    },
    { result: t('t par', sh.tPairs, tText(sh.tPairs), 't-pary'), expr: [t('średnia różnic', sh.change, changeText(sh.change)), '/', t('szum par', sh.sePairs, seText(sh.sePairs))] },
  ];
}
function varianceFormula(s: State): LiveFormula {
  const sh = shown(statsAtRho(s.rho));
  return {
    result: t('wariancja różnicy', sh.varDiff, fmtFixed(sh.varDiff, 3), 'roznice'),
    expr: [t('wariancja przed', sh.varPre, varText(sh.varPre), 'przed'), '+', t('wariancja po', sh.varPost, varText(sh.varPost), 'po'), '− 2 ×', t('kowariancja przed–po', sh.cov, covText(sh.cov))],
    note: 'Odchylenie różnic to pierwiastek z wariancji różnicy.',
  };
}

// ───────────────────────────── predykcja ─────────────────────────────

const predictThreads: PredictTask = {
  kind: 'predykcja', id: PREDICT_THREADS, title: 'ile nitek w lewo',
  prompt: 'Za chwilę połączymy nitką klocki tego samego gracza. **Ile nitek pójdzie w lewo (czas klatki spadł)?**',
  input: { type: 'choice', options: [{ id: 'polowa', text: 'mniej więcej połowa' }, { id: 'prawie', text: 'prawie wszystkie' }, { id: 'nie-wiadomo', text: 'nie da się przewidzieć' }] },
  hints: [
    'Pomyśl, co sprawia, że rzędy zachodzą na siebie.',
    'Gracze różnią się sprzętem o kilka ms, a średnia zmieniła się o mniej niż 1 ms. Czy sprzęt gracza zmienia się między tygodniami?',
    'Szybki gracz zostaje szybki: jego klocek „po” leży tuż obok jego klocka „przed”. Wspólne przesunięcie o kilka dziesiątych ms widać więc u większości graczy.',
  ],
  explanation: 'Nakładanie się rzędów wynika z różnic między graczami. Nitka porównuje gracza z nim samym, więc wspólne przesunięcie widać u większości.',
  reveal: (answer) => {
    const st = FIXED;
    const truthText = `w lewo ${st.down} z ${st.n} nitek`;
    if (answer === 'prawie') return { truthText, verdict: 'trafione', comment: 'Tak. Rzędy zachodzą na siebie przez różnice sprzętu, a zmiana u każdego gracza idzie zwykle w tę samą stronę.' };
    if (answer === 'polowa') return { truthText, verdict: 'daleko', comment: 'Kusi, bo rzędy się nakładają i zmiany wyglądają na losowe. Ale nakładanie mówi o różnicach między graczami, nie o zmianie u każdego z nich.' };
    return { truthText, verdict: 'daleko', comment: 'Da się: szybki gracz zostaje szybki, więc jego „po” leży obok jego „przed”, a wspólne przesunięcie widać u większości nitek.' };
  },
  samples: { correct: 'prawie', wrong: 'polowa' },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'dane', title: 'Pytanie i dane',
    what: `Górny rząd to ${fmtInt(N)} graczy przed buildem 1.5 (niebieskie klocki), dolny — ci sami gracze po (pomarańczowe). Klocek to średni czas klatki jednego gracza z jego sesji w danym tygodniu. Kreski pokazują średnie rzędów: zmiana średniej = średnia po − średnia przed = ${fmtFixed(FIXED.meanPost, 1)} − ${fmtFixed(FIXED.meanPre, 1)} = ${changeText(FX.change)} ms. Rozrzut każdego rzędu to ok. ${fmtInt(Math.round(FIXED.sdPre))} ms: [[odchylenie standardowe]] (standard deviation, liczone przez (liczba graczy − 1)) przed ${sdText(FIXED.sdPre)} ms, po ${sdText(FIXED.sdPost)} ms.`,
    why: `Zmiana jest mała w porównaniu z różnicami między graczami: najszybszy gracz ma przed buildem ${fmtFixed(Math.min(...PRE), 1)} ms, najwolniejszy ${fmtFixed(Math.max(...PRE), 1)} ms. Od tych różnic zależy, czy zmianę w ogóle zobaczymy.`,
    formulas: () => [changeFormula()],
    apply: (s) => ({ ...s, phase: stepNo('dane') }),
  },
  {
    id: 'grupy', title: 'Rachunek grup (test Welcha)',
    what: `Liczymy jak dla dwóch niezależnych grup: [[test t Welcha]] (Welch's t-test, zob. 8.B3). [[błąd standardowy różnicy]] (standard error of the difference) = pierwiastek z (wariancja przed / liczba graczy + wariancja po / liczba graczy) = pierwiastek z (${varText(FX.varPre)} / ${fmtInt(N)} + ${varText(FX.varPost)} / ${fmtInt(N)}) = ${seText(FX.seGroups)} ms. Dalej t = zmiana średniej / błąd standardowy różnicy (szum) = ${changeText(FX.change)} / ${seText(FX.seGroups)} = ${tText(FX.tGroups)} i [[wartość p]] (p-value) = ${pText(FIXED.pGroups)}. Wynik trafia do kolumny „grupy” w tabeli.`,
    why: `Szum testu grup to cały rozrzut graczy, od słabego do mocnego sprzętu. Sygnał ${changeText(FX.change)} ms ginie w szumie ${seText(FX.seGroups)} ms.`,
    formulas: (s) => groupsFormulas(s),
    apply: (s) => ({ ...s, phase: stepNo('grupy') }),
  },
  {
    id: 'nitki', title: 'Nitki: każdy gracz ze sobą', predict: predictThreads,
    what: `Łączymy nitką klocki tego samego gracza: „przed” u góry, „po” na dole. Nitka w kolorze osi idzie w lewo (czas spadł), wyróżniona idzie w prawo (czas wzrósł). W lewo ${verbFor(FIXED.down, 'idzie', 'idą', 'idzie')} ${FIXED.down} z ${FIXED.n} nitek, w prawo ${verbFor(FIXED.up, 'idzie', 'idą', 'idzie')} ${FIXED.up}. Takie dane to [[dane sparowane]] (paired data): te same jednostki (gracze, strefy, maszyny) zmierzone w dwóch warunkach. Każdy pomiar „po” ma swojego „przed”.`,
    why: 'Nakładanie się rzędów nie mówi nic o tym, co stało się z każdym graczem. Rzędy zachodzą na siebie przez różnice sprzętu, a nitka pokazuje zmianę u jednego gracza.',
    apply: (s) => ({ ...s, phase: stepNo('nitki') }),
    animate: {
      duration: 2, lead: 'Łączymy klocki tego samego gracza.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env) : picture(next, env, { grow: ease(tt) })),
    },
  },
  {
    id: 'roznica', title: 'Różnica w parze',
    what: `Nitki zsuwają się do dolnego pasa i stają się klockami. Każdy klocek to [[różnica w parze]] (within-pair difference): różnica w parze = czas po − czas przed, np. gracz 1: ${fmtFixed(POST[0], 1)} − ${fmtFixed(PRE[0], 1)} = ${changeText(POST[0] - PRE[0])} ms. Średnia różnic wynosi ${changeText(FX.change)} ms, tyle samo co zmiana średniej. Ale odchylenie różnic to tylko ${sdDiffText(FX.sdDiff)} ms zamiast ok. ${fmtInt(Math.round(FIXED.sdPre))} ms w rzędach. Pas różnic ma tę samą skalę co górna oś.`,
    why: 'Każdy gracz jest porównywany sam ze sobą, więc jego sprzęt odpada z rachunku. Zostaje zmiana i drobne wahania z tygodnia na tydzień.',
    formulas: () => [
      { result: t('różnica w parze gracza 1', POST[0] - PRE[0], changeText(POST[0] - PRE[0]), 'roznice'), expr: [t('czas po', POST[0], fmtFixed(POST[0], 1), 'po'), '−', t('czas przed', PRE[0], fmtFixed(PRE[0], 1), 'przed')] },
      { result: t('średnia różnic', FX.change, changeText(FX.change), 'srednia-roznic'), expr: [t('suma różnic', sum(FIXED.diffs), changeText(sum(FIXED.diffs))), '/', t('liczba graczy', N, fmtInt(N))] },
    ],
    apply: (s) => ({ ...s, phase: stepNo('roznica') }),
    animate: {
      duration: 2.5, lead: 'Każda nitka zsuwa się do dolnego pasa.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env) : picture(next, env, { slide: ease(phaseOf(tt, 0, 0.85)), diffs: phaseOf(tt, 0.7, 1) })),
    },
  },
  {
    id: 'test', title: 'Test na różnicach',
    what: `Różnice to jedna próba ${fmtInt(N)} liczb. Pytamy, czy ich średnia różni się od 0: to [[test t]] dla jednej próby (zob. 8.A2) z wartością odniesienia 0. Szum par = odchylenie różnic / pierwiastek z liczby graczy = ${sdDiffText(FX.sdDiff)} / ${fmtFixed(Math.sqrt(N), 3)} = ${seText(FX.sePairs)} ms. Dalej t = ${changeText(FX.change)} / ${seText(FX.sePairs)} = ${tText(FX.tPairs)}, ${fmtInt(N - 1)} [[stopnie swobody|stopni swobody]] (degrees of freedom), p = ${pText(FIXED.pPairs)}. Wynik trafia do kolumny „pary”.`,
    why: `Ten sam sygnał ${changeText(FX.change)} ms, a szum ${krotnie(FX.seGroups / FX.sePairs)} mniejszy: ${seText(FX.sePairs)} zamiast ${seText(FX.seGroups)} ms. Pełną kartę tego testu pokazuje 8.C1.`,
    formulas: (s) => pairsFormulas(s),
    apply: (s) => ({ ...s, phase: stepNo('test') }),
  },
  {
    id: 'dlaczego', title: 'Dlaczego szum zniknął', controls: ['rho'],
    what: (s) => {
      const st = statsAtRho(s.rho), sh = shown(st);
      const base = `Wzór na wariancję różnicy dwóch zależnych wielkości (zob. 2.10): wariancja różnicy = wariancja przed + wariancja po − 2 × kowariancja przed–po = ${varText(sh.varPre)} + ${varText(sh.varPost)} − 2 × ${covText(sh.cov)} = ${fmtFixed(sh.varDiff, 3)}. Odchylenie różnic to pierwiastek z wariancji różnicy.`;
      const real = `W prawdziwych danych [[korelacja]] (correlation) przed–po wynosi ${rhoText(FIXED.r)}, a [[kowariancja]] (covariance) ${varText(FX.cov)}: szybki gracz jest szybki w obu tygodniach. Takie stałe różnice między graczami (sprzęt, styl gry) to [[zmienność między jednostkami]] (between-unit variability). Są w obu pomiarach i znoszą się w różnicy.`;
      const slider = s.rho === RHO_SHOWN
        ? 'Suwak „korelacja przed–po” buduje dane o tych samych średnich i odchyleniach grup, ale o słabszym związku przed–po.'
        : `Suwak ustawia teraz korelację ${fmtNum(s.rho, 3)}: odchylenie różnic ${sdDiffText(sh.sdDiff)} ms, p par = ${pText(st.pPairs)}, a p grup wciąż ${pText(st.pGroups)}.`;
      return `${base}\n\n${real}\n\n${slider}`;
    },
    why: 'Pary pomagają dokładnie tyle, ile jednostki są „same do siebie podobne”. Im wyższa korelacja przed–po, tym większa część rozrzutu znosi się w różnicy.',
    formulas: (s) => [varianceFormula(s), ...pairsFormulas(s)],
    apply: (s, env) => ({ ...s, phase: stepNo('dlaczego'), rho: stepRho(env) }),
  },
  {
    id: 'kiedy', title: 'Kiedy pary nie pomagają',
    what: () => {
      const st = statsAtRho(0), sh = shown(st);
      return `Na scenie świat z korelacją 0: te same średnie i odchylenia grup, ale czas „po” nie zależy od czasu „przed”. Odchylenie różnic = pierwiastek z (wariancja przed + wariancja po) = pierwiastek z (${varText(sh.varPre)} + ${varText(sh.varPost)}) = ${sdDiffText(sh.sdDiff)} ms. Szum par wynosi więc ${seText(sh.sePairs)} ms — tyle, ile szum grup (${seText(sh.seGroups)} ms). Para ma za to mniej stopni swobody: ${fmtInt(N - 1)} zamiast ok. ${fmtInt(Math.round(FIXED.dfGroups))}. Wynik: p par = ${pText(st.pPairs)}, p grup = ${pText(st.pGroups)}.\n\nWynik dużej symulacji (${fmtInt(POWER_SIM.worlds)} światów po ${fmtInt(POWER_SIM.units)} graczy, rozrzut graczy ${fmtInt(POWER_SIM.sdUnits)} ms, zmiana ${changeText(POWER_SIM.change)} ms): [[moc testu]] (power) par / grup: ${POWER_OFFLINE.map((w) => `przy korelacji ${fmtNum(w.rho)} — ${POWER_TEXT(w.pairs)} / ${POWER_TEXT(w.groups)}`).join(', ')}. Test grup przy dodatniej korelacji jest za ostrożny: liczy szum, który w różnicy się znosi.`;
    },
    why: 'Parowanie to narzędzie na zmienność między jednostkami, nie magia. Gdy jednostki nie są do siebie podobne w czasie, para nie zmniejsza szumu, a kosztuje stopnie swobody.',
    formulas: (s) => pairsFormulas({ ...s, rho: 0 }),
    apply: (s) => ({ ...s, phase: stepNo('kiedy'), rho: 0 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Dane są sparowane, więc właściwy jest test na różnicach: zmiana ${changeText(FX.change)} ms na gracza, p = ${pText(FIXED.pPairs)}. Test grup nie był błędny w rachunku. Odpowiadał na inne pytanie (czy dwie niezależne grupy graczy się różnią) i niósł niepotrzebny szum ${seText(FX.seGroups)} ms.\n\nOstrzeżenie: para usuwa różnice **między graczami**, nie zmiany **w czasie**, które dotknęły wszystkich. Nowy sterownik w tym samym tygodniu dałby identyczny obraz (zob. 11.4). Oddzielić build od takich zmian pomaga dopiero grupa porównawcza (zob. 11.8).`,
    why: 'Wybór rachunku wynika z budowy danych (te same jednostki zmierzone dwa razy), a nie z tego, który rachunek daje mniejsze p.',
    formulas: (s) => pairsFormulas(s),
    apply: (s) => ({ ...s, phase: stepNo('odpowiedz'), rho: RHO_SHOWN }),
  },
];

const lesson: Lesson<State> = {
  id: '8.C0',
  title: 'Ci sami gracze przed i po — dlaczego test grup nic nie widzi?',
  part: 8,
  level: 'rdzeń',
  requires: ['7.1'],
  defaultSeed: DEFAULT_SEED_C0,
  question: `${fmtInt(N)} stałych graczy Areny grało w tygodniu przed buildem 1.5 i w tygodniu po. Dla każdego mamy średni czas klatki z jego sesji w obu tygodniach. Średnia grupy spadła z ${fmtFixed(FIXED.meanPre, 1)} do ${fmtFixed(FIXED.meanPost, 1)} ms (${changeText(FX.change)} ms), ale gracze różnią się sprzętem: przed buildem od ${fmtFixed(Math.min(...PRE), 1)} do ${fmtFixed(Math.max(...PRE), 1)} ms. Test Welcha z 8.B3 daje p = ${pText(FIXED.pGroups)} — „nic”. A przecież każdy z tych graczy ma swoje „przed” i swoje „po”. Który rachunek jest właściwy dla tych danych?`,
  params: [
    { id: 'rho', label: 'korelacja przed–po', kind: 'slider', default: RHO_SHOWN, values: RHO_STEPS, min: 0, max: RHO_SHOWN, format: (v) => fmtNum(v, 3), help: `Dane o tych samych średnich i odchyleniach grup; ${rhoText(RHO_SHOWN)} to prawdziwe dane.` },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};

export default lesson;
