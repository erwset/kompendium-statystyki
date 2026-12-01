/**
 * Lekcja 13.S2 — studium: „Czy 5% sesji wystarczy?”. Siedem etapów: wymagania → dokładność przy 5% → poziom losowania
 * → liczniki lekkie → nadpróbkowanie z wagami → kontrola reprezentatywności → odpowiedź.
 * Tablica wymagań liczona ze wzorów (bez losowania); losowany jest tylko wykres kontroli (4 tygodnie popsutego samplera).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, BASE_RATE, BLOCKS, BROKEN_LOSS, COMMON_IN, COMMON_N, CRASH, DAY_N, DEFAULT_SEED_S2, DENS99, ICC, LOAD_MEDIAN, NEW_SHARE, P99, PLAYERS,
  POSITION_STEP_S, PROPOSAL, Q99, SESSIONS_PER_PLAYER, SHARE_RAW, SHARE_W, STEP_WEEKS, TUNNEL, TUNNEL_N, WEEK_N, WEIGHT, Z,
  compositionCheck, countCheck, deffOf, designAt, drawWeeks, expectedWeek, marginOf, meets, needOf, rowOf, stepNo, type Design, type Week,
} from './model';
import { mainScene, pEq, pctRate, reqText, shareText, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; weeks: readonly Week[] }
const slider = (env: Env): number => Number(env.params.czestosc ?? BASE_RATE * 100) / 100;
const f2 = (x: number): string => fmtFixed(x, 2);
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const pp = (v: number): string => `±${f2(v)} punktu procentowego`;
const verb = (ok: boolean): string => (ok ? 'wystarcza' : 'nie wystarcza');
const REQ = { tydz: rowOf('tydz').req, dzien: rowOf('dzien').req, p99: rowOf('p99').req, tunel: rowOf('tunel').req };

export function lookOf(phase: number, sliderRate: number, weeks: readonly Week[]): Look {
  const design = designAt(phase, sliderRate);
  return {
    stage: phase, design, rows: phase >= 1 ? 1 : 0, bars: phase >= 2 ? 1 : 0, needs: true,
    streams: [phase >= 4 ? 1 : 0, 1, phase >= 5 ? 1 : 0], grow: phase >= 5 ? 1 : 0, weighted: true,
    chart: phase >= 6 ? 1 : 0, weeks, loss: BROKEN_LOSS,
  };
}
const CAPTIONS = [
  `Propozycja działu infrastruktury: pełna telemetria dla ${fmtPct(BASE_RATE)} sesji.`,
  'Kreska w kolorze akcentu: wymóg dokładności metryki.',
  'Pasek: dokładność przy bieżącej częstości. Niebieski mieści się w wymogu, pomarańczowy nie.',
  'Losujemy graczy: retencja przechodzi na niebiesko, pasek odsetka tygodniowego lekko rośnie.',
  'Liczniki lekkie dla 100% sesji: trzy wiersze bez błędu losowania.',
  `Klocek = ok. ${fmtInt(Math.round((TUNNEL_N + COMMON_IN) / BLOCKS))} sesji próby; wysokość = waga. Klocki w kolorze akcentu: awarie w Tunelu.`,
  `Wykres kontroli: ${fmtCount(STEP_WEEKS, 'tydzień', 'tygodnie', 'tygodni')} z popsutym skrótem (w tym losowaniu). Pas: brak alarmu.`,
  'Projekt samplera: trzy strumienie, wagi w rekordzie, codzienna kontrola.',
];
const setup = (env: Env): State => ({ phase: 0, weeks: drawWeeks(env, STEP_WEEKS, BASE_RATE, BROKEN_LOSS) });
const view = (s: State, env: Env): SceneSpec => mainScene(lookOf(s.phase, slider(env), s.weeks), CAPTIONS[s.phase]);
const go = (phase: number) => (s: State): State => ({ ...s, phase });

// ───────────── liczby etapów (bez losowania) ─────────────
const at = (d: Design) => ({ tydz: marginOf('tydz', d), dzien: marginOf('dzien', d), p99: marginOf('p99', d), tunel: marginOf('tunel', d) });
const M5 = at(PROPOSAL);
const NEED = { dzien: needOf('dzien', PROPOSAL), p99: needOf('p99', PROPOSAL), tunel: needOf('tunel', PROPOSAL) };
const PLAYERS_DESIGN = designAt(3, BASE_RATE);
const DEFF = deffOf(PLAYERS_DESIGN), M_PLAYERS = marginOf('tydz', PLAYERS_DESIGN);
const EXP0 = expectedWeek(BASE_RATE, 0), EXPB = expectedWeek(BASE_RATE, BROKEN_LOSS);
const EXP_WEEK: Week = { inOld: EXPB.inOld, inNew: EXPB.inNew, n: EXPB.n };
const CC1 = countCheck([EXP_WEEK], BASE_RATE), SC1 = compositionCheck([EXP_WEEK]);
const CC4 = countCheck(Array<Week>(STEP_WEEKS).fill(EXP_WEEK), BASE_RATE);
const NEW_ALL = PLAYERS * NEW_SHARE;
const FULL_COST = TUNNEL_N + COMMON_IN;

// ───────────── predykcje ─────────────
export const PREDICT_RATE = '13s2-p-czestosc', PREDICT_SHARE = '13s2-p-udzial', PREDICT_CHECK = '13s2-p-kontrola';
const predictRate: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATE, title: 'która metryka jest najdroższa',
  prompt: `Wymagania stoją w tablicy. **Która metryka wymaga największej częstości próbkowania, żeby zmieścić się w swoim wymogu?**`,
  input: { type: 'choice', options: [{ id: 'dzien', text: 'dzienny odsetek awarii' }, { id: 'p99', text: 'p99 czasu ładowania' }, { id: 'tunel', text: 'liczba awarii w Tunelu' }] },
  hints: [
    'Dokładność zależy od tego, ile przypadków niesie informację, a nie od procentu sesji.',
    `Dzień ma ${krotnie(WEEK_N / DAY_N, 0)} mniej sesji niż tydzień. p99 opiera się na najwolniejszym ${fmtPct(1 - Q99)} ładowań, Tunel na ${fmtPct(TUNNEL)} sesji.`,
    `Potrzebne częstości: dzienny odsetek ${pctRate(NEED.dzien.rate)}, p99 ${pctRate(NEED.p99.rate)}, Tunel ${pctRate(NEED.tunel.rate)}.`,
  ],
  explanation: `Najdroższa jest liczba awarii w Tunelu: wymóg ${reqText('tunel', REQ.tunel)} tej liczby przy zdarzeniu z ${fmtPct(TUNNEL)} sesji wymaga ${pctRate(NEED.tunel.rate)} sesji.`,
  reveal: (answer) => {
    const ok = answer === 'tunel';
    const comment = ok
      ? `Dobrze. Rzadkie zdarzenie z wymogiem względnym jest najdroższe: przy ${fmtPct(BASE_RATE)} w próbie byłoby ${fmtInt(TUNNEL_N * BASE_RATE)} awarii w Tunelu, a do ${reqText('tunel', REQ.tunel)} trzeba ich zobaczyć kilka razy więcej.`
      : answer === 'p99'
        ? `Kusi, bo p99 to skrajny ogon. Ale wymóg ${reqText('p99', REQ.p99)} jest szeroki w porównaniu z tym, jak gęsto leżą ładowania przy p99: wystarcza ${pctRate(NEED.p99.rate)} sesji. Tunel ma ten sam ${fmtPct(TUNNEL)}, ale wymóg ${reqText('tunel', REQ.tunel)} samej liczby awarii wymaga ${pctRate(NEED.tunel.rate)} sesji.`
        : `Kusi, bo dzień ma mniej sesji. Wystarcza jednak ${pctRate(NEED.dzien.rate)}; Tunel wymaga ${pctRate(NEED.tunel.rate)}.`;
    return { truthText: `liczba awarii w Tunelu: ${pctRate(NEED.tunel.rate)} sesji (dzienny odsetek ${pctRate(NEED.dzien.rate)}, p99 ${pctRate(NEED.p99.rate)})`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'tunel', wrong: 'p99' },
};
/** Ocena predykcji udziału bez wag (w procentach): nazwana pomyłka „1%” zawsze „daleko”. */
export function shareVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - SHARE_RAW * 100);
  if (d <= 1) return 'trafione';
  if (Math.abs(g - SHARE_W * 100) <= 1) return 'daleko';
  return d <= 4 ? 'blisko' : 'daleko';
}
const predictShare: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHARE, title: 'udział Tunelu bez wag',
  prompt: `Do pełnej telemetrii trafią wszystkie sesje z awarią w Tunelu (${fmtInt(TUNNEL_N)} w tygodniu, ${fmtPct(TUNNEL)} sesji) i ${fmtPct(BASE_RATE)} pozostałych. **Jaki udział sesji z awarią w Tunelu pokaże próba, jeśli zapomnimy o wagach?** Wpisz w procentach.`,
  input: { type: 'number', min: 0, max: 30, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Policz, ile sesji każdego rodzaju trafi do próby.',
    `Pozostałych sesji jest ${fmtInt(COMMON_N)}; do próby trafia ${fmtPct(BASE_RATE)} z nich.`,
    `udział = ${fmtInt(TUNNEL_N)} / (${fmtInt(TUNNEL_N)} + ${fmtInt(COMMON_IN)}) = ${fmtInt(TUNNEL_N)} / ${fmtInt(FULL_COST)} = ${shareText(SHARE_RAW)}`,
  ],
  explanation: `Bez wag każda sesja liczy się raz, a Tunel wszedł w całości: ${shareText(SHARE_RAW)} zamiast ${shareText(SHARE_W)}.`,
  reveal: (answer) => {
    const g = Number(answer), v = shareVerdict(g);
    const comment = Math.abs(g - SHARE_W * 100) <= 1
      ? `To prawdziwy udział w Stacji. Próba wzięła jednak wszystkie awarie w Tunelu i tylko ${fmtPct(BASE_RATE)} reszty, więc bez wag Tunel jest w niej ${krotnie(SHARE_RAW / SHARE_W)} za często.`
      : v === 'trafione' ? 'Dobrze: wzięcie wszystkich rzadkich sesji zawyża ich udział, dopóki nie wrócą wagi.'
        : `Policz z liczb: ${fmtInt(TUNNEL_N)} sesji Tunelu na ${fmtInt(FULL_COST)} sesji próby.`;
    return { truthText: shareText(SHARE_RAW), verdict: v, comment };
  },
  samples: { correct: Math.round(SHARE_RAW * 1000) / 10, wrong: Math.round(SHARE_W * 1000) / 10 },
};
const predictCheck: PredictTask = {
  kind: 'predykcja', id: PREDICT_CHECK, title: 'który sprawdzian pierwszy',
  prompt: `Skrót samplera gubi ${fmtPct(BROKEN_LOSS)} nowych graczy (nowi to ${fmtPct(NEW_SHARE)} graczy tygodnia). Codziennie działają dwa sprawdziany z progiem ${fmtNum(ALPHA, 2)}. **Który pierwszy wykryje usterkę?**`,
  input: { type: 'choice', options: [{ id: 'liczebnosc', text: 'liczebność próby' }, { id: 'sklad', text: 'skład według nowych graczy' }, { id: 'oba', text: 'oba w tym samym tygodniu' }] },
  hints: [
    'Policz, ilu graczy ubędzie z próby, i porównaj to z tym, jak bardzo zmieni się udział nowych.',
    `Oczekiwane: ${fmtInt(EXP0.n)} graczy w próbie, w tym ${fmtInt(EXP0.inNew)} nowych. Usterka zabiera ${fmtInt(EXP0.n - EXPB.n)} z nich.`,
    `Liczebność: ${fmtInt(EXPB.n)} z ${fmtInt(EXP0.n)}, ${pEq(CC1.p)}. Skład: nowych ${fmtFixed((100 * EXPB.inNew) / EXPB.n, 1)}% zamiast ${fmtPct(NEW_SHARE)}, ${pEq(SC1.p)}.`,
  ],
  explanation: 'Usterka gubiąca małą grupę ledwie zmienia liczebność, za to mocno zmienia skład. Sprawdzian składu alarmuje już w pierwszym tygodniu.',
  reveal: (answer) => {
    const ok = answer === 'sklad';
    return {
      truthText: `skład: ${pEq(SC1.p)} już w pierwszym tygodniu; liczebność: ${pEq(CC1.p)} (wartości oczekiwane)`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? `Dobrze. Z próby ubyło tylko ${fmtPct((EXP0.n - EXPB.n) / EXP0.n)} graczy, ale udział nowych spadł z ${fmtPct(NEW_SHARE)} do ${fmtFixed((100 * EXPB.inNew) / EXPB.n, 1)}%.`
        : `Z próby ubyło tylko ${fmtPct((EXP0.n - EXPB.n) / EXP0.n)} graczy, niewiele ponad przypadek; udział nowych spadł za to z ${fmtPct(NEW_SHARE)} do ${fmtFixed((100 * EXPB.inNew) / EXPB.n, 1)}% i to on alarmuje.`,
    };
  },
  samples: { correct: 'sklad', wrong: 'liczebnosc' },
};

// ───────────── wzory ─────────────
function propFormula(id: 'tydz' | 'dzien', d: Design): LiveFormula {
  const row = rowOf(id), n = d.rate * row.population, m = marginOf(id, d);
  return { result: term(`dokładność: ${row.name} [pkt proc.]`, m, f2(m), meets(id, d) ? 'spelnione' : 'niespelnione'),
    expr: [`${fmtNum(Z, 2)} × √(`, term('odsetek awarii', CRASH, fmtNum(CRASH, 2)), '× (1 −', term('odsetek awarii', CRASH, fmtNum(CRASH, 2)), ') /', term('sesje w próbie', n, fmtInt(n)), ') × √(1 −', term('częstość', d.rate, fmtNum(d.rate, 2)), ') × 100'] };
}
function p99Formula(d: Design): LiveFormula {
  const n = d.rate * WEEK_N, m = marginOf('p99', d);
  return { result: term('dokładność p99 [s]', m, f2(m), meets('p99', d) ? 'spelnione' : 'niespelnione'),
    expr: [`${fmtNum(Z, 2)} × √(`, term('udział poniżej p99', Q99, fmtNum(Q99, 2)), '× (1 −', term('udział poniżej p99', Q99, fmtNum(Q99, 2)), ') /', term('sesje w próbie', n, fmtInt(n)), ') × √(1 −', term('częstość', d.rate, fmtNum(d.rate, 2)), ') /', term('gęstość w p99 [na s]', DENS99, fmtFixed(DENS99, 5))] };
}
function tunnelFormula(d: Design): LiveFormula {
  const ev = d.rate * TUNNEL_N, m = marginOf('tunel', d);
  return { result: term('dokładność względna Tunelu [%]', m, fmtFixed(m, 0), meets('tunel', d) ? 'spelnione' : 'niespelnione'),
    expr: [`${fmtNum(Z, 2)} × √((1 −`, term('udział Tunelu', TUNNEL, fmtNum(TUNNEL, 2)), ') /', term('awarie Tunelu w próbie', ev, fmtInt(ev)), ') × √(1 −', term('częstość', d.rate, fmtNum(d.rate, 2)), ') × 100'] };
}
const chiExpr = (o: number[], e: number[], labels: string[]): (string | FormulaTerm)[] => o.flatMap((v, i) => [
  i ? '+ (' : '(', term(labels[i], v, fmtInt(v)), '−', term(`oczekiwane: ${labels[i]}`, e[i], fmtInt(e[i])), ')² /', term(`oczekiwane: ${labels[i]}`, e[i], fmtInt(e[i])),
]);

// ───────────── teksty zależne od suwaka i losowania ─────────────
function accuracyText(d: Design): string {
  const n = d.rate * WEEK_N, nd = d.rate * DAY_N, m = at(d);
  return `Liczymy dokładność każdej metryki przy częstości ${fmtPct(d.rate)} sesji. Mnożnik ${fmtNum(Z, 2)} daje przedział 95% (lekcja 5.20 zaokrągla go do 2). **Odsetek tygodniowo:** ${fmtInt(n)} sesji, dokładność ${fmtNum(Z, 2)} × √(${fmtNum(CRASH, 2)} × (1 − ${fmtNum(CRASH, 2)}) / ${fmtInt(n)}) × √(1 − ${fmtNum(d.rate, 2)}) = ${pp(m.tydz)}: ${verb(meets('tydz', d))}. **Dziennie:** ${fmtInt(nd)} sesji, ${pp(m.dzien)}: ${verb(meets('dzien', d))}. **p99 ładowania:** błąd percentyla = ${fmtNum(Z, 2)} × √(${fmtNum(Q99, 2)} × (1 − ${fmtNum(Q99, 2)}) / ${fmtInt(n)}) × √(1 − ${fmtNum(d.rate, 2)}) / gęstość w p99 (${fmtFixed(DENS99, 5)} na sekundę) = ±${f2(m.p99)} s: ${verb(meets('p99', d))}. [[gęstość prawdopodobieństwa|Gęstość]] w p99 mówi, jak gęsto leżą ładowania w okolicy p99: w jednosekundowym pasie przy ${fmtNum(P99, 1)} s jest ok. ${fmtNum(DENS99 * 100, 1)}% ładowań. Im rzadziej tam leżą, tym bardziej p99 przesuwa się, gdy w próbie zabraknie kilku wolnych ładowań. **Tunel:** ${fmtCount(d.rate * TUNNEL_N, 'awaria', 'awarie', 'awarii')} w próbie, dokładność względna ±${fmtFixed(m.tunel, 0)}%: ${verb(meets('tunel', d))}. Ostatni czynnik, √(1 − częstość), to [[poprawka na skończoną populację]]: im większa część Stacji jest w próbie, tym mniej zostaje do zgadywania. Kolumna „potrzeba” odwraca rachunek. Przesuń suwak częstości i patrz, kiedy paski zmieniają kolor.`;
}
function checkSentence(ws: readonly Week[]): string {
  const c1 = countCheck(ws.slice(0, 1), BASE_RATE), s1 = compositionCheck(ws.slice(0, 1));
  const alarm = (c: { alarm: boolean }): string => (c.alarm ? 'alarm' : 'bez alarmu');
  return `Wykres pokazuje ${fmtCount(ws.length, 'tydzień', 'tygodnie', 'tygodni')} wylosowane z tym samym popsutym samplerem. W tym losowaniu w tygodniu 1: liczebność ${fmtInt(ws[0].n)}, ${pEq(c1.p)} (${alarm(c1)}); nowych ${fmtInt(ws[0].inNew)} z ${fmtInt(ws[0].n)}, ${pEq(s1.p)} (${alarm(s1)}).`;
}

const steps: Array<Step<State>> = [
  { id: 'wymagania', title: 'Wymagania jako dokładności',
    what: `Zamieniamy listę raportów na tablicę metryk. Każda dostaje [[definicja metryki|definicję]] (co liczymy, na czym i w jakim oknie) i wymaganą [[dokładność oszacowania|dokładność]], czyli połowę szerokości przedziału 95%. **Odsetek awarii tygodniowo:** sesje z awarią / sesje tygodnia, wymóg ±${fmtFixed(REQ.tydz, 1)} punktu procentowego. **Dziennie:** to samo na ${fmtInt(DAY_N)} sesjach dnia, wymóg ±${fmtFixed(REQ.dzien, 1)} punktu procentowego. **p99 czasu ładowania:** czas, którego nie przekracza ${fmtPct(Q99)} ładowań tygodnia, wymóg ±${fmtNum(REQ.p99, 1)} s. **Awarie w Tunelu:** liczba sesji z awarią w Tunelu w tygodniu (ok. ${fmtInt(TUNNEL_N)}), wymóg ${reqText('tunel', REQ.tunel)} tej liczby. **Retencja D7:** odsetek graczy, którzy wracają 7 dni po pierwszej sesji; potrzebuje wszystkich sesji gracza. **Mapy ruchu:** gęstość pozycji w strefach; nie mają liczbowego wymogu, a ${fmtPct(BASE_RATE)} sesji daje tysiące tras tygodniowo.`,
    why: '„Czy 5% wystarczy” nie ma odpowiedzi bez pytania „do czego”. Ta sama próba bywa za duża dla jednej metryki i za mała dla drugiej. Od teraz każdą metrykę sprawdzamy osobno, a kreska w kolorze akcentu to jej wymóg.',
    apply: go(1) },
  { id: 'dokladnosc', title: `Dokładność przy ${fmtPct(BASE_RATE)}`, predict: predictRate, controls: ['czestosc'],
    what: (_s, env) => accuracyText(designAt(2, slider(env))),
    why: `Rzadkie zdarzenia i skrajne percentyle kosztują wielokrotnie więcej niż odsetki z dużych grup. Przy ${fmtPct(BASE_RATE)} p99 opiera się na ok. ${fmtInt(WEEK_N * BASE_RATE * (1 - Q99))} najwolniejszych ładowaniach z ${fmtInt(WEEK_N * BASE_RATE)}, a Tunel na ${fmtInt(TUNNEL_N * BASE_RATE)} awariach. Wystarcza tylko tygodniowy odsetek (${pp(M5.tydz)}); dzienny potrzebuje ${pctRate(NEED.dzien.rate)}, p99 ${pctRate(NEED.p99.rate)}, Tunel ${pctRate(NEED.tunel.rate)}. Zanim podniesiemy częstość, ustalmy, co właściwie losujemy.`,
    formulas: (_s, env) => { const d = designAt(2, slider(env)); return [propFormula('tydz', d), propFormula('dzien', d), p99Formula(d), tunnelFormula(d)]; },
    apply: go(2) },
  { id: 'poziom', title: 'Poziom losowania: gracze, nie sesje', controls: ['czestosc'],
    what: (_s, env) => {
      const d = designAt(3, slider(env)), m0 = marginOf('tydz', { ...d, players: false }), m1 = marginOf('tydz', d);
      return `Retencja D7 potrzebuje wszystkich sesji gracza. Przy losowaniu ${fmtPct(BASE_RATE)} sesji gracz, który grał 4 razy, ma w próbie komplet z szansą ${fmtNum(BASE_RATE, 2)}⁴, czyli praktycznie nigdy ([[poziom losowania]], lekcja 5.6). Losujemy więc graczy: [[próbkowanie przez skrót]] identyfikatora gracza z [[sól|solą]] daje każdemu graczowi jedną stałą decyzję na wszystkie jego sesje (lekcja 5.5). Cena: sesje jednego gracza są do siebie podobne (korelacja awarii ${fmtNum(ICC, 2)}), więc [[efekt schematu]] = 1 + (${fmtNum(SESSIONS_PER_PLAYER, 1)} − 1) × ${fmtNum(ICC, 2)} = ${fmtNum(DEFF, 2)}. Odsetek tygodniowo przy ${fmtPct(d.rate)}: ${pp(m1)} zamiast ${pp(m0)}, więc ${verb(meets('tydz', d))}. Efekt schematu liczymy dla metryk awarii; czasu ładowania model nie wiąże z graczem. Retencja przechodzi na niebiesko.`;
    },
    why: `Poziom losowania wybiera najbardziej wymagająca metryka, tu retencja. Jego koszt w precyzji da się policzyć: przy ${fmtPct(BASE_RATE)} odsetek tygodniowo ma ${pp(M_PLAYERS)} i dalej mieści się w wymogu. Dzienny odsetek, p99 i Tunel wciąż są za słabe, a podnoszenie częstości pełnej telemetrii dla nich byłoby drogie. Etap ${stepNo('liczniki')} szuka innej drogi.`,
    formulas: (_s, env) => {
      const d = designAt(3, slider(env)), m0 = marginOf('tydz', { ...d, players: false }), m1 = marginOf('tydz', d);
      return [
        { result: term('efekt schematu', DEFF, fmtNum(DEFF, 2)), expr: ['1 + (', term('sesje na gracza', SESSIONS_PER_PLAYER, fmtNum(SESSIONS_PER_PLAYER, 1)), '− 1) ×', term('korelacja awarii', ICC, fmtNum(ICC, 2))] },
        { result: term('dokładność tygodniowo, losowanie graczy [pkt proc.]', m1, f2(m1), meets('tydz', d) ? 'spelnione' : 'niespelnione'), expr: [term('dokładność przy losowaniu sesji', m0, f2(m0)), '× √', term('efekt schematu', DEFF, fmtNum(DEFF, 2))] },
      ];
    },
    apply: go(3) },
  { id: 'liczniki', title: 'Nie wszystko musi być w próbie',
    what: `Dzienny odsetek awarii i p99 ładowania potrzebują tylko jednej liczby na sesję: czy była awaria, w której strefie, ile trwało ładowanie i ile trwała sesja. Takie liczniki lekkie zapisujemy dla 100% sesji ([[zapis zagregowany]], lekcja 5.13): kilka liczb zamiast tysięcy próbek pozycji. Dzienny odsetek i p99 liczymy więc z pełnych danych, bez błędu losowania; licznik ma też strefę awarii, więc liczba awarii w Tunelu przestaje zależeć od próby. Pozycje co ${fmtNum(POSITION_STEP_S, 1)} s, czyli ciężka telemetria, zostają w próbie ${fmtPct(BASE_RATE)} graczy.`,
    why: `Próbkowanie jest odpowiedzią na koszt. Tam, gdzie kosztu nie ma, próba tylko dokłada błąd losowania. Zostaje analiza pozycji przed awarią w Tunelu: liczniki nie mają pozycji, a w próbie ${fmtPct(BASE_RATE)} graczy byłoby ok. ${fmtInt(TUNNEL_N * BASE_RATE)} takich sesji.`,
    apply: go(4) },
  { id: 'wagi', title: 'Nadpróbkowanie z wagami', predict: predictShare,
    what: `Do analizy pozycji przed awarią w Tunelu zapisujemy pełną telemetrię wszystkich takich sesji: ${fmtInt(TUNNEL_N)} w tygodniu, szansa wylosowania 1. O zapisie decydujemy po zakończeniu sesji ([[decyzja na końcu śladu]], lekcja 5.11). Pozostałe ${fmtInt(COMMON_N)} sesji trafia do pełnej telemetrii z szansą ${fmtPct(BASE_RATE)}, czyli ok. ${fmtInt(COMMON_IN)}. To [[nadpróbkowanie]]. W próbie jest ${fmtInt(TUNNEL_N)} + ${fmtInt(COMMON_IN)} = ${fmtInt(FULL_COST)} sesji, a udział awarii w Tunelu bez wag: ${fmtInt(TUNNEL_N)} / ${fmtInt(FULL_COST)} = ${shareText(SHARE_RAW)}. [[waga|Waga]] = 1 / [[szansa wylosowania]]: 1 dla Tunelu, 1 / ${fmtNum(BASE_RATE, 2)} = ${fmtInt(WEIGHT)} dla reszty. Z wagami: ${fmtInt(TUNNEL_N)} / (${fmtInt(TUNNEL_N)} + ${fmtInt(WEIGHT)} × ${fmtInt(COMMON_IN)}) = ${fmtInt(TUNNEL_N)} / ${fmtInt(TUNNEL_N + WEIGHT * COMMON_IN)} = ${shareText(SHARE_W)}, czyli prawdziwy udział. Zastrzeżenie: sesja, której awaria przerwała wysyłkę, nie trafi nigdzie ([[utrata logów przy awarii]], lekcja 5.12); wyłapią to liczniki serwera.`,
    why: `Szansa wylosowania musi być zapisana przy rekordzie. Bez niej każda średnia z próby jest obciążona: awarie w Tunelu ważyłyby tyle co zwykłe sesje i udawałyby ${shareText(SHARE_RAW)} ruchu. Projekt jest gotowy; zostaje pytanie, skąd będziemy wiedzieć, że sampler działa.`,
    formulas: () => [
      { result: term('udział bez wag', SHARE_RAW, shareText(SHARE_RAW), 'niespelnione'), expr: [term('sesje Tunelu', TUNNEL_N, fmtInt(TUNNEL_N), 'tunel'), '/ (', term('sesje Tunelu', TUNNEL_N, fmtInt(TUNNEL_N), 'tunel'), '+', term('pozostałe w próbie', COMMON_IN, fmtInt(COMMON_IN), 'reszta'), ') × 100'] },
      { result: term('udział z wagami', SHARE_W, shareText(SHARE_W), 'spelnione'), expr: [term('sesje Tunelu × waga 1', TUNNEL_N, fmtInt(TUNNEL_N), 'tunel'), '/ (', term('sesje Tunelu', TUNNEL_N, fmtInt(TUNNEL_N), 'tunel'), '+', term('waga', WEIGHT, fmtInt(WEIGHT)), '×', term('pozostałe w próbie', COMMON_IN, fmtInt(COMMON_IN), 'reszta'), ') × 100'] },
    ],
    apply: go(5),
    animate: { duration: 1.6, lead: 'Klocki próby rosną: wysokość klocka to jego waga.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env)
        : mainScene({ ...lookOf(next.phase, slider(env), next.weeks), grow: ease(t) }, CAPTIONS[next.phase])) } },
  { id: 'kontrola', title: 'Kontrola reprezentatywności', predict: predictCheck,
    what: (s) => `Symulujemy usterkę: skrót liczony z identyfikatora bez wiodących zer gubi ${fmtPct(BROKEN_LOSS)} nowych graczy. W tygodniu gra ${fmtInt(PLAYERS)} graczy, w tym ${fmtInt(NEW_ALL)} nowych (${fmtPct(NEW_SHARE)}, wiemy to z logów logowania). Oczekiwane w próbie: ${fmtInt(EXP0.n)} graczy, w tym ${fmtInt(EXP0.inNew)} nowych. Z usterką: ${fmtInt(EXPB.inOld)} + ${fmtNum(1 - BROKEN_LOSS, 1)} × ${fmtInt(EXP0.inNew)} = ${fmtInt(EXPB.n)}. **Liczebność** ([[niezgodność proporcji próby]]): [[statystyka chi-kwadrat zgodności|chi-kwadrat]] ${f2(CC1.statistic)}, ${pEq(CC1.p)}, więc przy progu ${fmtNum(ALPHA, 2)} milczy. **Skład** ([[reprezentatywność]]): nowych w próbie ${fmtInt(EXPB.inNew)} z ${fmtInt(EXPB.n)}, czyli ${fmtFixed((100 * EXPB.inNew) / EXPB.n, 1)}% zamiast ${fmtPct(NEW_SHARE)}; chi-kwadrat ${f2(SC1.statistic)}, ${pEq(SC1.p)}: alarm już w pierwszym tygodniu. Po ${fmtCountCase(STEP_WEEKS, 'tygodniu', 'tygodniach')} liczebność też alarmuje (${fmtInt(EXPB.n * STEP_WEEKS)} z ${fmtInt(EXP0.n * STEP_WEEKS)}, ${pEq(CC4.p)}). ${checkSentence(s.weeks)}`,
    why: `Usterka, która gubi małą grupę, ledwie rusza liczebność (ubywa ${fmtInt(EXP0.n - EXPB.n)} z ${fmtInt(EXP0.n)}), za to mocno zmienia skład. Kontrola musi patrzeć na cechy, które znamy dla wszystkich graczy z logów logowania: nowi gracze, sprzęt, platforma. Każdy sprawdzian z progiem ${fmtNum(ALPHA, 2)} fałszywie alarmuje średnio raz na ${fmtInt(1 / ALPHA)} sprawdzeń, więc przy wielu codziennych sprawdzianach pojedynczy alarm trzeba potwierdzić ([[problem wielokrotnych porównań]], lekcja 7.8).`,
    formulas: () => [
      { result: term('chi-kwadrat liczebności', CC1.statistic, f2(CC1.statistic), 'zgodne'), expr: chiExpr([EXPB.n, PLAYERS - EXPB.n], [EXP0.n, PLAYERS - EXP0.n], ['w próbie', 'poza próbą']) },
      { result: term('chi-kwadrat składu', SC1.statistic, f2(SC1.statistic), 'odchylenie'), expr: chiExpr([EXPB.inNew, EXPB.inOld], [EXPB.n * NEW_SHARE, EXPB.n * (1 - NEW_SHARE)], ['nowi w próbie', 'starzy w próbie']) },
    ],
    apply: go(6) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: `**${fmtPct(BASE_RATE)} graczy wystarcza** na tygodniowy odsetek awarii (${pp(M_PLAYERS)} z efektem schematu), mapy ruchu i retencję. **Nie wystarcza** na dzienny odsetek, p99 ładowania i rzadkie awarie (w etapie ${stepNo('dokladnosc')}: ${pp(M5.dzien)}, ±${f2(M5.p99)} s, ±${fmtFixed(M5.tunel, 0)}%). **Projekt:** (1) liczniki lekkie dla 100% sesji: dzienny odsetek, p99, liczba awarii w Tunelu; (2) pełna telemetria dla ${fmtPct(BASE_RATE)} graczy wybieranych skrótem identyfikatora z solą; (3) sesje z awarią w Tunelu zawsze w pełnej telemetrii z wagą 1, pozostałe z wagą ${fmtInt(WEIGHT)}, wagi zapisane w rekordzie; (4) codzienna kontrola liczebności i składu (nowi gracze, sprzęt, platforma) względem logów logowania. Pełna telemetria kosztuje ${fmtInt(TUNNEL_N)} + ${fmtNum(BASE_RATE, 2)} × ${fmtInt(COMMON_N)} = ${fmtInt(FULL_COST)} sesji tygodniowo, czyli ${fmtFixed((100 * FULL_COST) / WEEK_N, 1)}% sesji.`,
    why: 'Odpowiedź na pytanie studium brzmi „zależy od metryki”: ten sam budżet wystarcza na jedne pytania i nie wystarcza na inne. Sampler zaprojektowany od wymagań kosztuje niewiele więcej niż proponowany, a jego usterki wychodzą w codziennej kontroli składu, zanim zepsują raporty.',
    formulas: () => [{ result: term('pełna telemetria [sesji na tydzień]', FULL_COST, fmtInt(FULL_COST)), expr: [term('sesje z awarią w Tunelu', TUNNEL_N, fmtInt(TUNNEL_N), 'tunel'), '+', term('częstość', BASE_RATE, fmtNum(BASE_RATE, 2)), '×', term('pozostałe sesje', COMMON_N, fmtInt(COMMON_N), 'reszta')] }],
    apply: go(7) },
];

const lesson: Lesson<State> = {
  id: '13.S2', title: `Czy ${fmtPct(BASE_RATE)} sesji wystarczy?`, part: 13, level: 'rdzeń', requires: ['5.20', '5.23'], defaultSeed: DEFAULT_SEED_S2,
  question: `**Budżet na pełną telemetrię: ${fmtPct(BASE_RATE)} sesji. Na które pytania to wystarczy, a na które nie?**\n\nPełna telemetria (pozycje co ${fmtNum(POSITION_STEP_S, 1)} s, zdarzenia, czasy klatek) kosztuje, więc dział infrastruktury proponuje zapisywać ją dla ${fmtPct(BASE_RATE)} sesji. Stacja ma tygodniowo ok. ${fmtInt(WEEK_N)} sesji od ${fmtInt(PLAYERS)} graczy. Raporty potrzebują: tygodniowego i dziennego odsetka awarii (ok. ${fmtPct(CRASH)}) z dokładnością ±${fmtNum(REQ.tydz, 1)} punktu procentowego, p99 czasu ładowania (ok. ${fmtNum(P99, 1)} s przy medianie ${fmtInt(LOAD_MEDIAN)} s) z dokładnością ±${fmtNum(REQ.p99, 1)} s, analizy awarii w Tunelu (${fmtPct(TUNNEL)} sesji), retencji graczy i map ruchu. Czy ${fmtPct(BASE_RATE)} wystarczy? I jak zaprojektować sampler, żeby wystarczyło na jak najwięcej, a jego usterki wychodziły od razu?`,
  params: [{ id: 'czestosc', label: 'Częstość próbkowania', kind: 'slider', default: BASE_RATE * 100, min: 1, max: 50, step: 1, format: (v) => `${fmtInt(v)}%` }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
