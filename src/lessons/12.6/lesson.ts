import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import type { TransitionTable, ZoneVisitRecord } from '../../stats/spatial';
import { DEFAULT_ZONE_CHAIN, ZONE_IDS, chainMatrix, type ZoneId } from '../../world';
import {
  ARC_OPTIONS, ARENA, ARENA_MEAN, ARENA_MIN, DEFAULT_SEED_X, N_SESSIONS, SAMPLE_STEP_S, TRUE_MEDIAN, TUNNEL,
  bestArcOptions, drawWeek, topArcs, dwellOf, exampleSession, exitsFrom, flowCount, flowTable, medianVerdict, zoneTimes,
  type Dwell, type Week,
} from './model';
import { ciText, medianOverlay, panelScene, pct1, planScene, przejsc, sek, sesji, transitionOverlay, wizyt, zoneName } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; week: Week }
export const TOP = 'gora';
const LN2 = fmtFixed(Math.LN2, 4);
const ADD = ARENA_MEAN - ARENA_MIN;
/** „10 + 0,6931 × 80 = 65,45 s, czyli ok. 65,5 s” — wynik z pokazanej stałej */
const TRUTH_CALC = `${fmtInt(ARENA_MIN)} + ${LN2} × ${fmtInt(ADD)} = ${fmtFixed(ARENA_MIN + Number(Math.LN2.toFixed(4)) * ADD, 2)} s, czyli ok. ${sek(TRUE_MEDIAN)}`;
/** Opis modelu czasu wizyty (krok 5). */
const MODEL_TEXT = `Dane pochodzą z modelu: wizyta w Arenie trwa ${fmtInt(ARENA_MIN)} s plus losowy dodatek, średnio ${fmtInt(ADD)} s, a dodatek „nie pamięta”, ile już trwał. Przy takim czasie oczekiwania połowa dodatków jest krótsza niż ${LN2} × średni dodatek, więc prawdziwa mediana = ${TRUTH_CALC}.`;

// ───────────────────────────── wielkości pochodne (pamięć podręczna) ─────────────────────────────

export interface Derived { d: Dwell; t: TransitionTable; times: number[]; ex: number; nVisits: number }
const cache = new WeakMap<Week, Derived>();
export function derived(s: State): Derived {
  let r = cache.get(s.week);
  if (!r) {
    const v = s.week.visits;
    r = { d: dwellOf(v, ARENA), t: flowTable(v), times: zoneTimes(v), ex: exampleSession(v), nVisits: v.reduce((a, b) => a + b.length, 0) };
    cache.set(s.week, r);
  }
  return r;
}

const ZONE_ORDER = ZONE_IDS;
const argmaxAll = (xs: readonly number[]): number[] => { const m = Math.max(...xs); return xs.map((x, i) => (x === m ? i : -1)).filter((i) => i >= 0); };
const zonesText = (ks: number[]): string => fmtList(ks.map((k) => zoneName(ZONE_ORDER[k])), 'i');
/** Para drzwi z największą sumą przejść w obie strony (wszystkie przy remisie). */
export function topPairs(t: TransitionTable): Array<[ZoneId, ZoneId]> {
  const pairs: Array<[ZoneId, ZoneId]> = [];
  ZONE_IDS.forEach((a, i) => ZONE_IDS.forEach((b, j) => { if (j > i && flowCount(t, a, b) + flowCount(t, b, a) > 0) pairs.push([a, b]); }));
  const sums = pairs.map(([a, b]) => flowCount(t, a, b) + flowCount(t, b, a));
  return argmaxAll(sums).map((k) => pairs[k]);
}
const exampleArena = (s: State): ZoneVisitRecord => s.week.visits[derived(s).ex].find((v) => v.zone === ARENA && !v.censored)!;
const P = chainMatrix(DEFAULT_ZONE_CHAIN);
const ARENA_TO_TUNNEL_MODEL = P[ZONE_IDS.indexOf(ARENA)][ZONE_IDS.indexOf(TUNNEL)];

// ───────────────────────────── obrazy ─────────────────────────────

const top = (env: Env): boolean => env.params[TOP] === true;
function exampleTable(s: State): SceneSpec['overlays'] {
  const vs = s.week.visits[derived(s).ex];
  return [{
    kind: 'table', id: 'sesja', placement: 'full', title: `Sesja nr ${fmtInt(derived(s).ex + 1)}: próbki co ${fmtInt(SAMPLE_STEP_S)} s sklejone w wizyty`,
    columns: ['wizyta', 'strefa', 'próbek', 'wejście', 'wyjście', 'długość'],
    rows: vs.map((v, i) => ({ header: `${i + 1}.`, cells: [
      { text: zoneName(v.zone as string) },
      { text: fmtInt(Math.round(v.duration / SAMPLE_STEP_S)) },
      { text: `${fmtInt(v.enter)} s` },
      v.censored ? { text: 'brak (koniec sesji)', tag: 'urwana', strong: true } : { text: `${fmtInt(v.exit)} s` },
      v.censored ? { text: `co najmniej ${fmtInt(v.duration)} s`, tag: 'urwana', strong: true } : { text: `${fmtInt(v.duration)} s` },
    ] })),
  }];
}

function pairsOverlay(t: TransitionTable): SceneSpec['overlays'] {
  const pairs: Array<[ZoneId, ZoneId]> = [['hol', 'galeria'], ['hol', 'taras'], ['hol', 'tunel'], ['galeria', 'warsztat'], ['warsztat', 'arena'], ['tunel', 'arena']];
  return [{ kind: 'table', id: 'pary', placement: 'corner', title: 'Liczba przejść przez drzwi', columns: ['drzwi', 'tam', 'z powrotem'],
    rows: pairs.map(([a, b]) => ({ header: `${zoneName(a)} → ${zoneName(b)}`, cells: [{ text: fmtInt(flowCount(t, a, b)) }, { text: fmtInt(flowCount(t, b, a)) }] })) }];
}

const panelTitle = (d: Dwell): string => `Wizyty w Arenie: ${fmtInt(d.n)}`;
function view(s: State, env: Env): SceneSpec {
  const r = derived(s), p = s.phase;
  if (p <= 0) return planScene({ top: top(env), caption: 'Plan Stacji: sześć stref. Za chwilę zamienimy próbki pozycji na wizyty.' });
  if (p === 1) return planScene({ top: top(env), overlays: exampleTable(s), caption: 'Kolejne próbki w tej samej strefie to jedna wizyta. Ostatnią urwał koniec sesji.' });
  if (p === 2) return planScene({ top: top(env), overlays: [transitionOverlay(r.t, 'tabela', 'full', [ARENA, TUNNEL])], caption: 'Odsetki w wierszu sumują się do 100%. Koniec sesji to osobna kolumna, nie przejście.' });
  if (p === 3) return planScene({ top: top(env), table: r.t, times: r.times, overlays: pairsOverlay(r.t), caption: 'Łuk = kierunek przejścia (grot na końcu); grubszy i wyższy = więcej przejść. Słupek = łączny czas w strefie.' });
  if (p === 4) return panelScene(r.d, { phase: 'linie', title: panelTitle(r.d), caption: 'Każda linia to jedna wizyta w Arenie, od wejścia do wyjścia albo do urwania.' });
  if (p === 5) return panelScene(r.d, { phase: 'mediany', title: panelTitle(r.d), overlays: [medianOverlay(r.d, false)], caption: 'Szara schodkowa: odsetek trwających, gdy urwane liczymy jak wyjścia. Pionowe kreski: mediany.' });
  if (p === 6) return panelScene(r.d, { phase: 'km', curtain: r.d.km, title: panelTitle(r.d), overlays: [medianOverlay(r.d, true)], caption: 'Niebieska schodkowa: krzywa Kaplana–Meiera. Kurtyna stanęła tam, gdzie krzywa spadła do 0,5.' });
  return planScene({ top: top(env), table: r.t, times: r.times, overlays: [medianOverlay(r.d, true)], caption: 'Dwie mapy naraz: łuki to liczba przejść, słupki to łączny czas w strefie. W rogu mediany wizyty w Arenie.' });
}

// ───────────────────────────── wzory ─────────────────────────────

function arenaTunnelFormula(s: State): LiveFormula {
  const t = derived(s).t, c = flowCount(t, ARENA, TUNNEL), tot = exitsFrom(t, ARENA);
  return { result: { label: 'odsetek przejść Arena → Tunel', value: c / tot, text: pct1(c / tot), tag: 'przejscie' },
    expr: [{ label: 'przejścia Arena → Tunel', value: c, text: fmtInt(c), tag: 'przejscie' }, '/', { label: 'wszystkie wyjścia z Areny', value: tot, text: fmtInt(tot) }] };
}

/** Wiersz krzywej, w którym odsetek pierwszy raz spada do 0,5 lub niżej, i odsetek tuż przed nim. */
export function medianRow(d: Dwell): { k: number; before: number } {
  const k = d.rows.findIndex((r) => r.survival <= 0.5 + 1e-12);
  return { k, before: k > 0 ? d.rows[k - 1].survival : 1 };
}
function kmFormulas(s: State): LiveFormula[] {
  const d = derived(s).d, { k, before } = medianRow(d);
  if (k < 0) return [];
  const r = d.rows[k], p = 1 - r.events / r.atRisk;
  // odsetek tuż przed: 4 miejsca; wynik liczony z pokazanej liczby (różni się od dokładnego najwyżej o 0,00005)
  // jedna liczba miejsc dla wszystkich trzech odsetków: najmniejsza (od 3), przy której iloczyn pokazanych liczb
  // daje pokazany odsetek krzywej (wtedy wynik zgadza się z krzywą i z wyborem chwili mediany)
  const digits = [3, 4, 5, 6].find((dd) => fmtFixed(Number(before.toFixed(dd)) * Number(p.toFixed(dd)), dd) === fmtFixed(r.survival, dd)) ?? 6;
  const beforeShown = Number(before.toFixed(digits)), pShown = Number(p.toFixed(digits)), resultShown = beforeShown * pShown;
  return [
    { result: { label: `szansa przetrwania chwili ${fmtInt(r.time)} s`, value: p, text: fmtFixed(p, digits) },
      expr: ['1', '−', { label: 'wyszli', value: r.events, text: fmtInt(r.events), tag: 'wyjscie' }, '/', { label: 'narażeni', value: r.atRisk, text: fmtInt(r.atRisk) }] },
    { result: { label: 'odsetek wizyt jeszcze trwających', value: resultShown, text: fmtFixed(resultShown, digits), tag: 'km' },
      expr: [{ label: 'odsetek tuż przed tą chwilą', value: beforeShown, text: fmtFixed(beforeShown, digits) }, '×', { label: 'szansa przetrwania chwili', value: pShown, text: fmtFixed(pShown, digits) }],
      note: `Pierwsza chwila z odsetkiem 0,5 lub niżej: mediana = ${sek(d.km)}.` },
  ];
}

function medianFormulas(s: State): LiveFormula[] {
  const d = derived(s).d, done = d.n - d.censored;
  return [
    { result: { label: 'mediana „urwane jak zakończone”', value: d.naive, text: sek(d.naive), tag: 'naiwna' }, expr: ['środkowa długość ze wszystkich wizyt = środkowa długość z', { label: 'wszystkich wizyt', value: d.n, text: fmtInt(d.n) }, plural(d.n, 'wizyty', 'wizyt', 'wizyt')] },
    { result: { label: 'mediana „urwane wyrzucone”', value: d.dropped, text: sek(d.dropped), tag: 'bez' }, expr: ['środkowa długość z wizyt zakończonych wyjściem = środkowa długość z', { label: 'wizyt zakończonych wyjściem', value: done, text: fmtInt(done) }, plural(done, 'wizyty', 'wizyt', 'wizyt')] },
  ];
}

/** Różnica i udział liczone z POKAZANYCH median (jedno miejsce). */
export function underestimate(d: Dwell): { km: number; naive: number; diff: number; share: number } {
  const km = Number(d.km.toFixed(1)), naive = Number(d.naive.toFixed(1)), diff = Number((km - naive).toFixed(1));
  return { km, naive, diff, share: diff / km };
}
function answerFormulas(s: State): LiveFormula[] {
  const u = underestimate(derived(s).d);
  return [
    { result: { label: 'o ile panel się myli', value: u.diff, text: `${fmtFixed(u.diff, 1)} s` },
      expr: [{ label: 'mediana Kaplana–Meiera', value: u.km, text: fmtFixed(u.km, 1), tag: 'km' }, '−', { label: 'mediana z panelu', value: u.naive, text: fmtFixed(u.naive, 1), tag: 'naiwna' }] },
    { result: { label: 'błąd panelu względem mediany Kaplana–Meiera', value: u.share, text: fmtPct(u.share, 0) },
      expr: [{ label: 'różnica', value: u.diff, text: fmtFixed(u.diff, 1) }, '/', { label: 'mediana Kaplana–Meiera', value: u.km, text: fmtFixed(u.km, 1), tag: 'km' }] },
  ];
}

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_ARC = '12.6-p-luk', PREDICT_MEDIAN = '12.6-p-mediana';
const ARC_TEXT: Record<string, string> = { 'hol-galeria': 'Hol → Galeria', 'tunel-arena': 'Tunel ↔ Arena (któryś z dwóch kierunków)', 'warsztat-arena': 'Warsztat → Arena' };
const optionCount = (t: TransitionTable, id: string): number => Math.max(...ARC_OPTIONS.find((o) => o.id === id)!.arcs.map(([a, b]) => flowCount(t, a, b)));
const SAMPLE_STATE: State = { phase: 0, week: drawWeek(makeEnv(DEFAULT_SEED_X, {})) };

const predictArc: PredictTask = {
  kind: 'predykcja', id: PREDICT_ARC, title: 'najgrubszy łuk',
  prompt: 'Za chwilę nad każdymi drzwiami narysujemy dwa łuki, po jednym na kierunek; łuk jest tym grubszy, im więcej było przejść. **Który z tych trzech łuków będzie najgrubszy?**',
  input: { type: 'choice', options: ARC_OPTIONS.map((o) => ({ id: o.id, text: ARC_TEXT[o.id] })) },
  hints: [
    'Przejść przez drzwi jest tym więcej, im częściej gracze bywają po obu stronach i im częściej z nich wybierają właśnie te drzwi.',
    'Spójrz w tabelę przejść: które strefy mają duże odsetki wyjść w stronę tych samych drzwi? Tunel ma tylko dwoje drzwi.',
    'Tunel to jedyna droga Hol–Arena bez Warsztatu: kto wszedł do Tunelu, wychodzi z niego do Holu albo do Areny, a z Areny większość wyjść prowadzi do Tunelu.',
  ],
  explanation: 'Ruch przez Tunel się sumuje: z Areny większość wyjść prowadzi do Tunelu, a z Tunelu ponad połowa idzie do Areny. Dlatego zwykle to łuki Tunel–Arena są najgrubsze; Warsztat → Arena przegrywa, bo do Warsztatu dochodzi mniej graczy.',
  reveal(answer, state) {
    const t = derived(state as State).t, best = bestArcOptions(t);
    const truthText = ARC_OPTIONS.map((o) => `${ARC_TEXT[o.id].split(' (')[0]}: ${fmtInt(optionCount(t, o.id))}`).join('; ');
    const ok = best.includes(String(answer));
    const why = `Z Areny do Tunelu prowadzi w modelu ${fmtPct(ARENA_TO_TUNNEL_MODEL, 0)} wyjść, a Tunel to najkrótsza droga z Holu do Areny — ruch tam i z powrotem przez te same drzwi się sumuje.`;
    const comment = ok ? `Dobrze. ${why}`
      : answer === 'warsztat-arena' ? `Kusi, bo w Warsztacie jest zadanie. Ale do Warsztatu dochodzi mniej graczy niż do Tunelu, a z Warsztatu część wraca do Galerii. ${why}`
        : `Hol to wejście, ale ruch z Holu rozkłada się na trzy drzwi. ${why}`;
    return { truthText: `przejść: ${truthText}`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: bestArcOptions(derived(SAMPLE_STATE).t)[0], wrong: 'warsztat-arena' },
};

const predictMedian: PredictTask = {
  kind: 'predykcja', id: PREDICT_MEDIAN, title: 'prawdziwa mediana wizyty',
  prompt: 'Panel z pytania lekcji liczy medianę wprost z długości wszystkich wizyt w Arenie. **Ile trwa typowa wizyta naprawdę** — jaką medianę dałyby te wizyty, gdyby żadnej nie urwał koniec sesji? Ustaw suwak.',
  input: { type: 'slider', min: 30, max: 120, step: 0.5, format: (v) => `${fmtNum(v, 1)} s` },
  hints: [
    'Pomyśl, które wizyty najczęściej urywa koniec sesji: krótkie czy długie?',
    'Urwana wizyta trwałaby dłużej, niż pokazuje zapis. Panel liczy ją tak, jakby gracz właśnie wyszedł.',
    `Prawdziwa mediana jest wyższa niż w panelu, bo długie wizyty są częściej urwane. W modelu wizyta trwa ${fmtInt(ARENA_MIN)} s plus losowy dodatek „bez pamięci”, średnio ${fmtInt(ADD)} s; połowa takich dodatków jest krótsza niż ${LN2} × średni dodatek. Mediana = ${TRUTH_CALC}.`,
  ],
  explanation: `Prawdziwa mediana modelu: ${TRUTH_CALC} (${fmtInt(ARENA_MIN)} s minimum plus połowa dodatków krótsza niż ${LN2} × średni dodatek). Obie proste mediany zwykle wychodzą niżej, bo gubią długie, urwane wizyty.`,
  reveal(answer, state) {
    const d = derived(state as State).d, g = Number(answer), verdict = medianVerdict(g, d);
    const comment = verdict === 'trafione' ? 'Dobre wyczucie: urwane wizyty ciągną prostą medianę w dół, prawdziwa jest wyższa.'
      : Math.abs(g - d.naive) < Math.abs(g - TRUE_MEDIAN) || Math.abs(g - d.dropped) < Math.abs(g - TRUE_MEDIAN)
        ? 'Ta wartość jest bliżej prostych median niż prawdy: tak liczy panel. Urwane wizyty byłyby dłuższe, więc prawdziwa mediana leży wyżej.'
        : g > TRUE_MEDIAN ? 'Za wysoko: urwania zaniżają medianę o kilka–kilkanaście sekund, nie o połowę.' : 'Kierunek dobry, ale za mało: prawda leży wyżej.';
    return { truthText: `${sek(TRUE_MEDIAN)} (prawda modelu); proste mediany: ${sek(d.naive)} i ${sek(d.dropped)}`, verdict, comment };
  },
  samples: { correct: Math.round(TRUE_MEDIAN * 2) / 2, wrong: Math.round(derived(SAMPLE_STATE).d.naive * 2) / 2 },
};

// ───────────────────────────── kroki ─────────────────────────────

const ph = (n: number) => (s: State): State => ({ ...s, phase: n });
const linesNote = (n: number): string => (n > 600 ? ` (rysujemy co ${fmtInt(Math.ceil(n / 600))}. wizytę)` : '');

const steps: Array<Step<State>> = [
  { id: 'wizyty', title: 'Od próbek do wizyt',
    what: (s) => {
      const r = derived(s), vs = s.week.visits[r.ex];
      return `Pozycję gracza zapisujemy co ${fmtInt(SAMPLE_STEP_S)} s; każda próbka mówi, w której strefie był. Kolejne próbki w tej samej strefie sklejamy w jedną [[wizyta|wizytę]] (visit): wejście = chwila pierwszej próbki, wyjście = chwila pierwszej próbki poza strefą. Tabela pokazuje sesję nr ${fmtInt(r.ex + 1)}: ${fmtCount(vs.length, 'wizyta', 'wizyty', 'wizyt')}. Ostatnia nie ma wyjścia, bo urwał ją koniec sesji — to [[cenzurowanie]] (censoring). Cały tydzień, ${sesji(N_SESSIONS)}, daje ${wizyt(r.nVisits)}.`;
    },
    why: 'Jednostką czasu w strefie jest wizyta, a jej koniec bywa nieznany. Z wizyt policzymy dwie rzeczy: dokąd gracze idą dalej i jak długo zostają.',
    formulas: (s) => {
      const v = exampleArena(s), k = v.exit - v.enter;
      return [{ result: { label: 'sekundy w Arenie w tej wizycie', value: k, text: fmtInt(k) },
        expr: [{ label: 'chwila pierwszej próbki poza Areną', value: v.exit, text: fmtInt(v.exit) }, '−', { label: 'chwila pierwszej próbki w Arenie', value: v.enter, text: fmtInt(v.enter) }],
        note: `Próbka co ${fmtInt(SAMPLE_STEP_S)} s, więc tyle samo próbek padło w Arenie.` }];
    },
    apply: ph(1) },
  { id: 'tabela', title: 'Tabela przejść z danych', controls: [TOP],
    what: (s) => {
      const t = derived(s).t, c = flowCount(t, ARENA, TUNNEL), tot = exitsFrom(t, ARENA), ends = argmaxAll(t.endings);
      return `Dla każdej wizyty sprawdzamy, w której strefie była następna, i liczymy pary „ta strefa → następna”. Dzielimy przez wszystkie wyjścia ze strefy: wychodzi [[tabela przejść]] z danych. Z Areny do Tunelu: ${fmtInt(c)} / ${fmtInt(tot)} = ${pct1(c / tot)}. Ostatnia kolumna liczy sesje, które skończyły się w strefie; najwięcej: ${zonesText(ends)} (${fmtInt(t.endings[ends[0]])} z ${fmtInt(N_SESSIONS)}).`;
    },
    why: `W lekcji 2.16 tabela była dana z góry, tu wychodzi z logów — można ją porównać z modelem. Koniec sesji nie jest przejściem: wizyta urwana nie prowadzi do żadnej strefy, więc nie wlicza się do mianownika.`,
    formulas: (s) => [arenaTunnelFormula(s)], apply: ph(2) },
  { id: 'diagram', title: 'Diagram przepływów', predict: predictArc, controls: [TOP],
    what: (s) => {
      const r = derived(s), tops = topArcsText(r.t), hi = argmaxAll(r.times), total = r.times.reduce((a, b) => a + b, 0), kT = ZONE_IDS.indexOf(TUNNEL);
      return `Nad każdymi drzwiami rysujemy dwa łuki, po jednym na kierunek. Grubość, krycie i wysokość łuku rosną z liczbą przejść — to [[diagram przepływów]] (flow diagram). Najgrubszy łuk: ${tops}. Niebieskie słupki pokazują łączny czas w strefie: najwyższy stoi nad strefą ${zonesText(hi)} (${pct1(r.times[hi[0]] / total)} czasu), a nad Tunelem tylko ${pct1(r.times[kT] / total)}.`;
    },
    why: `Przepływ (ile razy gracze przechodzą) i obłożenie (ile czasu spędzają) to dwie różne mapy. Tunel ma grube łuki i niski słupek: wizyta trwa w nim średnio ${fmtInt(DEFAULT_ZONE_CHAIN.dwell.tunel.mean)} s, to tylko przejście między Holem a Areną.`,
    apply: ph(3),
    animate: { duration: 1.6, lead: 'Łuki rosną od podłogi: im więcej przejść, tym grubszy i wyższy łuk.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env)
        : planScene({ top: top(env), table: derived(next).t, times: derived(next).times, g: ease(t), overlays: pairsOverlay(derived(next).t), caption: 'Łuki rosną.' })) } },
  { id: 'czas', title: 'Czas przebywania',
    what: (s) => {
      const d = derived(s).d, v = exampleArena(s);
      return `Przechodzimy do panelu: każda z ${fmtInt(d.n)} wizyt w Arenie to pozioma linia od zera do jej długości, najdłuższe u góry${linesNote(d.n)}. Długość wizyty to [[czas przebywania]] (dwell time) = wyjście − wejście; w sesji nr ${fmtInt(derived(s).ex + 1)}: ${fmtInt(v.exit)} − ${fmtInt(v.enter)} = ${fmtInt(v.duration)} s. Pomarańczowa kulka to wyjście ze strefy, niebieska kreska — wizyta urwana końcem sesji. Urwanych jest ${fmtInt(d.censored)} z ${fmtInt(d.n)} (${pct1(d.censored / d.n)}).`;
    },
    why: 'Widać, czego nie wiemy: urwana wizyta trwałaby dłużej, ale nie wiadomo o ile. Znamy tylko dolną granicę jej czasu.',
    formulas: (s) => {
      const v = exampleArena(s);
      return [{ result: { label: 'czas przebywania', value: v.duration, text: `${fmtInt(v.duration)} s` },
        expr: [{ label: 'wyjście', value: v.exit, text: fmtInt(v.exit) }, '−', { label: 'wejście', value: v.enter, text: fmtInt(v.enter) }] }];
    },
    apply: ph(4) },
  { id: 'mediany', title: 'Dwie proste mediany', predict: predictMedian,
    what: (s) => {
      const d = derived(s).d, both = d.naive < TRUE_MEDIAN && d.dropped < TRUE_MEDIAN;
      return `Liczymy dwie proste mediany. „Urwane jak zakończone”: środkowa ze wszystkich długości, ${sek(d.naive)}. „Urwane wyrzucone”: środkowa z ${fmtInt(d.n - d.censored)} wizyt zakończonych wyjściem, ${sek(d.dropped)}. ${MODEL_TEXT} ${both ? `W tym losowaniu obie proste mediany są za nisko: o ${fmtFixed(TRUE_MEDIAN - d.naive, 1)} s i o ${fmtFixed(TRUE_MEDIAN - d.dropped, 1)} s.` : 'W tym losowaniu nie obie proste mediany wyszły poniżej prawdy — przypadek; zwykle obie są za nisko.'}`;
    },
    why: 'Długie wizyty są częściej urwane, bo dłużej są „wystawione” na koniec sesji. Pierwsza metoda skraca je do chwili urwania, druga je wyrzuca — obie gubią długi koniec rozkładu. Potrzebna metoda, która z urwanej wizyty bierze to, co wiemy: „trwała co najmniej tyle”.',
    formulas: (s) => medianFormulas(s), apply: ph(5) },
  { id: 'km', title: 'Kaplan–Meier na wizytach',
    what: (s) => {
      const d = derived(s).d;
      return `Kurtyna jedzie po osi czasu. W każdej chwili, w której ktoś wyszedł, liczymy [[narażeni|narażonych]] (risk set) — wizyty, które trwały co najmniej tyle — i szansę przetrwania tej chwili = 1 − wyszli / narażeni. Iloczyn tych szans to [[krzywa Kaplana–Meiera]] (Kaplan–Meier estimator): odsetek wizyt jeszcze trwających. Urwana wizyta liczy się wśród narażonych do chwili urwania, potem znika — nie jest wyjściem. Krzywa spada do 0,5 w chwili ${sek(d.km)}: to [[mediana przetrwania]] (median survival time), ${ciText(d, false)}. Ten przedział traktuje każdą wizytę jak osobny przypadek. Wizyty jednej sesji są ze sobą powiązane, więc uczciwy przedział z bootstrapu po sesjach (krok ${steps.findIndex((x) => x.id === 'odpowiedz') + 1}) bywa szerszy.`;
    },
    why: (s) => {
      const d = derived(s).d;
      return `Do rachunku wchodzi każda z ${fmtInt(d.n)} wizyt, także urwane: każda mówi, że gracz był w Arenie co najmniej tyle. Mediana Kaplana–Meiera różni się od prawdy modelu o ${fmtFixed(Math.abs(d.km - TRUE_MEDIAN), 1)} s, proste mediany — o ${fmtFixed(Math.abs(d.naive - TRUE_MEDIAN), 1)} s i ${fmtFixed(Math.abs(d.dropped - TRUE_MEDIAN), 1)} s. Działa to pod jednym warunkiem: koniec sesji nie może zależeć od tego, jak długo gracz zostałby w Arenie (cenzurowanie nieinformatywne, non-informative censoring). W modelu sesja kończy się niezależnie od Areny. Jeśli gracze kończą sesję właśnie dlatego, że Arena ich znudziła, urwanie niesie informację o wizycie i Kaplan–Meier też zawyży medianę. Rachunek krok po kroku jest w lekcji 8.I1.`;
    },
    formulas: (s) => kmFormulas(s), apply: ph(6),
    animate: { duration: 4, lead: 'Kurtyna rusza od zera; licznik pokazuje, ile wizyt jest jeszcze narażonych.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const d = derived(next).d;
        return panelScene(d, { phase: 'km', curtain: d.km * ease(t), title: panelTitle(d), overlays: [medianOverlay(d, false)], caption: 'Kurtyna jedzie; krzywa schodzi o jeden schodek przy każdym wyjściu.' });
      } } },
  { id: 'odpowiedz', title: 'Odpowiedź', controls: [TOP],
    what: (s) => {
      const r = derived(s), u = underestimate(r.d), pairs = topPairs(r.t), hi = argmaxAll(r.times);
      const pairText = fmtList(pairs.map(([a, b]) => `${zoneName(a)} a ${zoneName(b)} (${fmtInt(flowCount(r.t, a, b))} i ${fmtInt(flowCount(r.t, b, a))})`), 'oraz');
      const panel = u.diff > 0 ? `Panel zaniża ją o ${fmtPct(u.share, 0)}, bo urwanych jest ${pct1(r.d.censored / r.d.n)} wizyt.` : 'W tym losowaniu panel przypadkiem nie zaniżył mediany, ale metoda nadal myli urwanie z wyjściem.';
      return `Typowa wizyta w Arenie trwa ok. ${sek(r.d.km)} (mediana Kaplana–Meiera), a nie ${sek(r.d.naive)} jak w panelu. ${panel} Na diagramie najwięcej przejść jest między strefami ${pairText}, a najwięcej czasu gracze spędzają w strefie ${zonesText(hi)}.`;
    },
    why: 'Poprawka dla panelu i zdanie dla projektanta: medianę czasu w strefie licz z cenzurowaniem (Kaplan–Meier), a przedział — [[bootstrap grupowy|bootstrapem po sesjach]], bo jedna sesja ma kilka wizyt (lekcja 12.1).',
    formulas: (s) => answerFormulas(s), apply: ph(7) },
];

function topArcsText(t: TransitionTable): string {
  const arcs = topArcs(t);
  return `${fmtList(arcs.map(([a, b]) => `${zoneName(a)} → ${zoneName(b)}`), 'i')} (${przejsc(flowCount(t, arcs[0][0], arcs[0][1]))})`;
}

const lesson: Lesson<State> = {
  id: '12.6', title: 'Ile gracze naprawdę zostają w Arenie, skoro sesje się urywają?', part: 12, level: 'rdzeń', requires: ['2.16', '8.I1'],
  defaultSeed: DEFAULT_SEED_X,
  question: (s) => {
    const d = derived(s).d;
    return `Panel produktu pokazuje „medianę czasu w Arenie: ${sek(d.naive)}” i diagram przejść między strefami z tygodnia (${sesji(N_SESSIONS)}, pozycja co ${fmtInt(SAMPLE_STEP_S)} s). Projektant Areny twierdzi, że gracze zostają dłużej: „często wychodzą, bo kończą sesję, a nie dlatego, że się nudzą”. Z ${fmtInt(d.n)} [[wizyta|${plural(d.n, 'wizyty', 'wizyt', 'wizyt')}]] (visits) w Arenie ${fmtInt(d.censored)} przerwał koniec sesji. Ile naprawdę trwa typowa wizyta w Arenie i jak gracze przepływają między strefami?`;
  },
  params: [{ id: TOP, label: 'Widok z góry', kind: 'toggle', default: false, help: 'Wyłączone: Stacja pod kątem, łuki o różnej wysokości rozdzielają kierunki.' }],
  setup: (env) => ({ phase: 0, week: drawWeek(env) }),
  steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
