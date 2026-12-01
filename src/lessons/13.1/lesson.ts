// 13.1 Od pytania do metryki — kroki, stan, widok.
import { ease, phase as phaseOf } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BOT_SHARE, CUT_MS, DAYS, SHORT_WINDOW, DEFAULT_CONFIG, DEFAULT_SEED_131, DUR_BEFORE, FRAME_BEFORE, M1_CONST_DUR, N_SESSIONS, PER_SESSION_RATIO, RATE_BEFORE, RATE_RATIO,
  STREAM_DATA, drawPair, metricsOf, ratioVerdict, shownOf, shownRatio, stepNo, type MetricId, type Metrics, type Pair, type Summary,
} from './model';
import { type Bottom, LESSON_LAYOUT, type Tone, fmtMetric, fmtMetricBare, fmtRatio, perSessionShown, sceneOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; pair: Pair }
export const PREDICT_WHICH = '13.1-p-ktora-srednia';
export const PREDICT_PER_SESSION = '13.1-p-na-sesje';

const setup = (env: Env): State => ({ phase: 0, pair: drawPair(DEFAULT_CONFIG, env.rng(STREAM_DATA)) });
export const metricsAt = (s: State): { before: Metrics; after: Metrics } => ({ before: metricsOf(s.pair.przed), after: metricsOf(s.pair.po) });

const D_WEAK_AFTER = DEFAULT_CONFIG.durWeakAfter, R_WEAK_AFTER = DEFAULT_CONFIG.rateWeakAfter;
const sessionsBottom = (durAfter: number, opacity = 1): Bottom => ({ kind: 'sesje', durBefore: DUR_BEFORE, durAfter, rateBefore: RATE_BEFORE[0], rateAfter: R_WEAK_AFTER, maxDur: DUR_BEFORE, opacity });
export const timeShares = (x: Summary): number[] => x.classMinutes.map((m) => m / x.minutes);
const sharesBottom = (s: State, opacity = 1): Bottom => ({ kind: 'udzialy', before: timeShares(s.pair.przed), after: timeShares(s.pair.po), opacity });

const CAPTIONS: string[] = [
  'Tablica czeka na dane. Karta metryki po prawej jest pusta.',
  'Każdy wiersz to jedna metryka „płynności”: niebieski znacznik = przed (build 1.5), pomarańczowy = po (build 1.6).',
  'Pierwsze pole karty: decyzja, której ma służyć liczba.',
  'Średni czas klatki (M1, M2) kontra przycięcia (M5).',
  'Pasek u dołu: udział klas sprzętu w czasie gry przed i po.',
  'Sesja słabego sprzętu po buildzie 1.6 jest krótsza, a przycięcia na sesję rosną słabiej niż na godzinę.',
  'Okno i filtry: dwa ostatnie pola karty.',
  'Wybrana metryka (M6) wyróżniona; pozostałe odsunięte na drugi plan.',
  'Odpowiedź wynika z karty: przycięcia na godzinę gry na słabym sprzęcie.',
];
const EMPH: Record<number, string[]> = { 3: ['m1', 'm2', 'm5'], 4: ['m1', 'm2', 'udzial'], 5: ['m4', 'm5', 'm6', 'sesja'], 6: ['m6'] };
const toneOf = (phase: number): Partial<Record<MetricId, Tone>> => (phase >= 7 ? { m1: 'muted', m2: 'muted', m3: 'muted', m4: 'muted', m5: 'muted', m6: 'accent' } : {});
const bottomOf = (s: State): Bottom[] => (s.phase === 4 ? [sharesBottom(s)] : s.phase >= 5 ? [sessionsBottom(D_WEAK_AFTER)] : []);

const view = (s: State): SceneSpec =>
  sceneOf({ layout: LESSON_LAYOUT, board: s.phase >= 1 ? metricsAt(s) : null, tone: toneOf(s.phase), card: s.phase, bottom: bottomOf(s), emphasize: EMPH[s.phase], caption: CAPTIONS[Math.min(s.phase, CAPTIONS.length - 1)] });

// ─── wzory (liczby z danych, pokazane zaokrąglenia) ───
const LABEL: Record<MetricId, string> = { m1: 'średni czas klatki po klatkach', m2: 'średni czas klatki po sesjach', m3: 'odsetek sesji z przycięciem', m4: 'przycięcia na sesję', m5: 'przycięcia na godzinę', m6: 'przycięcia na godzinę, słaby sprzęt' };
export function ratioFormula(s: State, id: MetricId): LiveFormula {
  const { before, after } = metricsAt(s), r = shownRatio(id, before[id], after[id]);
  return {
    result: { label: `zmiana: ${LABEL[id]}, po / przed`, value: r, text: fmtRatio(r), tag: id },
    expr: [{ label: `${LABEL[id]}, po`, value: shownOf(id, after[id]), text: fmtMetricBare(id, after[id]), tag: id }, '/', { label: `${LABEL[id]}, przed`, value: shownOf(id, before[id]), text: fmtMetricBare(id, before[id]), tag: id }],
    note: r < 1 ? 'Mniej niż 1: wartość po jest mniejsza niż przed.' : 'Więcej niż 1: wartość po jest większa niż przed.',
  };
}
const per = (p: 'przed' | 'po'): string => (p === 'przed' ? 'przed' : 'po');
export function m1Formula(s: State, p: 'przed' | 'po'): LiveFormula {
  const x = s.pair[p], ms = x.minutes * 60000, m = ms / x.frames;
  return { result: { label: `średni czas klatki po klatkach, ${per(p)}`, value: m, text: fmtFixed(m, 2), tag: 'm1' },
    expr: [{ label: 'łączny czas gry [ms]', value: ms, text: fmtInt(ms) }, '/', { label: 'liczba klatek', value: x.frames, text: fmtInt(x.frames) }] };
}
export function m2Formula(s: State, p: 'przed' | 'po'): LiveFormula {
  const x = s.pair[p], m = x.sumFrameMs / x.n;
  return { result: { label: `średni czas klatki po sesjach, ${per(p)}`, value: m, text: fmtFixed(m, 2), tag: 'm2' },
    expr: [{ label: 'suma średnich sesji [ms]', value: x.sumFrameMs, text: fmtFixed(x.sumFrameMs, 2) }, '/', { label: 'liczba sesji', value: x.n, text: fmtInt(x.n) }] };
}
export function rateFormula(s: State, p: 'przed' | 'po', weak: boolean): LiveFormula {
  const x = s.pair[p], c = weak ? x.weakCuts : x.cuts, min = weak ? x.weakMinutes : x.minutes, v = (c * 60) / min;
  const who = weak ? ', słaby sprzęt' : '';
  return { result: { label: `przycięcia na godzinę gry${who}, ${per(p)}`, value: v, text: fmtFixed(v, 2), tag: weak ? 'm6' : 'm5' },
    expr: [{ label: `liczba przycięć${who}`, value: c, text: fmtInt(c) }, '/', { label: `minuty gry${who}`, value: min, text: fmtInt(min) }, '×', { label: 'minut w godzinie', value: 60, text: '60' }] };
}
export function weakPerSessionFormula(s: State, p: 'przed' | 'po'): LiveFormula {
  const x = s.pair[p], v = x.weakCuts / x.nWeak;
  return { result: { label: `przycięcia na sesję, słaby sprzęt, ${per(p)}`, value: v, text: fmtFixed(v, 3), tag: 'sesja' },
    expr: [{ label: 'liczba przycięć, słaby sprzęt', value: x.weakCuts, text: fmtInt(x.weakCuts) }, '/', { label: 'liczba sesji, słaby sprzęt', value: x.nWeak, text: fmtInt(x.nWeak) }] };
}
export function weakTimeFormula(s: State, p: 'przed' | 'po'): LiveFormula {
  const x = s.pair[p], v = x.weakMinutes / x.minutes;
  return { result: { label: `udział słabego sprzętu w czasie gry, ${per(p)}`, value: v, text: fmtPct(v, 1), tag: 'udzial' },
    expr: [{ label: 'minuty gry, słaby sprzęt', value: x.weakMinutes, text: fmtInt(x.weakMinutes) }, '/', { label: 'wszystkie minuty gry', value: x.minutes, text: fmtInt(x.minutes) }] };
}
export function botFormula(s: State): LiveFormula {
  const m6 = shownOf('m6', metricsAt(s).after.m6), v = Math.round(m6 * (1 - BOT_SHARE) * 100) / 100;
  return { result: { label: 'przycięcia na godzinę, słaby sprzęt, po, z botami', value: v, text: fmtFixed(v, 2), tag: 'm6' },
    expr: [{ label: 'przycięcia na godzinę, słaby sprzęt, po', value: m6, text: fmtFixed(m6, 2), tag: 'm6' }, '×', { label: '(1 − udział botów)', value: 1 - BOT_SHARE, text: `(1 − ${fmtNum(BOT_SHARE)})` }],
    note: 'Boty grają, ale nie mają przycięć: dokładają godziny bez zdarzeń.' };
}

// ─── predykcje ───
const IMPROVE = [DEFAULT_CONFIG.improveWeak, DEFAULT_CONFIG.improveOther];
const predictWhich: PredictTask = {
  kind: 'predykcja', id: PREDICT_WHICH, title: 'która średnia poprawi się bardziej',
  prompt: `Renderowanie przyspieszyło o ${fmtNum(Math.min(...IMPROVE))}–${fmtNum(Math.max(...IMPROVE))} ms w każdej klasie sprzętu, a sesje słabego sprzętu skróciły się z ${fmtInt(DUR_BEFORE)} do ${fmtInt(D_WEAK_AFTER)} min. **Która średnia czasu klatki spadnie bardziej?**`,
  input: { type: 'choice', options: [{ id: 'klatki', text: 'średnia po klatkach (M1)' }, { id: 'sesje', text: 'średnia po sesjach (M2)' }, { id: 'tak-samo', text: 'tak samo — to ta sama średnia' }] },
  hints: ['Pomyśl, kto ma ile „głosów” w każdej średniej.', 'Po klatkach głos ma każda klatka, po sesjach — każda sesja. Krótsza sesja to mniej klatek.', 'Słaby sprzęt ma najdłuższe klatki i po buildzie 1.6 mniej czasu gry, więc w średniej po klatkach jego waga maleje — ta średnia spada bardziej.'],
  explanation: 'Średnia po klatkach daje głos każdej klatce. Słaby sprzęt ma długie klatki, więc w tej samej minucie robi ich mniej, a po buildzie 1.6 gra też krócej. Jego głos maleje i średnia spada dodatkowo.',
  reveal: (answer, state) => {
    const { before, after } = metricsAt(state as State);
    const d1 = shownOf('m1', before.m1) - shownOf('m1', after.m1), d2 = shownOf('m2', before.m2) - shownOf('m2', after.m2);
    const verdict = answer === 'klatki' ? 'trafione' : 'daleko';
    return {
      truthText: `po klatkach o ${fmtFixed(d1, 2)} ms, po sesjach o ${fmtFixed(d2, 2)} ms`, verdict,
      comment: answer === 'tak-samo' ? 'To dwie różne średnie: inne wagi. Po klatkach słaby sprzęt traci wagę, bo gra krócej.' : answer === 'sesje' ? 'Odwrotnie: każda sesja ma w M2 stały głos, a w M1 krótka sesja słabego sprzętu liczy się mniej.' : 'Tak: część spadku M1 to zmiana wag, nie szybsze klatki.',
    };
  },
  samples: { correct: 'klatki', wrong: 'tak-samo' },
};
const predictPerSession: PredictTask = {
  kind: 'predykcja', id: PREDICT_PER_SESSION, title: 'ile razy więcej przycięć na sesję',
  prompt: `Na słabym sprzęcie tempo przycięć rośnie z ${fmtNum(RATE_BEFORE[0])} do ${fmtNum(R_WEAK_AFTER)} na godzinę gry, czyli ${krotnie(RATE_RATIO)}. Sesje skracają się z ${fmtInt(DUR_BEFORE)} do ${fmtInt(D_WEAK_AFTER)} min. **Ile razy wzrosną przycięcia na sesję?**`,
  input: { type: 'number', min: 0, max: 4, step: 0.1, format: (v) => krotnie(v) },
  hints: ['Przycięcia na sesję zależą od tempa i od tego, jak długo trwa sesja.', `Przycięcia na sesję = tempo × długość. Przed: ${fmtNum(RATE_BEFORE[0])} × ${fmtInt(DUR_BEFORE)} / 60.`, `Przed: ${fmtNum(RATE_BEFORE[0])} × ${fmtInt(DUR_BEFORE)} / 60 = ${fmtFixed(perSessionShown(RATE_BEFORE[0], DUR_BEFORE), 3)}; po: ${fmtNum(R_WEAK_AFTER)} × ${fmtInt(D_WEAK_AFTER)} / 60 = ${fmtFixed(perSessionShown(R_WEAK_AFTER, D_WEAK_AFTER), 3)}; iloraz ${fmtNum(PER_SESSION_RATIO, 1)}.`],
  explanation: `Tempo rośnie ${krotnie(RATE_RATIO)}, ale czas, w którym przycięcie może się zdarzyć, maleje do ${fmtPct(D_WEAK_AFTER / DUR_BEFORE)} — razem ${fmtNum(RATE_RATIO)} × ${fmtNum(D_WEAK_AFTER / DUR_BEFORE)} = ${fmtNum(PER_SESSION_RATIO, 1)}.`,
  reveal: (answer, state) => {
    const x = (state as State).pair, data = (x.po.weakCuts / x.po.nWeak) / (x.przed.weakCuts / x.przed.nWeak);
    const verdict = ratioVerdict(Number(answer), PER_SESSION_RATIO);
    return {
      truthText: `${krotnie(PER_SESSION_RATIO)} (bez losowania; w tym losowaniu ${fmtFixed(data, 2)} raza)`, verdict,
      comment: Math.abs(Number(answer) - RATE_RATIO) < 0.15 ? 'To wzrost tempa na godzinę. Na sesję wychodzi mniej, bo sesje są krótsze: mniej czasu na przycięcie.' : verdict === 'trafione' ? 'Dobrze: krótsza sesja zjada część wzrostu tempa.' : 'Policz osobno przed i po: tempo × długość sesji.',
    };
  },
  samples: { correct: PER_SESSION_RATIO, wrong: RATE_RATIO },
};

const pctOf = (x: number): string => fmtPct(x, 1);
const framesIn = (k: number): number => (DUR_BEFORE * 60000) / FRAME_BEFORE[k];
const steps: Array<Step<State>> = [
  {
    id: 'tablica', title: 'Pytanie, które nie ma odpowiedzi',
    what: (s) => {
      const { before, after } = metricsAt(s);
      return `Na tablicy sześć metryk „płynności” z tych samych sesji Areny: ${fmtInt(N_SESSIONS)} sesji w ${fmtInt(DAYS)} dniach przed buildem 1.6 i ${fmtInt(N_SESSIONS)} w ${fmtInt(DAYS)} dniach po. Słupek pokazuje, ile razy wartość po jest większa od wartości przed (wszędzie mniej znaczy lepiej).

W tym losowaniu M1 (średni czas klatki po klatkach): ${fmtMetricBare('m1', after.m1)} / ${fmtMetricBare('m1', before.m1)} = ${fmtRatio(shownRatio('m1', before.m1, after.m1))}, czyli lepiej. M6 (przycięcia na godzinę na słabym sprzęcie): ${fmtMetricBare('m6', after.m6)} / ${fmtMetricBare('m6', before.m6)} = ${fmtRatio(shownRatio('m6', before.m6, after.m6))}, czyli gorzej.

Uproszczenie modelu: każda sesja trwa ${fmtInt(DUR_BEFORE)} min, tylko sesje słabego sprzętu po buildzie 1.6 — ${fmtInt(D_WEAK_AFTER)} min.`;
    },
    why: `„Płynność” nie jest liczbą. Dopóki pytanie jej nie wskaże, każdy wybierze metrykę, która pasuje do jego tezy — to [[ogród rozwidlających się ścieżek]] (garden of forking paths; lekcja 7.9). W kroku ${stepNo('decyzja')} zaczniemy od decyzji, której ma służyć odpowiedź.`,
    formulas: (s) => [ratioFormula(s, 'm1'), ratioFormula(s, 'm6')],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'decyzja', title: 'Pytanie decyzyjne',
    what: `Producent ma dwa wyjścia: wydać build 1.6 wszystkim albo wstrzymać go dla słabego sprzętu. Zapisujemy [[pytanie decyzyjne]] (decision question): „Czy build 1.6 pogarsza płynność na słabym sprzęcie na tyle, żeby go dla niego wstrzymać?”. Na karcie metryki wypełnia się pierwsze pole.`,
    why: `Pytanie decyzyjne to takie, przy którym każda odpowiedź prowadzi do innego działania. Mówi, kogo dotyczy metryka (słaby sprzęt) i który kierunek jest zły (więcej zacięć). W kroku ${stepNo('co')} wybieramy, co liczyć.`,
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'co', title: 'Co liczymy: średnia czy zdarzenia?',
    what: (s) => {
      const { before, after } = metricsAt(s);
      const frames = (DUR_BEFORE * 60000) / FRAME_BEFORE[1];
      return `M1 i M2 to średni czas klatki, M5 to [[przycięcie|przycięcia]]: klatki dłuższe niż ${fmtInt(CUT_MS)} ms (lekcja 12.8). Sesja średniego sprzętu to ${fmtInt(DUR_BEFORE)} min po ${fmtInt(FRAME_BEFORE[1])} ms, czyli ${fmtInt(frames)} klatek. Gracz nie czuje średniej z tylu klatek — czuje pojedyncze zacięcia.

Wprowadzamy [[metryka zastępcza|metrykę zastępczą]] (proxy metric): mierzalny zamiennik tego, o co naprawdę chodzi — tu odczuwanej płynności. Sprawdzian: czy rusza się razem z tym, co ważne. Sesje słabego sprzętu skróciły się z ${fmtInt(DUR_BEFORE)} do ${fmtInt(D_WEAK_AFTER)} min — gracze wychodzą wcześniej. Razem z tym rosną przycięcia na słabym sprzęcie (M6 w tym losowaniu: ${fmtMetric('m6', before.m6)} → ${fmtMetric('m6', after.m6)}), a średni czas klatki spada.`;
    },
    why: `Metryka zastępcza jest dobra tylko wtedy, gdy rusza się razem z celem. Tu z celem (gracze zostają w grze) idą przycięcia, nie średnia. W kroku ${stepNo('na-czym')} zobaczymy, czemu nawet dwie średnie się nie zgadzają.`,
    formulas: (s) => [rateFormula(s, 'przed', false), rateFormula(s, 'po', false)],
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'na-czym', title: 'Na czym liczymy: klatki czy sesje', predict: predictWhich,
    what: (s) => {
      const { before, after } = metricsAt(s);
      const b1 = shownOf('m1', before.m1), a1 = shownOf('m1', after.m1), b2 = shownOf('m2', before.m2), a2 = shownOf('m2', after.m2);
      return `M1 dzieli łączny czas gry przez liczbę klatek — każda klatka ma ten sam głos. M2 bierze średni czas klatki każdej sesji i uśrednia sesje — każda sesja ma ten sam głos. W tym losowaniu M1 spada o ${fmtFixed(b1, 2)} − ${fmtFixed(a1, 2)} = ${fmtFixed(b1 - a1, 2)} ms, a M2 o ${fmtFixed(b2, 2)} − ${fmtFixed(a2, 2)} = ${fmtFixed(b2 - a2, 2)} ms.

Pasek u dołu: słaby sprzęt miał ${pctOf(s.pair.przed.weakMinutes / s.pair.przed.minutes)} czasu gry, po buildzie 1.6 już tylko ${pctOf(s.pair.po.weakMinutes / s.pair.po.minutes)}. M1 to [[średnia ważona]] (weighted mean) czasów klatki klas z wagą równą liczbie klatek, więc słaby, wolny sprzęt traci w niej głos. Ta część spadku to [[efekt składu]] (composition effect): przy niezmienionych długościach sesji M1 po wyniósłby ${fmtFixed(M1_CONST_DUR, 2)} ms (bez losowania).

Dlatego już przed buildem 1.6 M1 (${fmtFixed(b1, 2)} ms) jest niższa od M2 (${fmtFixed(b2, 2)} ms): w ${fmtInt(DUR_BEFORE)} min słaby sprzęt robi ${fmtInt(framesIn(0))} klatek, a mocny ${fmtInt(framesIn(2))}. M2 przy równych długościach sesji waży klasy czasem gry, M1 — liczbą klatek.`;
    },
    why: `[[jednostka analizy|Jednostka analizy]] (klatka czy sesja) ustala wagi. Gdy wdrożenie zmienia wagi — tu długość sesji słabego sprzętu — metryka mierzy też zmianę wag, a nie tylko szybkość renderowania (lekcje 0.3 i 1.13). W kroku ${stepNo('mianownik')} ten sam problem w przycięciach.`,
    formulas: (s) => [m1Formula(s, 'przed'), m1Formula(s, 'po'), m2Formula(s, 'przed'), m2Formula(s, 'po'), weakTimeFormula(s, 'po')],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'mianownik', title: 'Mianownik: na sesję czy na godzinę gry', predict: predictPerSession,
    what: () => {
      const r3 = (x: number): number => Math.round(x * 1000) / 1000;
      const r0 = RATE_BEFORE[0], ps0 = r3(perSessionShown(r0, DUR_BEFORE)), ps1 = r3(perSessionShown(R_WEAK_AFTER, D_WEAK_AFTER));
      const p0 = r3(1 - Math.exp(-ps0)), p1 = r3(1 - Math.exp(-ps1));
      return `Słaby sprzęt, liczby modelu bez losowania. Przycięcia na godzinę gry: ${fmtNum(r0)} → ${fmtNum(R_WEAK_AFTER)}, czyli ${krotnie(RATE_RATIO)} więcej.

Przycięcia na sesję = tempo × długość: ${fmtNum(r0)} × ${fmtInt(DUR_BEFORE)} / 60 = ${fmtFixed(ps0, 3)} przed i ${fmtNum(R_WEAK_AFTER)} × ${fmtInt(D_WEAK_AFTER)} / 60 = ${fmtFixed(ps1, 3)} po; ${fmtFixed(ps1, 3)} / ${fmtFixed(ps0, 3)} = ${fmtFixed(ps1 / ps0, 1)}.

Odsetek sesji z co najmniej jednym przycięciem = 1 − e^(−przycięcia na sesję), gdzie e ≈ 2,718 (zdarzenia padają losowo, lekcja 3.5): 1 − e^(−${fmtFixed(ps0, 3)}) daje ${pctOf(p0)} przed, 1 − e^(−${fmtFixed(ps1, 3)}) daje ${pctOf(p1)} po — tylko ${krotnie(p1 / p0)} więcej.`;
    },
    why: `Gdy zmiana skraca albo wydłuża sesje, metryka „na sesję” chowa część efektu: krótsza sesja to mniej czasu, w którym przycięcie mogło się zdarzyć. Mianownik musi być czasem, w którym zdarzenie mogło wystąpić — czasem gry ([[tempo]] — rate, lekcja 1.12). W kroku ${stepNo('okno')} zostają dwa pola: okno i filtry.`,
    formulas: (s) => [rateFormula(s, 'przed', true), rateFormula(s, 'po', true), weakPerSessionFormula(s, 'przed'), weakPerSessionFormula(s, 'po')],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: {
      duration: 2.5, lead: `Pasek sesji słabego sprzętu po buildzie 1.6 skraca się z ${fmtInt(DUR_BEFORE)} do ${fmtInt(D_WEAK_AFTER)} min.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const p = phaseOf(t, 0, 0.3), d = DUR_BEFORE - (DUR_BEFORE - D_WEAK_AFTER) * ease(phaseOf(t, 0.3, 1));
        const bottom = p < 1 ? [sharesBottom(next, 1 - p), sessionsBottom(DUR_BEFORE, p)] : [sessionsBottom(d)];
        return sceneOf({ layout: LESSON_LAYOUT, board: metricsAt(next), card: t < 0.5 ? prev.phase : next.phase, bottom, emphasize: EMPH[next.phase], caption: CAPTIONS[next.phase] });
      },
    },
  },
  {
    id: 'okno', title: 'Okno i filtry',
    what: `[[okno porównania|Okno porównania]] (comparison window): ${fmtInt(DAYS)} dni przed i ${fmtInt(DAYS)} po, oba z pełnych tygodni ([[pełny tydzień]] — full week, lekcja 10.8). Gdyby wziąć tylko ${fmtInt(SHORT_WINDOW)} dni po wdrożeniu (poniedziałek–środa), rytm tygodnia dodałby pozorną zmianę.

Okres „przed” albo „po” wyznacza wersja klienta zapisana w rekordzie sesji, nie data wdrożenia — część graczy gra jeszcze na starym kliencie (lekcja 12.11). Filtry: bez ruchu testowego (lekcja 12.11) i tylko czas spędzony w Arenie.

Gdyby zostawić boty — ${fmtPct(BOT_SHARE)} sesji słabego sprzętu, ta sama długość, zero przycięć — tempo po spadłoby z ${fmtNum(R_WEAK_AFTER)} do ${fmtNum(R_WEAK_AFTER)} × (1 − ${fmtNum(BOT_SHARE)}) = ${fmtNum(R_WEAK_AFTER * (1 - BOT_SHARE))} na godzinę (bez losowania).`,
    why: `Te same kolumny w innym oknie i z innym filtrem to inna metryka. Dlatego okno i filtry są polami karty, a nie szczegółem zapytania. W kroku ${stepNo('karta')} składamy całą kartę.`,
    formulas: (s) => [botFormula(s)],
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'karta', title: 'Metryka główna i zabezpieczająca',
    what: `Karta wypełniona. [[metryka główna|Metryka główna]] (primary metric, lekcja 11.15): przycięcia (klatka > ${fmtInt(CUT_MS)} ms) na godzinę gry w Arenie, słaby sprzęt, suma przycięć / suma godzin, ${fmtInt(DAYS)} + ${fmtInt(DAYS)} dni z pełnych tygodni, wersja z rekordu, bez ruchu testowego. [[metryka zabezpieczająca|Metryka zabezpieczająca]] (guardrail metric, lekcja 11.15): średni czas klatki po klatkach (łączny czas / liczba klatek), osobno w każdej klasie sprzętu — ma się nie pogorszyć.

Taki zapis to [[definicja metryki]] (metric definition).`,
    why: 'Zapis ma być tak dokładny, żeby dwóch analityków przeliczyło go w SQL do tej samej liczby. Metryka zabezpieczająca pilnuje, żeby poprawka przycięć nie zepsuła szybkości renderowania.',
    formulas: (s) => [rateFormula(s, 'przed', true), rateFormula(s, 'po', true)],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const { before, after } = metricsAt(s);
      return `Build 1.6 przyspieszył renderowanie we wszystkich klasach (o ${fmtNum(Math.min(...IMPROVE))}–${fmtNum(Math.max(...IMPROVE))} ms), ale na słabym sprzęcie przycięć na godzinę gry jest ${krotnie(RATE_RATIO)} więcej (w modelu ${fmtNum(RATE_BEFORE[0])} → ${fmtNum(R_WEAK_AFTER)}; w tym losowaniu ${fmtMetric('m6', before.m6)} → ${fmtMetric('m6', after.m6)}), a sesje tego sprzętu skróciły się z ${fmtInt(DUR_BEFORE)} do ${fmtInt(D_WEAK_AFTER)} min.

„Płynniejsza” jest prawdą dla średniej i fałszem dla tego, co czuje gracz na słabym sprzęcie (${fmtPct(DEFAULT_CONFIG.weakShare)} sesji). Decyzja: wstrzymać build 1.6 dla słabego sprzętu do poprawki. Jak sprawdzić poprawkę, planuje lekcja 13.2.`;
    },
    why: 'Odpowiedź wynika z karty, a nie z wyboru metryki po obejrzeniu wyników: pytanie decyzyjne wskazało słaby sprzęt i przycięcia, a mianownik — czas gry.',
    formulas: (s) => [ratioFormula(s, 'm6')],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '13.1', title: '„Czy Arena po buildzie 1.6 jest płynniejsza?” — to znaczy co?', part: 13, level: 'rdzeń', requires: ['0.3', '12.8'], defaultSeed: DEFAULT_SEED_131,
  question: (s) => {
    const { before, after } = metricsAt(s);
    return `Producent pyta: „Czy Arena po buildzie 1.6 jest płynniejsza?”. Mamy po ${fmtInt(DAYS)} dni przed i po wdrożeniu, po ${fmtCount(N_SESSIONS, 'sesję', 'sesje', 'sesji')} w każdym okresie. Średni czas klatki spadł z ${fmtMetric('m1', before.m1)} do ${fmtMetric('m1', after.m1)}, ale przycięć na godzinę gry na słabym sprzęcie jest ${fmtFixed(after.m6, 2)} zamiast ${fmtFixed(before.m6, 2)}. Obie liczby pochodzą z tych samych sesji. Która odpowiada na pytanie — i jak zapisać metrykę, żeby następnym razem nie było dwóch odpowiedzi?`;
  },
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
