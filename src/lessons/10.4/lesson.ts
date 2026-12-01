// Lekcja 10.4 — Stacjonarność i różnicowanie: pozorna korelacja dwóch szeregów błądzących.
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import type { ActorSpec, Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { pearsonTest } from '../../stats/htest-assoc';
import {
  A_SD, ALPHA, B_SD, BAND, BIG, C_BASE, C_NOISE, C_SLOPE, DEFAULT_SEED_104, N_DAYS, OFFLINE, PAIRS, R_DIFF_TRUE, Z95, bigShareVerdict,
  drawPair, stepNo, inBand, shown, stepSimulation, summarize, type DayData, type PairStats, type SeriesInfo, type SimSummary, seriesInfo, corrOf,
} from './model';
import { BL, CAM_STEPS, HI, HI2, SC, TL, changesPanel, fmtR, histCounts, histPanel, linesPanel, mixScenes, scatterPanel } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; d: DayData; sim: PairStats | null }
const phaseOf = stepNo;
export const EXAMPLE_DAY = 50;

// ───────────── pamięć podręczna (view woła się często) ─────────────
interface Calc { da: number[]; db: number[]; dc: number[]; rL: number; pL: number; rD: number; pD: number; rLR: number; rDR: number; ia: SeriesInfo; ib: SeriesInfo }
const calcCache = new WeakMap<DayData, Calc>();
export function calcOf(d: DayData): Calc {
  let c = calcCache.get(d);
  if (!c) {
    const da = shown(d.a, 'dzien'), db = shown(d.b, 'dzien'), dc = shown(d.c, 'dzien');
    c = { da, db, dc, rL: corrOf(d.a, d.b, 'poziomy'), pL: pearsonTest(d.a, d.b).pValue, rD: corrOf(d.a, d.b, 'dzien'), pD: pearsonTest(da, db).pValue,
      rLR: corrOf(d.a, d.c, 'poziomy'), rDR: corrOf(d.a, d.c, 'dzien'), ia: seriesInfo(d.a), ib: seriesInfo(d.b) };
    calcCache.set(d, c);
  }
  return c;
}
interface Sums { levels: SimSummary; days: SimSummary }
const sumCache = new WeakMap<PairStats, Sums>();
export function sumsOf(sim: PairStats): Sums {
  let s = sumCache.get(sim);
  if (!s) { s = { levels: summarize(sim.level, N_DAYS), days: summarize(sim.day, N_DAYS - 1) }; sumCache.set(sim, s); }
  return s;
}
/** Ile z tysiąca par ma korelację poziomów co do wartości bezwzględnej co najmniej taką jak nasza para. */
export function alikeCount(sim: PairStats, r: number): number {
  return sim.level.filter((x) => Math.abs(x) >= Math.abs(r) - 1e-12).length;
}

// ───────────── teksty pomocnicze ─────────────
const days = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
const pText = (p: number): string => (p < 0.001 ? `p ${fmtP(p)}` : `p = ${fmtP(p)}`);
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const bandText = fmtNum(BAND);
const secondOf = (s: State, env: Env): { real: boolean; ys: number[] } => {
  const real = s.phase === phaseOf('prawdziwy') && env.params.para === 'prawdziwa';
  return { real, ys: real ? s.d.c : s.d.b };
};

// ───────────── obraz ─────────────
const EMPTY: SceneSpec = { camera: CAM_STEPS, actors: [], caption: 'Tu pojawią się dwa szeregi: liczba graczy w Galerii i czas ładowania Tarasu.' };
const CAPTIONS: Record<number, string> = {
  1: 'Cienka linia: gracze w Galerii (oś po lewej). Gruba linia: czas ładowania Tarasu (oś po prawej). Każda kropka po prawej to jeden dzień.',
  2: `Niebieskie słupki: korelacja poziomów w każdej z ${fmtInt(PAIRS)} par niezależnych szeregów. Pas ±${bandText}: tak rozrzucają się korelacje szeregów bez pamięci. Fioletowa kreska: nasza para.`,
  3: 'Na dole zmiany dzień do dnia. Po prawej korelacja zmian (kropki) i histogram korelacji zmian z tysiąca par; fioletowa kreska: nasza para.',
  5: 'Po lewej poziomy i zmiany dzień do dnia. Po prawej wykresy punktowe: poziomy u góry, zmiany u dołu.',
};
const maxCache = new WeakMap<readonly number[], number>();
function scaleMaxOf(rs: readonly number[]): number {
  let m = maxCache.get(rs);
  if (m === undefined) { m = Math.max(...histCounts(rs)); maxCache.set(rs, m); }
  return m;
}
export function stepScene(s: State, env: Env, shownPairs: number = PAIRS): SceneSpec {
  if (s.phase === 0) return EMPTY;
  const c = calcOf(s.d), { real, ys } = secondOf(s, env), dys = real ? c.dc : c.db;
  const color2 = real ? 'orange' : 'blueSoft', lab2 = real ? 'orange' : 'blue';
  const t2 = real ? 'czas odpowiedzi serwera (ms)' : 'ładowanie Tarasu (s)', d2 = real ? 'zmiana czasu odpowiedzi (ms)' : 'zmiana ładowania Tarasu (s)';
  const rLv = real ? c.rLR : c.rL, rDv = real ? c.rDR : c.rD;
  const y1 = real ? 'serwer Galerii (ms)' : 'ładowanie Tarasu (s)', y2 = real ? 'zmiana serwera (ms)' : 'zmiana ładowania (s)';
  const actors: ActorSpec[] = linesPanel('g-', s.d.a, ys, TL, { n: N_DAYS, titleA: 'gracze w Galerii', titleB: t2, color2, labelColor2: lab2 });
  const dot: 'orange' | 'blue' = real ? 'orange' : 'blue';
  const levelsScatter = (p: string, box: typeof SC): ActorSpec[] => scatterPanel(p, s.d.a, ys, box, { xTitle: 'gracze w Galerii', yTitle: y1, color: dot, sym: false, lag: 0, label: `korelacja poziomów ${fmtR(rLv)}`, r: rLv });
  const changesScatter = (p: string, box: typeof SC): ActorSpec[] => scatterPanel(p, c.da, dys, box, { xTitle: 'zmiana graczy', yTitle: y2, color: dot, sym: true, lag: 1, label: `korelacja zmian ${fmtR(rDv)}`, r: rDv });
  if (s.phase <= phaseOf('tysiac')) actors.push(...levelsScatter('s-', SC));
  else if (s.phase < phaseOf('odpowiedz')) actors.push(...changesScatter('s-', SC));
  else actors.push(...levelsScatter('s-', SC), ...changesScatter('t-', HI2));
  if (s.phase >= phaseOf('roznicowanie')) actors.push(...changesPanel('z-', c.da, dys, BL, { n: N_DAYS, lag: 1, titleA: 'zmiana graczy', titleB: d2, color2, labelColor2: lab2 }));
  if (s.sim && s.phase >= phaseOf('tysiac') && s.phase < phaseOf('odpowiedz')) {
    const lv = s.phase === phaseOf('tysiac'), rs = lv ? s.sim.level : s.sim.day;
    actors.push(...histPanel('h-', rs, HI, { shown: shownPairs, scaleMax: scaleMaxOf(rs), marker: lv ? rLv : rDv, title: lv ? `poziomy: ${fmtInt(PAIRS)} par bez związku` : `zmiany: ${fmtInt(PAIRS)} par bez związku` }));
  }
  const caption = s.phase === phaseOf('prawdziwy')
    ? (real ? 'Pomarańczowa gruba linia i kropki: czas odpowiedzi serwera Galerii, który naprawdę zależy od liczby graczy. Fioletowa kreska: korelacja zmian tej pary.' : `Para pozorna jak w krokach 1–${stepNo('roznicowanie')}. Przełącz „para” na prawdziwą i porównaj korelację zmian z pasem.`)
    : CAPTIONS[s.phase];
  return { camera: CAM_STEPS, actors, caption };
}
// obraz stanu liczymy raz (klatki animacji wołają go po dwa razy)
const viewCache = new WeakMap<State, Map<string, SceneSpec>>();
const view = (s: State, env: Env): SceneSpec => {
  const key = String(env.params.para);
  let byPara = viewCache.get(s);
  if (!byPara) { byPara = new Map(); viewCache.set(s, byPara); }
  let v = byPara.get(key);
  if (!v) { v = stepScene(s, env); byPara.set(key, v); }
  return v;
};
const setup = (env: Env): State => ({ phase: 0, d: drawPair(env), sim: null });

// ───────────── wzory ─────────────
function neffFormula(label: string, info: SeriesInfo, tag: string): LiveFormula {
  return { result: term(`efektywna liczebność: ${label}`, info.neff, fmtFixed(info.neff, 1)),
    expr: [term('liczba dni', N_DAYS, fmtInt(N_DAYS)), '/', term('efekt schematu: 1 + 2 × suma autokorelacji', info.deff, fmtFixed(info.deff, 2), tag)] };
}
function shareFormula(label: string, share: number, n: number, tag: string): LiveFormula {
  const k = Math.round(share * n);
  return { result: term(label, k / n, fmtPct(k / n, 1), tag), expr: [term('pary spełniające warunek', k, fmtInt(k)), '/', term('liczba par', n, fmtInt(n))] };
}
function changeFormula(label: string, xs: readonly number[], tag: string, dec: number): LiveFormula {
  const k = EXAMPLE_DAY;
  return { result: term(label, xs[k] - xs[k - 1], fmtFixed(xs[k] - xs[k - 1], dec), tag), expr: [term(`wartość w dniu ${fmtInt(k)}`, xs[k], fmtFixed(xs[k], dec), tag), '−', term(`wartość w dniu ${fmtInt(k - 1)}`, xs[k - 1], fmtFixed(xs[k - 1], dec), tag)] };
}
const bandFormula = (): LiveFormula => ({
  result: term('pas dla szeregów bez pamięci', Z95 / Math.sqrt(N_DAYS), fmtFixed(Z95 / Math.sqrt(N_DAYS), 2), 'pas'),
  expr: [term('kwantyl 95%', Z95, fmtNum(Z95)), '/', '√', term('liczba dni', N_DAYS, fmtInt(N_DAYS))],
});
const truthFormula = (): LiveFormula => {
  const contribution = C_SLOPE * A_SD, v = contribution ** 2 + 2 * C_NOISE ** 2;
  return { result: term('korelacja zmian pary prawdziwej (z modelu)', R_DIFF_TRUE, fmtFixed(R_DIFF_TRUE, 2), 'korelacja'),
    expr: [term('wkład zmiany graczy: 0,04 ms × 15 graczy', contribution, fmtNum(contribution)), '/', '√', term('wkład² + 2 × szum²', v, fmtNum(v), 'druga')] };
};

// ───────────── predykcja ─────────────
export const PREDICT_BIG = '10.4-p-duze';
const predictBig: PredictTask = {
  kind: 'predykcja', id: PREDICT_BIG, title: `ile par przekroczy ${fmtNum(BIG)}`,
  prompt: `Losujemy ${fmtInt(PAIRS)} par szeregów po ${N_DAYS} dni. W każdej parze dwa niezależne błądzenia: dzisiaj = wczoraj + losowa zmiana, bez żadnego związku między szeregami. **W ilu procentach par korelacja przekroczy ${fmtNum(BIG)} co do wartości bezwzględnej?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: (v) => `${fmtNum(v)}%` },
  hints: [
    'Zastanów się, czy szereg błądzący gdzieś wraca, czy odpływa. Co to znaczy dla dwóch takich szeregów w oknie stu dni?',
    `Dla szeregów bez pamięci korelacja rozrzuca się o ok. ${fmtNum(1 / Math.sqrt(N_DAYS), 1)} i wartość powyżej ${fmtNum(BIG)} prawie się nie zdarza. Szeregi błądzące rozrzucają korelację kilka razy szerzej.`,
    `Rozrzut korelacji dwóch błądzeń po ${N_DAYS} dni to ok. ${fmtNum(OFFLINE.sdLevel)}. Przy takim rozrzucie korelacja wychodzi poza ±${fmtNum(BIG)} w ok. ${fmtPct(OFFLINE.big)} par.`,
  ],
  explanation: `Ok. ${fmtPct(OFFLINE.big)} par (przeliczenie offline z ${fmtInt(OFFLINE.pairs)} par). Oba szeregi po prostu „zawędrowały”, a w krótkim oknie wędrówki często idą w tę samą stronę.`,
  reveal: (answer, state) => {
    const g = Number(answer), verdict = bigShareVerdict(g), sim = (state as State).sim;
    const comment = verdict === 'trafione' ? `Tak: ok. ${fmtPct(OFFLINE.big)} to wynik rachunku, nawet gdy to losowanie wypadło trochę inaczej. Szeregi błądzące „wędrują”, więc korelacja powyżej ${fmtNum(BIG)} to nic wyjątkowego.`
      : g <= 15 ? `Kusi pas istotności: ±${bandText} i ok. ${fmtPct(ALPHA)} alarmów. Ale to rozrzut korelacji szeregów bez pamięci. Szeregi błądzące pamiętają wczorajszy poziom, więc ich korelacja rozrzuca się znacznie szerzej.`
      : g > OFFLINE.big * 100 ? 'To więcej, niż wynika z rachunku. Rozrzut korelacji jest szeroki, ale nie aż tak.'
      : 'To mniej, niż wynika z rachunku. Rozrzut korelacji dwóch błądzeń jest większy, niż podpowiada intuicja z szeregów bez pamięci.';
    return { truthText: `${sim ? `${fmtPct(sumsOf(sim).levels.big, 1)} w tym losowaniu, ` : ''}ok. ${fmtPct(OFFLINE.big)} offline`, verdict, comment };
  },
  samples: { correct: Math.round(OFFLINE.big * 100), wrong: 5 },
};

// ───────────── kroki ─────────────
const steps: Array<Step<State>> = [
  {
    id: 'dwa', title: 'Dwa szeregi, wysoka korelacja',
    what: (s) => {
      const c = calcOf(s.d), { ia, ib } = c;
      return `Cienka linia to liczba aktywnych graczy w Galerii, gruba linia to średni czas ładowania Tarasu (oś po prawej). [[korelacja|Korelacja]] dziennych wartości wynosi w tym losowaniu ${fmtR(c.rL)}, a test korelacji (lekcja 8.F1) daje ${pText(c.pL)}. Oba szeregi to [[błądzenie losowe]] (szereg błądzący, lekcja 8.G5): każdy dzień to wczoraj plus losowa zmiana, bez poziomu, do którego szereg wraca. Dzienna zmiana ma odchylenie ${fmtCount(A_SD, 'gracz', 'graczy', 'graczy')} w Galerii i ${fmtNum(B_SD)} s na Tarasie. Sąsiednie dni silnie od siebie zależą: autokorelacja przy opóźnieniu 1 wynosi ${fmtR(ia.r1)} dla graczy i ${fmtR(ib.r1)} dla ładowania. [[efekt schematu|Efekt schematu]] (lekcja 10.2) to 1 + 2 × ${fmtFixed(ia.sum, 2)} = ${fmtFixed(ia.deff, 2)} dla graczy i 1 + 2 × ${fmtFixed(ib.sum, 2)} = ${fmtFixed(ib.deff, 2)} dla ładowania. [[efektywna liczebność|Efektywna liczebność]] wynosi więc ${fmtInt(N_DAYS)} / ${fmtFixed(ia.deff, 2)} = ${fmtFixed(ia.neff, 1)} dla graczy i ${fmtInt(N_DAYS)} / ${fmtFixed(ib.deff, 2)} = ${fmtFixed(ib.neff, 1)} dla ładowania.`;
    },
    why: `Test korelacji zakłada, że każda para dni to niezależna obserwacja. Dni szeregu błądzącego pamiętają wszystko, więc ${days(N_DAYS)} waży tyle co kilka obserwacji, a test jest zbyt pewny siebie. W kroku ${stepNo('tysiac')} sprawdzimy to na tysiącu par szeregów, które na pewno nie mają ze sobą nic wspólnego.`,
    formulas: (s) => { const c = calcOf(s.d); return [neffFormula('gracze', c.ia, 'gracze'), neffFormula('ładowanie Tarasu', c.ib, 'druga')]; },
    apply: (s) => ({ ...s, phase: phaseOf('dwa') }),
    animate: { duration: 1.5, lead: 'Wpuszczamy oba szeregi na scenę.', frame: (prev, next, t, env) => mixScenes(view(prev, env), view(next, env), t) },
  },
  {
    id: 'tysiac', title: `${fmtInt(PAIRS)} par niezależnych szeregów`, predict: predictBig,
    what: (s) => {
      const c = calcOf(s.d), sim = s.sim as PairStats, { levels } = sumsOf(sim), alike = alikeCount(sim, c.rL);
      return `Losujemy ${fmtInt(PAIRS)} par szeregów bez żadnego związku: dwa niezależne błądzenia po ${days(N_DAYS)}, jak w kroku ${stepNo('dwa')}. Korelację poziomów każdej pary odkładamy na histogram. Rozrzut korelacji wynosi w tym losowaniu ${fmtFixed(levels.spread, 2)} (offline ${fmtFixed(OFFLINE.sdLevel, 2)}), a dla szeregów bez pamięci byłby ok. 1 / √${fmtInt(N_DAYS)} = ${fmtNum(1 / Math.sqrt(N_DAYS), 1)}. Korelacja większa niż ${fmtNum(BIG)} co do wartości bezwzględnej trafia się w ${fmtPct(levels.big, 1)} par (offline ${fmtPct(OFFLINE.big)}), a test korelacji uznaje związek za istotny (p < ${fmtNum(ALPHA)}) w ${fmtPct(levels.sig, 1)} par (offline ${fmtPct(OFFLINE.sig)}) zamiast obiecanych ${fmtPct(ALPHA)}. Taką [[pozorna korelacja|pozorną korelację]] (spurious correlation) dają szeregi, które nie mają ze sobą związku, bo oba błądzą. Korelacja co najmniej taka jak nasza ${fmtR(c.rL)} (co do wartości bezwzględnej) wypadła w ${fmtInt(alike)} z ${fmtInt(PAIRS)} par; fioletowa kreska na histogramie pokazuje naszą parę.`;
    },
    why: `Taka korelacja nie jest niczym niezwykłym: oba szeregi po prostu gdzieś „zawędrowały”, a w krótkim oknie wędrówki często idą w tę samą stronę. Pas ±${bandText} byłby uczciwy dla szeregów bez pamięci, dla błądzących jest za wąski, więc test mylnie alarmuje. W kroku ${stepNo('roznicowanie')} zamienimy szeregi tak, żeby pas znów działał.`,
    formulas: (s) => { const sim = s.sim as PairStats, { levels } = sumsOf(sim); return [shareFormula(`odsetek par z |korelacją| > ${fmtNum(BIG)}`, levels.big, PAIRS, 'pary'), shareFormula(`odsetek par z istotnym testem (p < ${fmtNum(ALPHA)})`, levels.sig, PAIRS, 'pary')]; },
    apply: (s, env) => ({ ...s, phase: phaseOf('tysiac'), sim: stepSimulation(env) }),
    animate: { duration: 2.5, lead: 'Losujemy kolejne pary szeregów i odkładamy ich korelacje na histogram.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : stepScene(next, env, Math.round(ease(t) * PAIRS))) },
  },
  {
    id: 'roznicowanie', title: 'Różnicowanie: poziomy na zmiany',
    what: (s) => {
      const c = calcOf(s.d), sim = s.sim as PairStats, { levels, days: dd } = sumsOf(sim), k = EXAMPLE_DAY, d = s.d;
      return `[[różnicowanie|Różnicowanie]] (differencing) zamienia poziomy na zmiany: zmiana dziś = wartość dziś − wartość wczoraj. Przykład z naszych danych: w dniu ${fmtInt(k)} liczba graczy zmieniła się o ${fmtInt(d.a[k])} − ${fmtInt(d.a[k - 1])} = ${fmtInt(d.a[k] - d.a[k - 1])}, a czas ładowania o ${fmtFixed(d.b[k], 2)} − ${fmtFixed(d.b[k - 1], 2)} = ${fmtFixed(d.b[k] - d.b[k - 1], 2)} s. Dolny wykres pokazuje takie zmiany dla każdego dnia. Z szeregu błądzącego zostaje sam szum dziennych zmian, który ma stały poziom i stały rozrzut (szereg stacjonarny, lekcja 8.G5). Korelacja zmian naszej pary wynosi ${fmtR(c.rD)} (poziomów: ${fmtR(c.rL)}) i ${inBand(c.rD) ? `mieści się w pasie ±${bandText}` : `wypada poza pasem ±${bandText}, co przy szeregach bez związku zdarza się w ok. ${fmtPct(OFFLINE.bigDiff)} par`}. Histogram po różnicowaniu zwęża się: rozrzut korelacji zmian wynosi w tym losowaniu ${fmtFixed(dd.spread, 2)} (poziomów: ${fmtFixed(levels.spread, 2)}; offline ${fmtFixed(OFFLINE.sdDiff, 2)}), a test korelacji alarmuje w ${fmtPct(dd.sig, 1)} par (offline ${fmtPct(OFFLINE.sigDiff)}).`;
    },
    why: `Zmiany nie pamiętają wczorajszego poziomu, więc każda para dni znowu wnosi nową informację, a zwykły test działa tak, jak obiecuje: ok. ${fmtPct(OFFLINE.sigDiff)} fałszywych alarmów przy braku związku. Zostaje pytanie, czy różnicowanie nie niszczy też związków prawdziwych. To sprawdzimy w kroku ${stepNo('prawdziwy')}.`,
    formulas: (s) => [changeFormula('zmiana liczby graczy', s.d.a, 'gracze', 0), changeFormula('zmiana czasu ładowania (s)', s.d.b, 'druga', 2)],
    apply: (s) => ({ ...s, phase: phaseOf('roznicowanie') }),
    animate: { duration: 2, lead: 'Zamieniamy poziomy na zmiany dzień do dnia.', frame: (prev, next, t, env) => mixScenes(view(prev, env), view(next, env), t) },
  },
  {
    id: 'prawdziwy', title: 'Związek z dnia na dzień przeżywa różnicowanie', controls: ['para'],
    what: (s, env) => {
      const c = calcOf(s.d), real = env.params.para === 'prawdziwa';
      if (!real) return `Przełącznik „para” wybiera jedną z dwóch par. Para pozorna to gracze w Galerii i ładowanie Tarasu: korelacja poziomów ${fmtR(c.rL)}, zmian ${fmtR(c.rD)}, a pas ±${bandText} to rozrzut korelacji szeregów bez związku. Przełącz „para” na prawdziwą.`;
      return `Para prawdziwa to gracze w Galerii i czas odpowiedzi serwera Galerii (pomarańczowa gruba linia, oś po prawej). Serwer naprawdę zwalnia przy większej liczbie graczy: czas odpowiedzi = ${fmtInt(C_BASE)} ms + ${fmtNum(C_SLOPE)} ms × liczba graczy + niezależny szum o odchyleniu ${fmtNum(C_NOISE)} ms. Korelacja poziomów wynosi w tym losowaniu ${fmtR(c.rLR)}, a korelacja zmian dzień do dnia ${fmtR(c.rDR)}, czyli wyraźnie poza pasem ±${bandText}. Z modelu: zmiana graczy o ${fmtInt(A_SD)} przesuwa serwer o ${fmtNum(C_SLOPE)} × ${fmtInt(A_SD)} = ${fmtNum(C_SLOPE * A_SD)} ms, więc korelacja zmian wynosi ${fmtNum(C_SLOPE * A_SD)} / √${fmtNum((C_SLOPE * A_SD) ** 2 + 2 * C_NOISE ** 2)} = ${fmtFixed(R_DIFF_TRUE, 2)}, gdzie ${fmtNum((C_SLOPE * A_SD) ** 2 + 2 * C_NOISE ** 2)} to wkład² + 2 × szum². W ${fmtPct(OFFLINE.trueCover)} par wychodzi od ${fmtFixed(OFFLINE.trueDiffLo, 2)} do ${fmtFixed(OFFLINE.trueDiffHi, 2)}.`;
    },
    why: 'Różnicowanie usuwa wspólne „wędrowanie”, a zostawia to, co dzieje się z dnia na dzień w obu szeregach naraz: gdy w jakimś dniu przybywa graczy, serwer zwalnia tego samego dnia. Para pozorna tego nie ma, więc po różnicowaniu jej korelacja znika. To działa dla związku tego samego dnia i niezbyt zaszumionego pomiaru. Gdyby serwer reagował dopiero następnego dnia, korelacja zmian z tego samego dnia wyszłaby bliska zera mimo prawdziwego związku; przy dużym szumie pomiaru też słabnie, bo różnicowanie podwaja wariancję szumu. Brak korelacji zmian nie wyklucza więc związku opóźnionego albo powolnego: wtedy koreluj zmiany przesunięte o dzień albo zmiany o dłuższy okres.',
    formulas: (_s, env) => (env.params.para === 'prawdziwa' ? [truthFormula()] : [bandFormula()]),
    apply: (s) => ({ ...s, phase: phaseOf('prawdziwy') }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const c = calcOf(s.d);
      return `W tym losowaniu poziomy graczy w Galerii i ładowania Tarasu korelują na ${fmtR(c.rL)}, a zmiany dzień do dnia na ${fmtR(c.rD)}. Przy ${fmtCountCase(N_DAYS, 'dniu', 'dniach')} korelacja większa niż ${fmtNum(BIG)} co do wartości bezwzględnej zdarza się w ok. ${fmtPct(OFFLINE.big)} par niezależnych szeregów błądzących, więc sama wysokość korelacji poziomów nic nie dowodzi. Para z prawdziwym związkiem zachowała po różnicowaniu korelację ${fmtR(c.rDR)}. Zasada: zanim skorelujesz dwa szeregi, sprawdź, czy mają stały poziom (lekcja 8.G5). Jeśli błądzą, koreluj zmiany. Jeśli mają wspólny rytm, usuń go (lekcja 10.1) albo różnicuj o pełny okres (pułapka 2). To, czy zmiana jednego szeregu powoduje zmianę drugiego, to osobne pytanie (część 11).`;
    },
    why: 'Wspólne „wędrowanie” daje korelację bez związku, a wspólny rytm daje ją tak samo. Różnicowanie usuwa pierwsze, różnicowanie o okres drugie, a związek prawdziwy tego samego dnia zostaje w obu przypadkach (opóźniony trzeba szukać w zmianach przesuniętych o dzień).',
    formulas: (s) => { const { levels, days: dd } = sumsOf(s.sim as PairStats); return [shareFormula(`odsetek par z |korelacją poziomów| > ${fmtNum(BIG)}`, levels.big, PAIRS, 'pary'), shareFormula(`odsetek par z |korelacją zmian| > ${bandText}`, dd.band, PAIRS, 'pary')]; },
    apply: (s) => ({ ...s, phase: phaseOf('odpowiedz') }),
  },
];

const lesson: Lesson<State> = {
  id: '10.4', title: 'Gracze w Galerii i ładowanie Tarasu rosną razem — związek czy złudzenie?', part: 10, level: 'pogłębienie', requires: ['10.2'], defaultSeed: DEFAULT_SEED_104,
  question: (s) => {
    const c = calcOf(s.d), dir = c.rL >= 0.3 ? 'szły w górę i w dół razem' : c.rL <= -0.3 ? 'zmieniały się w przeciwnych kierunkach' : 'zmieniały się mniej więcej niezależnie';
    return `Przez ${days(N_DAYS)} liczba aktywnych graczy w Galerii i średni czas ładowania Tarasu ${dir}: korelacja dziennych wartości wynosi ${fmtR(c.rL)}, a test korelacji (lekcja 8.F1) daje ${pText(c.pL)}. Strefy są na różnych serwerach i nic ich nie łączy. **Skąd taki wynik i jak sprawdzić, czy dwie metryki naprawdę są powiązane?**`;
  },
  params: [{ id: 'para', label: 'para', kind: 'choice', default: 'pozorna', options: [{ value: 'pozorna', label: 'pozorna: gracze i ładowanie Tarasu' }, { value: 'prawdziwa', label: 'prawdziwa: gracze i serwer Galerii' }] }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
