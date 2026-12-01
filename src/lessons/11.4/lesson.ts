import { ease, phase } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { WEEKLY_PATTERN } from '../../world';
import {
  ADOPTION, COMBO_ON, COMBO_SAME_SIGN, COMBO_TRUTH, DRIVERS_MS, FAST_MS, FRAME_MS, LEARN_RATE, LEVEL_MIN, LEVEL_MS, MEASURE_MS, NEW_MIN, NEW_SHARE,
  NEW_SHARE_AFTER, NOVELTY_KEEP, NOVELTY_START, OUTAGE_DAYS, OUTAGE_MS, PER_FRAME_MS, PER_TIME_MS, QUESTION_ON, SECTORS, SECTOR_EXCESS, SECTOR_SHIFT, SHARES, SLOW_MS,
  STEP7_EFFECT, VET_MIN, WINDOW, cfgWith, centre, comboVerdict, compositionMs, dailyFrom, stepDraws, expectedDiff, noveltyOn, rowsOf, sectorMeans,
  sectorVerdict, sharesAfter, shiftOf, shownSum, survivalParts, windowMeans, windows, type Config, type DailyData, type Metric, type SwitchId,
} from './model';
import { diffFormula, inputFor, rowFormulas, sceneOf, shortName, sumFormula } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** 0 = pytanie, 1…9 = po kroku. */
  phase: number;
  cfg: Config;
  /** Krok 9: tabela kontrolna u dołu. */
  table: boolean;
  /** Surowe losowanie: szum dzienny 28 dni (czas klatki i czas w Arenie). */
  draws: { ms: number[]; min: number[] };
}
export const PREDICT_SECTORS = '11.4-p-sektory';
export const PREDICT_COMBO = '11.4-p-razem';
export const DEFAULT_SEED_114 = 168; // przebieg domyślny: krok 1 ok. 0, krok 8 ok. −1,37, sektory ok. −2 (test lekcji)

const fS = (x: number): string => fmtSigned(x, 2);
const f2 = (x: number): string => fmtFixed(x, 2);
const f4 = (x: number): string => fmtFixed(x, 4);

/** Ustawienia faktycznie w użyciu: kroki 2, 3, 7 i 9 wystawiają suwaki lekcji. */
export function effCfg(s: State, env: Env): Config {
  const p = env.params;
  if (s.phase === 2) {
    const on: SwitchId[] = [];
    if (p['p-trend'] !== false) on.push('trend');
    if (p['p-sezon'] === true) on.push('sezon');
    if (p['p-sterowniki'] !== false) on.push('sterowniki');
    return { ...s.cfg, on };
  }
  if (s.phase === 3 || s.phase === 9) return { ...s.cfg, metric: (p.metryka === 'minuty' ? 'minuty' : 'klatka') as Metric };
  if (s.phase === 7) return { ...s.cfg, tau: typeof p.efekt === 'number' ? p.efekt : STEP7_EFFECT };
  return s.cfg;
}

const dataOf = (s: State, c: Config): DailyData => dailyFrom(c, c.metric === 'minuty' ? s.draws.min : s.draws.ms);
const viewOf = (s: State, env: Env, extra: Parameters<typeof inputFor>[2] = {}): SceneSpec =>
  sceneOf(inputFor(effCfg(s, env), env, {
    data: dataOf(s, effCfg(s, env)), showResult: s.phase > 0, table: s.table,
    ...(s.phase === 0 ? { caption: 'Czas klatki Areny dzień po dniu: niebieskie przed wdrożeniem, pomarańczowe po. Kto zrobił spadek? Na razie nie wiemy.' } : {}),
    ...extra,
  }));
const view = (s: State, env: Env): SceneSpec => viewOf(s, env);

/** „a + c + (−b) = suma” z pokazanych przesunięć: zawsze „+”, ujemne składniki w nawiasie na końcu. */
function sumText(c: Config): string {
  const rows = rowsOf(c).rows, rest = rows.slice(1);
  const ordered = [...rows.slice(0, 1), ...rest.filter((r) => r.value >= 0), ...rest.filter((r) => r.value < 0)];
  return `${ordered.map((r, i) => (i === 0 ? fS(r.value) : `+ ${r.value < 0 ? `(${f2(r.value)})` : f2(r.value)}`)).join(' ')} = ${fS(shownSum(c))}`;
}
const dataDiff = (s: State, c: Config): number => windowMeans(c, dataOf(s, c)).diff;

function stepFormulas(s: State, env: Env): LiveFormula[] {
  const c = effCfg(s, env), { rows, sectors } = rowsOf(c);
  const out = rows.flatMap((r) => rowFormulas(r.id, c));
  if (sectors) out.push(...rowFormulas('sektory', c));
  const sum = sumFormula(c);
  if (sum) out.push(sum);
  out.push(diffFormula(c, windowMeans(c, dataOf(s, c))));
  return out;
}

const QUESTION_CFG = cfgWith(QUESTION_ON);
const QUESTION_MIN = cfgWith(QUESTION_ON, { metric: 'minuty' });
const setup = (env: Env): State => ({ phase: 0, cfg: QUESTION_CFG, table: false, draws: stepDraws(env) });
const at = (phase: number, cfg: Config, table = false) => (s: State): State => ({ ...s, phase, cfg, table });

const pct = (xs: readonly number[]): string => `${xs.map((x) => fmtInt(x * 100)).join(' / ')}%`;
const COMBO_SAMPLE = Math.round(COMBO_TRUTH() * 20) / 20;

const predictSectors: PredictTask = {
  kind: 'predykcja', id: PREDICT_SECTORS, title: 'najgorsze sektory bez naprawy',
  prompt: `Wybieramy ${SECTORS.worstCount} najgorszych z ${SECTORS.zones} sektorów Areny (najwyższy czas klatki w tygodniu przed) i **niczego w nich nie zmieniamy**. O ile ms „poprawią się” w następnym tygodniu?`,
  input: { type: 'number', min: 0, max: 5, step: 0.1, unit: 'ms', format: (v) => `${fmtNum(v, 2)} ms` },
  hints: [
    'Wynik sektora w jednym tygodniu to jego prawdziwy poziom plus szum tego tygodnia.',
    `Prawdziwe różnice między sektorami i szum tygodnia są tak samo duże (po ${fmtInt(SECTORS.betweenSd)} ms typowego rozrzutu). Szum następnego tygodnia jest nowy.`,
    `Najgorsza piątka przewyższa średnią wszystkich sektorów o ok. ${fmtNum(SECTOR_EXCESS, 0)} ms. Połowa nadwyżki to szum, który się nie powtarza, więc wraca ok. ${fmtNum(-SECTOR_SHIFT, 1)} ms.`,
  ],
  explanation: 'Sektory wybrane jako najgorsze miały w tygodniu przed także pecha. W następnym tygodniu pech jest nowy, więc średnio wraca ta część nadwyżki, która była szumem.',
  reveal: (answer, _state, env) => {
    const g = Number(answer), v = sectorVerdict(g), m = sectorMeans(env);
    return {
      truthText: `${f2(-SECTOR_SHIFT)} ms (wartość oczekiwana; w tym losowaniu ${f2(-m.change)} ms)`, verdict: v,
      comment: v === 'trafione' ? 'Dobrze: wraca połowa nadwyżki, choć nikt niczego nie naprawił.'
        : g < -SECTOR_SHIFT ? 'Najgorsze sektory „poprawiają się” same: część ich złego wyniku była szumem tygodnia, a szum się nie powtarza.'
          : 'Wraca tylko ta część nadwyżki, która była szumem. Prawdziwe różnice między sektorami zostają.',
    };
  },
  samples: { correct: 2, wrong: 0 },
};

const predictCombo: PredictTask = {
  kind: 'predykcja', id: PREDICT_COMBO, title: 'trzy zagrożenia naraz',
  prompt: 'Włączamy naraz trend, zmianę składu i zmianę pomiaru, każde z liczbą z poprzednich kroków. Build nic nie robi. Jaki wynik pokaże porównanie przed/po (wartość oczekiwana, bez szumu)?',
  input: { type: 'slider', min: -3, max: 1, step: 0.05, unit: 'ms', format: (v) => `${fmtSigned(v, 2)} ms` },
  hints: [
    'Każde przesunięcie ma znak: pozorna poprawa jest ujemna, pozorne pogorszenie dodatnie.',
    'Trend i zmiana składu przesuwają wynik w dół, zmiana zapisu w górę.',
    `${sumText(cfgWith(COMBO_ON))} ms`,
  ],
  explanation: 'Przesunięcia dodaje się ze znakami: dwa ciągną w dół, jedno w górę. Wynik wygląda jak efekt buildu, a składa się wyłącznie z artefaktów.',
  reveal: (answer, state) => {
    const g = Number(answer), v = comboVerdict(g), c = cfgWith(COMBO_ON), s = state as State;
    return {
      truthText: `${fS(shownSum(c))} ms (wartość oczekiwana; z danych ${fS(dataDiff(s, c))} ms)`, verdict: v,
      comment: v === 'trafione' ? 'Dobrze: przesunięcia dodaje się ze znakami, a szum dzienny dokłada swoje.'
        : Math.abs(g - COMBO_SAME_SIGN()) < Math.abs(g - COMBO_TRUTH()) ? `Zmiana zapisu działa w drugą stronę (${fS(MEASURE_MS)} ms): zagrożenia częściowo się znoszą.`
          : 'Policz każde przesunięcie osobno i dodaj je ze znakami.',
    };
  },
  samples: { correct: COMBO_SAMPLE, wrong: Math.round(COMBO_SAME_SIGN() * 20) / 20 },
};

const zeroCfg = cfgWith([]);
const seasonDays = (): string => `pn–cz pierwszego tygodnia`;

const steps: Array<Step<State>> = [
  {
    id: 'zero', title: 'Scena bez zagrożeń',
    what: (s, env) => {
      const c = effCfg(s, env), m = windowMeans(c, dataOf(s, c));
      return `Wyłączamy wszystkie przełączniki. Build nic nie robi, więc oba okna pochodzą z tego samego świata. Średnia ${fmtInt(WINDOW)} dni przed: ${f2(m.before)} ms, ${fmtInt(WINDOW)} dni po: ${f2(m.after)} ms. Różnica okien (z danych): ${f2(m.after)} − ${f2(m.before)} = ${fS(m.diff)} ms. To sam szum dzienny.\n\n[[zagrożenie porównania przed/po]] (threat to validity) to zjawisko inne niż badana zmiana, które przesuwa wynik porównania przed/po albo zmienia jego wielkość. Tu każde zagrożenie to przełącznik w symulacji, więc wiemy, ile dokłada.`;
    },
    why: 'To punkt zero. Każde następne przesunięcie zrobi wyłącznie włączony przełącznik, więc w kolejnych krokach wiemy, kto „zrobił” wynik.',
    formulas: stepFormulas, apply: at(1, zeroCfg),
  },
  {
    id: 'czas', title: 'Czas płynie sam', controls: ['p-trend', 'p-sezon', 'p-sterowniki'],
    what: (s, env) => {
      const c = effCfg(s, env), on = (id: SwitchId): boolean => c.on.includes(id), w = windows(c), gap = centre(w.after) - centre(w.before);
      const parts = [
        on('trend') ? `**Trend**: klatka poprawia się o ${f2(-c.trendRate)} ms dziennie (stopniowe czyszczenie zasobów). Środki okien dzieli ${fmtNum(gap, 1)} dni, więc przesunięcie = tempo × odstęp = ${f2(c.trendRate)} × ${fmtNum(gap, 1)} = ${fS(shiftOf('trend', c))} ms.`
          : 'Przełącznik „trend” jest wyłączony.',
        on('sezon') ? `**Sezonowość**: raport powstał w piątek rano, więc okno „po” to tylko ${seasonDays()}. W te dni [[rytm tygodniowy]] daje ${f2(WEEKLY_PATTERN[0])} ms, a w oknie „przed” (pełne tygodnie) rytm się znosi: przesunięcie ${fS(shiftOf('sezon', c))} ms.${on('trend') ? ' Krótsze okno „po” zbliża też środki okien, więc trend dokłada mniej.' : ''}`
          : `Przełącznik „sezonowość” jest wyłączony: okna to pełne tygodnie, więc [[rytm tygodniowy]] się znosi. Włączony skraca okno „po” do ${seasonDays()} (raport w piątek rano).`,
        `[[zdarzenie współbieżne]] (concurrent event) to inna zmiana w tym samym czasie: ${on('sterowniki') ? `tego samego dnia weszła aktualizacja sterowników GPU, ${fS(DRIVERS_MS)} ms u wszystkich od dnia 0.` : 'aktualizacja sterowników GPU w dniu wdrożenia; ten przełącznik jest teraz wyłączony.'}`,
      ];
      const n = rowsOf(c).rows.length;
      const tail = n ? `Wodospad razem: ${fS(shownSum(c))} ms; z danych: ${fS(dataDiff(s, c))} ms.` : `Wszystkie trzy wyłączone: z danych ${fS(dataDiff(s, c))} ms, sam szum.`;
      return `${parts.join('\n\n')}\n\n${tail} Przełączniki tego kroku możesz wyłączać i włączać.`;
    },
    why: 'Świat bez zmiany porusza się sam ([[świat bez zmiany]], lekcja 11.2): z powodów powolnych (trend), cyklicznych (rytm tygodnia) i jednorazowych (inne zdarzenie w tym samym czasie). Każdy wygląda na wykresie jak efekt buildu. Sprawdziany: dłuższa historia, pełne tygodnie, dziennik zmian w Stacji.',
    formulas: stepFormulas, apply: at(2, cfgWith(['trend', 'sezon', 'sterowniki'])),
  },
  {
    id: 'kto', title: 'Kto jest mierzony', controls: ['metryka'],
    what: (s, env) => {
      const c = effCfg(s, env);
      if (c.metric === 'minuty') {
        const m = (1 - NEW_SHARE_AFTER) * VET_MIN + NEW_SHARE_AFTER * NEW_MIN;
        return `Przełącznik metryki pokazuje czas w Arenie na sesję. **Zmiana składu**: kampania przyprowadziła nowych graczy, ich udział wzrósł z ${fmtPct(NEW_SHARE)} do ${fmtPct(NEW_SHARE_AFTER)}. Nowi spędzają w Arenie ${fmtInt(NEW_MIN)} min, weterani ${fmtInt(VET_MIN)} min: ${f2(1 - NEW_SHARE_AFTER)} × ${fmtInt(VET_MIN)} + ${f2(NEW_SHARE_AFTER)} × ${fmtInt(NEW_MIN)} = ${f2(m)} min wobec ${f2(LEVEL_MIN)} min, czyli ${f2(m)} − ${f2(LEVEL_MIN)} = ${f2(m - LEVEL_MIN)} min ([[efekt składu]], lekcja 1.14).\n\n[[przeżywalność]] (lekcja 5.12) dotyczy logu klatek, więc w tej metryce jej nie widać.`;
      }
      const sh = sharesAfter(c.strong), m = compositionMs(c.strong), v = survivalParts(c), keep = 1 - v.crash, rest = FRAME_MS[0] - v.gapMs;
      const old = cfgWith(['przezywalnosc']), vOld = survivalParts(old), keepOld = 1 - vOld.crash;
      const inLogsTxt = (w: number, k: number, wl: number): string => `${f2(w)} × ${f2(k)} / (${f2(w)} × ${f2(k)} + ${f2(1 - w)}) = ${f4(wl)}`;
      return `Dwa przełączniki rodziny „kto jest mierzony”, pokazane po kolei. **Zmiana składu**: po wdrożeniu przybyło mocnego sprzętu; udziały słaby / średni / mocny: ${pct(SHARES)} → ${pct(sh)}. Nowa średnia = ${sh.map((x, h) => `${f2(x)} × ${fmtInt(FRAME_MS[h])}`).join(' + ')} = ${f2(m)} ms, czyli ${f2(m)} − ${f2(LEVEL_MS)} = ${f2(m - LEVEL_MS)} ms, choć żadna sesja nie przyspieszyła ([[efekt składu]], lekcja 1.14).

[[przeżywalność]] (lekcja 5.12): build 1.6 wywala się na starcie w ${fmtPct(c.crash)} sesji słabego sprzętu, a te sesje nie wysyłają logu klatek. Gdyby skład się nie zmienił, słabego w logach byłoby ${inLogsTxt(vOld.weak, keepOld, vOld.inLogs)} zamiast ${f2(vOld.weak)} i średnia przesunęłaby się o ${fS(shiftOf('przezywalnosc', old))} ms. Po zmianie składu słabego jest tylko ${f2(v.weak)}: w logach ${inLogsTxt(v.weak, keep, v.inLogs)}. Słaby ma ${fmtInt(FRAME_MS[0])} ms, reszta przy nowym składzie średnio ${f2(rest)} ms, więc przeżywalność dokłada (${f4(v.inLogs)} − ${f2(v.weak)}) × (${fmtInt(FRAME_MS[0])} − ${f2(rest)}) = ${fS(shiftOf('przezywalnosc', c))} ms. Słabego sprzętu jest mniej, więc i ubytek jego logów waży mniej.`;
    },
    why: 'Metryka zmienia się, bo zmieniły się sesje w zbiorze, a nie same sesje. Przeżywalność jest podstępna: build szkodzi słabemu sprzętowi, a wykres pokazuje poprawę. Sprawdziany: tablica składu przed/po (lekcje 11.11, 11.12) oraz liczba sesji i odsetek awarii przed/po (lekcja 12.11). Przełącznik metryki pokazuje ten sam krok w minutach.',
    formulas: stepFormulas, apply: at(3, cfgWith(['sklad', 'przezywalnosc'])),
  },
  {
    id: 'wybor', title: 'Jak wybrano moment i jednostki', predict: predictSectors,
    what: (s, env) => {
      const m = sectorMeans(env), c = effCfg(s, env), extra = (OUTAGE_MS * OUTAGE_DAYS) / c.window;
      return `Dwa przełączniki. **Sektory** (inna analiza, w wodospadzie osobno): build dostaje tylko ${SECTORS.worstCount} z ${SECTORS.zones} sektorów Areny, wybranych jako najgorsze w tygodniu przed. Niczego w nich nie naprawiamy. W tym losowaniu ich średnia zmienia się z ${f2(m.before)} ms na ${f2(m.after)} ms: ${f2(m.after)} − ${f2(m.before)} = ${f2(m.change)} ms. Bez losowania połowa nadwyżki najgorszej piątki nad średnią to szum tygodnia, który się nie powtarza; oczekiwana „poprawa” to ${f2(-SECTOR_SHIFT)} ms (wzór obok). To [[regresja do średniej]] (regression to the mean, lekcja 9.7).\n\n**Moment po złym okresie**: wdrożenie zaraz po tygodniu awarii serwera (${fS(OUTAGE_MS)} ms w dniach −${fmtInt(OUTAGE_DAYS)}…−1). Średnia okna przed jest przez to wyższa o ${fmtNum(OUTAGE_MS, 1)} × ${fmtInt(OUTAGE_DAYS)} / ${fmtInt(c.window)} = ${f2(extra)} ms, więc wynik przesuwa się o ${fS(-extra)} ms.`;
    },
    why: 'Wybór „gdzie” albo „kiedy” na podstawie złego wyniku gwarantuje pozorną poprawę: skrajny wynik był po części pechem, a pech się nie powtarza. Sprawdziany: nie wybierać jednostek ani dat po wyniku, grupa porównawcza wybrana tą samą regułą, dłuższa historia przed wdrożeniem.',
    formulas: stepFormulas, apply: at(4, cfgWith(['moment', 'sektory'])),
    animate: {
      duration: 2.5, lead: 'Najgorsze sektory przechodzą z tygodnia przed do tygodnia po.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env)
        : viewOf(next, env, { sectorVis: ease(phase(t, 0, 0.3)), sectorP: ease(phase(t, 0.35, 1)) })),
    },
  },
  {
    id: 'pomiar', title: 'Jak mierzymy',
    what: `Build 1.6 zmienia zapis z „co klatkę” na „co sekundę” (lekcja 5.15). W Arenie połowa czasu gry przypada na fragmenty z klatką ${fmtInt(FAST_MS)} ms, połowa na fragmenty z klatką ${fmtInt(SLOW_MS)} ms. Średnia po klatkach liczy każdą klatkę raz, a krótkich klatek mieści się w sekundzie więcej: 2 / (1/${fmtInt(FAST_MS)} + 1/${fmtInt(SLOW_MS)}) = ${f2(PER_FRAME_MS)} ms. Zapis co sekundę waży czasem: (${fmtInt(FAST_MS)} + ${fmtInt(SLOW_MS)}) / 2 = ${f2(PER_TIME_MS)} ms. Gra się nie zmieniła, a wynik rośnie: ${f2(PER_TIME_MS)} − ${f2(PER_FRAME_MS)} = ${f2(MEASURE_MS)} ms. Build „pogorszył” klatkę.`,
    why: 'Gdy zmienia się przepis pomiaru (próbkowanie, definicja sesji, filtr botów), porównanie mierzy przepis, a nie grę (lekcje 5.11, 5.15). Ten błąd idzie w stronę pogorszenia: zagrożenia nie zawsze udają poprawę. Sprawdzian: dziennik zmian telemetrii i okres podwójnego zapisu, w którym obie metody liczą te same sesje.',
    formulas: stepFormulas, apply: at(5, cfgWith(['pomiar'])),
  },
  {
    id: 'gracze', title: 'Jak reagują gracze',
    what: (s, env) => {
      const c = effCfg(s, env), w = windows(c), total = w.after.reduce((a, d) => a + noveltyOn(d), 0), nov = shiftOf('nowosc', c);
      const week = Array.from({ length: 7 }, (_, d) => noveltyOn(d)).reduce((a, b) => a + b, 0) / 7, d1 = noveltyOn(1);
      return `Przełączamy metrykę na czas w Arenie na sesję. [[efekt nowości]] (novelty effect): nowe wyzwanie dodaje ${fmtInt(NOVELTY_START)} min w dniu 0 i co dzień słabnie o ${fmtPct(1 - NOVELTY_KEEP)}. W dniu 1 to ${fmtInt(NOVELTY_START)} × ${fmtNum(NOVELTY_KEEP, 1)} = ${fmtNum(d1, 2)} min, w dniu 2 to ${fmtNum(d1, 2)} × ${fmtNum(NOVELTY_KEEP, 1)} = ${fmtNum(noveltyOn(2), 2)} min i tak dalej. Suma dodatków w ${fmtInt(w.after.length)} dniach po: ${fmtFixed(total, 3)} min, średnio ${fmtFixed(total, 3)} / ${fmtInt(w.after.length)} = ${f2(nov)} min. Przy oknie 7 dni wyszłoby ${f2(week)} min, a w dniu 30 dodatek to już ${fmtFixed(noveltyOn(30), 3)} min.\n\n[[efekt uczenia się]] (learning effect): powracający gracze co dzień przechodzą Arenę o ${f2(-LEARN_RATE)} min szybciej, więc ${f2(LEARN_RATE)} × ${fmtInt(c.window)} = ${f2(shiftOf('uczenie', c))} min. Razem: ${sumText(c)} min.`;
    },
    why: 'Zmiana zachowania tuż po wdrożeniu bywa przejściowa (nowość gaśnie) albo dzieje się i bez zmiany (gracze się uczą). Wynik zależy od długości okna, dlatego efekt czyta się według dnia od wdrożenia (lekcje 11.14, 14.19). Uczenie się odróżnisz od trendu po nowych graczach: oni jeszcze się nie nauczyli, więc ich czas nie spada.',
    formulas: stepFormulas, apply: at(6, cfgWith(['nowosc', 'uczenie'], { metric: 'minuty' })),
  },
  {
    id: 'przyjecie', title: 'Zmiana nie objęła wszystkich', controls: ['efekt'],
    what: (s, env) => {
      const c = effCfg(s, env), vis = c.adoption * c.tau, tauTxt = c.tau < 0 ? `(${fmtFixed(c.tau, 1)})` : fmtFixed(c.tau, 1);
      const tail = c.tau !== 0 ? `W wodospadzie: prawdziwy efekt ${fS(c.tau)} ms i przesunięcie ${fS(shiftOf('przyjecie', c))} ms w stronę zera.` : 'Przy efekcie 0 nie pojawia się nic: rozmywać nie ma czego.';
      return `Teraz build naprawdę działa: prawdziwy efekt to ${fmtFixed(c.tau, 1)} ms (suwak „prawdziwy efekt”). W oknie po tylko ${fmtPct(c.adoption)} sesji ma build 1.6, reszta gra na starym kliencie. To [[niepełne przyjęcie]] (incomplete adoption): widoczny efekt = odsetek przyjęcia × prawdziwy efekt = ${fmtFixed(c.adoption, 1)} × ${tauTxt} = ${fS(vis)} ms. ${tail}`;
    },
    why: 'To jedyne zagrożenie z listy, które przy zerowym efekcie nic nie tworzy, za to zaniża prawdziwy efekt. Razem z przeżywalnością pokazuje, że błąd może iść w obie strony. Sprawdziany: odsetek sesji na nowej wersji, analiza według wersji klienta, dawka–efekt (lekcja 11.14).',
    formulas: stepFormulas, apply: at(7, cfgWith(['przyjecie'], { tau: STEP7_EFFECT, adoption: ADOPTION })),
  },
  {
    id: 'razem', title: 'Kilka naraz', predict: predictCombo,
    what: (s, env) => {
      const c = effCfg(s, env);
      return `Włączamy naraz trend, zmianę składu i zmianę pomiaru. Wodospad dodaje przesunięcia ze znakami: ${sumText(c)} ms. Z danych różnica okien wynosi ${fS(dataDiff(s, c))} ms: szum dzienny dokłada swoje.`;
    },
    why: (s, env) => `Zagrożenia się dodają i częściowo znoszą. Wynik ${fS(shownSum(effCfg(s, env)))} ms wygląda jak przekonujący efekt buildu, a składa się wyłącznie z artefaktów.`,
    formulas: stepFormulas, apply: at(8, cfgWith(COMBO_ON)),
    animate: {
      duration: 2.5, lead: 'Wodospad składa się z trzech klocków.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env)
        : viewOf(next, env, { grow: (i, n) => ease(phase(t, i / (n + 1), (i + 1) / (n + 1))) })),
    },
  },
  {
    id: 'lista', title: 'Odpowiedź: lista kontrolna', controls: ['metryka'],
    what: (s) => {
      const dF = dataDiff(s, QUESTION_CFG), dM = dataDiff(s, QUESTION_MIN);
      return `Wracamy do świata z pytania. Czas klatki: ${rowsOf(QUESTION_CFG).rows.map((r) => `${shortName(r.id, QUESTION_CFG)} ${fS(r.value)}`).join(', ')}; razem ${sumText(QUESTION_CFG)} ms (z danych ${fS(dF)} ms). Czas w Arenie: ${rowsOf(QUESTION_MIN).rows.map((r) => `${shortName(r.id, QUESTION_MIN)} ${fS(r.value)}`).join(', ')}; razem ${sumText(QUESTION_MIN)} min (z danych ${fS(dM)} min).\n\nSpadek o ok. ${fmtNum(-r1(expectedDiff(QUESTION_CFG)), 1)} ms i pobyt krótszy o ok. ${fmtNum(-r1(expectedDiff(QUESTION_MIN)), 1)} min zrobiły trend, zmiana składu (mocniejszy sprzęt, nowi gracze z kampanii), zmiana zapisu i uczenie się. Build nie zrobił nic. Tabela u dołu zbiera listę kontrolną: zagrożenie, przesunięcie w tym scenariuszu, sprawdzian i lekcja.`;
    },
    why: 'Przed każdym raportem przed/po przejdź listę: każde zagrożenie ma sprawdzian, który da się zrobić na prawdziwych danych, gdzie prawdy nie znamy. Jedno sprawdzone zagrożenie nie wyklucza pozostałych.',
    formulas: stepFormulas, apply: at(9, QUESTION_CFG, true),
  },
];

const r1 = (x: number): number => Math.round(x * 10) / 10;

const lesson: Lesson<State> = {
  id: '11.4', title: 'Build nic nie zmienił, a wykres spadł — kto to zrobił?', part: 11, level: 'rdzeń', requires: ['11.2'], defaultSeed: DEFAULT_SEED_114,
  question: () => `Build 1.6 trafił do Areny. Porównanie ${fmtInt(WINDOW)} dni przed z ${fmtInt(WINDOW)} dniami po pokazuje spadek średniego czasu klatki o ok. ${fmtNum(-r1(expectedDiff(QUESTION_CFG)), 1)} ms i skrócenie czasu spędzanego w Arenie o ok. ${fmtNum(-r1(expectedDiff(QUESTION_MIN)), 1)} min. Wiemy (to symulacja), że build **nic** nie zmienił. Jakie zjawiska mogły wyprodukować taki „efekt” i czym każde z nich sprawdzić w prawdziwych danych, gdzie prawdy nie znamy?`,
  params: [
    { id: 'p-trend', label: 'trend', kind: 'toggle', default: true },
    { id: 'p-sezon', label: 'sezonowość (okno po: pn–cz)', kind: 'toggle', default: false },
    { id: 'p-sterowniki', label: 'zdarzenie współbieżne (sterowniki)', kind: 'toggle', default: true },
    { id: 'metryka', label: 'Metryka', kind: 'choice', default: 'klatka', options: [{ value: 'klatka', label: 'czas klatki' }, { value: 'minuty', label: 'czas w Arenie' }] },
    { id: 'efekt', label: 'Prawdziwy efekt', kind: 'slider', default: STEP7_EFFECT, min: -2, max: 1, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
