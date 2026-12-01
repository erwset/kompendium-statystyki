import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtPctPair, krotnie, verbFor } from '../../engine/format';
import type { Color, Env, Lesson, OverlaySpec, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import { WEEKLY_RHYTHM } from '../../world';
import {
  ALPHA, BASE_OPTS, DAYS_AFTER, DAYS_BEFORE, DEFAULT_SEED_X, WEAK_SHARE, N_BIG, N_SMALL, NEW_SHARE, RATIO_TRUE, SHARE_BEFORE,
  SPLITS, STREAM_ALARM_BIG, STREAM_ALARM_SMALL, STREAM_BIG, STREAM_SALT, STREAM_SPLITS, STREAM_WEEK, ULTRA_MS, WEEKS,
  type AssignKind, type Hist, type Pair, type Week,
  alarmRuns, alarmTruth, assignOf, balance, biasTruth, daysWord, drawWeekExact, freshShare, hits, shown, histOf, newSalt, ratioVerdict, seTruth,
  splitDiffs, stepNo, typicalImbalance, ultraShare, ultraShareOf,
} from './model';
import { sandbox } from './sandbox';
import { CAM, type BoardRow, type BarsLook, type HistLook, type Look, columnOf, diffFormula, imbalanceFormula, pctText, sceneOf, term } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  week: Week;
  big: Week;
  salt: number;
  hists: { weak: [Hist, Hist]; ultra: [Hist, Hist] } | null;
  /** Fałszywe alarmy tydzień po tygodniu (1 = p < 0,05): [200 sesji, 2 000 sesji]. */
  alarms: { losowy: [number[], number[]]; kalendarz: [number[], number[]] } | null;
}

const params: ParamDef[] = [
  { id: 'n', label: 'Tablica liczy z', kind: 'choice', default: String(N_SMALL), options: [N_SMALL, N_BIG].map((v) => ({ value: String(v), label: `${fmtInt(v)} sesji` })) },
  { id: 'ultra', label: 'Pokaż to, czego nie mierzymy', kind: 'toggle', default: false },
];
const nOf = (env: Env): number => (String(env.params.n) === String(N_BIG) ? N_BIG : N_SMALL);
const kindOf = (s: State): AssignKind => (s.phase >= stepNo('kalendarz') ? 'kalendarz' : 'losowy');

const setup = (env: Env): State => ({
  phase: 0, salt: 0, hists: null, alarms: null,
  week: drawWeekExact(N_SMALL, env.rng(STREAM_WEEK), BASE_OPTS),
  big: drawWeekExact(N_BIG, env.rng(STREAM_BIG), BASE_OPTS),
});

// ── liczby pokazywane w tekstach i na scenie ──
const balOf = (s: State, n: number, kind: AssignKind = kindOf(s)) => {
  const w = n === N_BIG ? s.big : s.week;
  return balance(w, assignOf(kind, w, s.salt));
};
const vs = (p: Pair): string => `${pctText(p[0])} kontra ${pctText(p[1])}`;
const DAY_GEN = ['poniedziałku', 'wtorku', 'środy', 'czwartku', 'piątku', 'soboty', 'niedzieli'] as const;
/** „od czwartku do niedzieli” — zakres dni słowami. */
const daysSpan = (days: readonly number[]): string => `od ${DAY_GEN[days[0]]} do ${DAY_GEN[days[days.length - 1]]}`;
const TRUTH_200 = 100 * typicalImbalance(WEAK_SHARE, N_SMALL / 2, N_SMALL / 2);
const TRUTH_2000 = 100 * typicalImbalance(WEAK_SHARE, N_BIG / 2, N_BIG / 2);
/** Największa typowa nierównowaga: cecha o udziale 50%. */
const TRUTH_2000_MAX = 100 * typicalImbalance(0.5, N_BIG / 2, N_BIG / 2);
const F_BEFORE = freshShare(DAYS_BEFORE), F_AFTER = freshShare(DAYS_AFTER);
const U_BEFORE = ultraShareOf(DAYS_BEFORE, BASE_OPTS.ultraDiff), U_AFTER = ultraShareOf(DAYS_AFTER, BASE_OPTS.ultraDiff);
const BIAS = biasTruth('kalendarz', BASE_OPTS);
const ALARM = { losowy: [alarmTruth('losowy', N_SMALL, BASE_OPTS), alarmTruth('losowy', N_BIG, BASE_OPTS)], kalendarz: [alarmTruth('kalendarz', N_SMALL, BASE_OPTS), alarmTruth('kalendarz', N_BIG, BASE_OPTS)] };
const SE = [seTruth('kalendarz', N_SMALL, BASE_OPTS), seTruth('kalendarz', N_BIG, BASE_OPTS)];
const ms2 = (x: number): string => fmtFixed(x, 2);
const BIAS_TEXT = `+${ms2(BIAS)} ms`;
const SHOWN_DU = shown(fmtFixed(U_AFTER, 3)) - shown(fmtFixed(U_BEFORE, 3));

/** „0,10 × 1 + 0,20 × 1,2 + … = 1,27” — licznik średniej ważonej udziału cechy po dniach. */
function weightedSum(days: number[], share: (d: number) => number): { text: string; sum: number; den: number } {
  const sum = days.reduce((a, d) => a + shown(fmtFixed(share(d), 2)) * WEEKLY_RHYTHM[d], 0);
  const den = days.reduce((a, d) => a + WEEKLY_RHYTHM[d], 0);
  return { text: days.map((d) => `${fmtFixed(share(d), 2)} × ${fmtNum(WEEKLY_RHYTHM[d], 1)}`).join(' + '), sum, den };
}
const FRESH_SUM = weightedSum(DAYS_AFTER, (d) => NEW_SHARE[d]);
const ULTRA_SUM = weightedSum(DAYS_AFTER, (d) => ultraShare(d, BASE_OPTS.ultraDiff));

// ── scena ──
function gridColors(s: State, reveal = 1, from?: State): Color[] {
  if (s.phase < stepNo('losowanie')) return s.week.day.map(() => 'neutral');
  const g = assignOf(kindOf(s), s.week, s.salt);
  const col = (k: number): Color => (k === 1 ? 'orange' : 'blue');
  if (reveal >= 1) return g.map(col);
  if (from && from.phase >= stepNo('losowanie')) {
    const g0 = assignOf(kindOf(from), from.week, from.salt), cols = columnOf(s.week), maxC = Math.max(...cols) + 1;
    return g.map((k, i) => (cols[i] < reveal * maxC ? col(k) : col(g0[i])));
  }
  return g.map((k, i) => (i < reveal * g.length ? col(k) : 'neutral'));
}
function boardOf(s: State, env: Env, grow = 1, from?: State): Look['board'] {
  if (s.phase < stepNo('losowanie')) return null;
  const n = nOf(env), b = balOf(s, n);
  const b0 = from && from.phase >= stepNo('losowanie') ? balOf(from, n) : null;
  const mix = (p: Pair, q: Pair | undefined): Pair => (q && grow < 1 ? [q[0] + (p[0] - q[0]) * grow, q[1] + (p[1] - q[1]) * grow] : p);
  const rows: BoardRow[] = [{ key: 'weak', pair: mix(b.weak, b0?.weak) }, { key: 'fresh', pair: mix(b.fresh, b0?.fresh) }];
  if (s.phase >= stepNo('ukryte')) rows.push({ key: 'ultra', pair: mix(b.ultra, b0?.ultra) });
  return { rows, x: 1.2, title: n === N_BIG ? `tablica równowagi (z ${fmtInt(N_BIG)} sesji)` : 'tablica równowagi', grow: b0 ? 1 : grow };
}
function histLook(s: State, grow = 1): HistLook | null {
  if (!s.hists || (s.phase !== stepNo('nierownowaga') && s.phase !== stepNo('ukryte'))) return null;
  const ultra = s.phase === stepNo('ukryte'), [a, b] = ultra ? s.hists.ultra : s.hists.weak;
  return { a, b, grow, labelA: `${fmtInt(N_SMALL)} sesji (${fmtInt(N_SMALL / 2)} / ${fmtInt(N_SMALL / 2)})`, labelB: `${fmtInt(N_BIG)} sesji (${fmtInt(N_BIG / 2)} / ${fmtInt(N_BIG / 2)})`,
    axisTitle: `różnica odsetka ${ultra ? 'ultra' : 'słabego sprzętu'}: nowe − stare (punkty procentowe)` };
}
function barsLook(s: State, weeks = WEEKS): BarsLook | null {
  if (!s.alarms || (s.phase !== stepNo('alarmy') && s.phase !== stepNo('odpowiedz'))) return null;
  const items = (['losowy', 'kalendarz'] as const).flatMap((k) => [0, 1].map((j) => {
    const h = hits(s.alarms![k][j].slice(0, weeks));
    return { key: `${k}${j}`, label: `${k === 'losowy' ? 'losowo' : 'kalendarz'} · ${fmtInt(j === 0 ? N_SMALL : N_BIG)}`, share: h / WEEKS, text: `${h} / ${WEEKS}`, truth: `rachunek ${fmtPct(ALARM[k][j])}` };
  }));
  return { title: `tygodnie z p < ${fmtNum(ALPHA)} przy zerowym efekcie (na ${WEEKS})`, items, alpha: ALPHA };
}
function truthTable(): OverlaySpec {
  const [sb, sa] = fmtPctPair(SHARE_BEFORE, 1);
  const weak = WEAK_SHARE;
  return {
    kind: 'table', id: 'rachunek', placement: 'bottom', title: 'Rachunek z udziałów dni (bez losowania)',
    columns: [`stare: ${daysWord(DAYS_BEFORE)}`, `nowe: ${daysWord(DAYS_AFTER)}`],
    rows: [
      { header: 'udział sesji', cells: [{ text: sb }, { text: sa }] },
      { header: 'nowi gracze', cells: [{ text: pctText(F_BEFORE) }, { text: pctText(F_AFTER), strong: true }] },
      { header: 'ultra', cells: [{ text: pctText(U_BEFORE) }, { text: pctText(U_AFTER), strong: true }] },
      { header: 'słaby sprzęt', cells: [{ text: pctText(weak) }, { text: pctText(weak) }] },
    ],
  };
}
const CONDITIONS: Array<[string, string]> = [
  ['1. w obu okresach grają tacy sami gracze, także pod względem cech niezapisanych', 'w weekend więcej nowych graczy i więcej ultra'],
  ['2. poza zmianą nic innego się nie zmienia', 'sterowniki, wydarzenia, rytm tygodnia (porównuj pełne tygodnie)'],
  ['3. metryka nie ma trendu', 'czas klatki rośnie z miesiąca na miesiąc'],
  ['4. datę zmiany nie wybrano z powodu wartości metryki', 'zmiana po wyjątkowo złym tygodniu'],
  ['5. sposób pomiaru jest ten sam', 'nowa wersja licznika klatek'],
];
const conditionsTable: OverlaySpec = {
  kind: 'table', id: 'warunki', placement: 'bottom', title: 'Kiedy kalendarz byłby jak losowanie',
  columns: ['co by go złamało w Arenie'], rows: CONDITIONS.map(([h, c]) => ({ header: h, cells: [{ text: c }] })),
};
const CAPTIONS = [
  `Tydzień w Arenie: ${fmtCount(N_SMALL, 'sesja', 'sesje', 'sesji')}, jeszcze bez przydziału.`,
  'Klocek = sesja. Kolumny to dni od poniedziałku do niedzieli.',
  'Niebieski = stare oświetlenie, pomarańczowy = nowe. Przydział: skrót identyfikatora.',
  `Histogramy: ${fmtInt(SPLITS)} losowych podziałów. Pas = typowa nierównowaga ze wzoru.`,
  'Ultra nie trafia do logów, a mimo to los wyrównuje je tak samo jak sprzęt.',
  `Przydział kalendarzem: ${daysWord(DAYS_BEFORE)} stare, ${daysWord(DAYS_AFTER)} nowe.`,
  `Słupki: w ilu z ${fmtInt(WEEKS)} tygodni test Welcha dał p < ${fmtNum(ALPHA)}, choć oświetlenie nic nie zmienia.`,
  'Warunki, których przy kalendarzu trzeba bronić osobno.',
  'Kalendarz przechyla skład grup; losowanie nie.',
];
function look(s: State, env: Env): Look {
  return {
    cam: CAM, grid: { week: s.week, colors: gridColors(s), showUltra: Boolean(env.params.ultra) && s.phase >= stepNo('ukryte'), marks: s.phase >= 1 },
    gridTitle: `Tydzień w Arenie: ${fmtInt(N_SMALL)} sesji`,
    board: boardOf(s, env), hists: histLook(s), bars: barsLook(s),
    overlay: s.phase === stepNo('kalendarz') ? truthTable() : s.phase === stepNo('warunki') ? conditionsTable : null,
    caption: CAPTIONS[s.phase] + (nOf(env) === N_BIG && s.phase >= stepNo('losowanie') ? ` Tablica liczy z ${fmtInt(N_BIG)} sesji tego samego świata, siatka pokazuje ${fmtInt(N_SMALL)}.` : ''),
  };
}
const view = (s: State, env: Env): SceneSpec => sceneOf(look(s, env));

// ── wzory ──
// ── predykcje ──
export const PREDICT_RATIO = '11.3-p-ile-razy', PREDICT_ALARMS = '11.3-p-alarmy';
const predictRatio: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATIO, title: 'ile razy węższy histogram',
  prompt: `Przy ${fmtInt(N_SMALL)} sesjach (${fmtInt(N_SMALL / 2)} / ${fmtInt(N_SMALL / 2)}) różnica odsetka słabego sprzętu między losowymi grupami wynosi typowo ok. ${fmtFixed(TRUTH_200, 1)} punktu procentowego. **Ile razy węższy będzie histogram takich różnic przy ${fmtInt(N_BIG)} sesjach?**`,
  input: { type: 'number', min: 1, max: 20, step: 0.1, format: (v) => krotnie(v, 1) },
  hints: [
    'Szersza czy węższa — to oczywiste. Pytanie, jak szybko szum maleje z liczbą sesji.',
    `We wzorze na typową nierównowagę liczba sesji siedzi pod pierwiastkiem: 1 / ${fmtInt(N_SMALL / 2)} + 1 / ${fmtInt(N_SMALL / 2)} zamienia się w 1 / ${fmtInt(N_BIG / 2)} + 1 / ${fmtInt(N_BIG / 2)}.`,
    `Liczba sesji rośnie ${krotnie(N_BIG / N_SMALL, 0)}, więc histogram zwęża się pierwiastek z ${fmtInt(N_BIG / N_SMALL)} = ${fmtNum(RATIO_TRUE, 2)} raza.`,
  ],
  explanation: `Nierównowaga przy losowaniu maleje jak 1 / pierwiastek z liczby sesji: ${krotnie(N_BIG / N_SMALL, 0)} więcej sesji to ${fmtNum(RATIO_TRUE, 2)} raza węższy histogram.`,
  reveal: (answer, state) => {
    const s = state as State, g = Number(answer), verdict = ratioVerdict(g);
    const [a, b] = s.hists!.weak, sim = shown(fmtFixed(a.sd, 1)) / shown(fmtFixed(b.sd, 1));
    return {
      truthText: `${fmtNum(RATIO_TRUE, 2)} raza (pierwiastek z ${fmtInt(N_BIG / N_SMALL)}); w tym losowaniu ${krotnie(sim, 1)}`,
      verdict,
      comment: verdict === 'trafione' ? 'Dobrze: szum maleje jak pierwiastek z liczby sesji.'
        : Math.abs(g - N_BIG / N_SMALL) < Math.abs(g - RATIO_TRUE) ? `${krotnie(N_BIG / N_SMALL, 0)} więcej sesji nie zwęża histogramu ${krotnie(N_BIG / N_SMALL, 0)}: liczba sesji stoi we wzorze pod pierwiastkiem.`
          : 'Liczba sesji stoi we wzorze pod pierwiastkiem, więc zwężenie to pierwiastek z ilorazu liczb sesji.',
    };
  },
  samples: { correct: Math.round(RATIO_TRUE * 10) / 10, wrong: N_BIG / N_SMALL },
};
const predictAlarms: PredictTask = {
  kind: 'predykcja', id: PREDICT_ALARMS, title: 'fałszywe alarmy kalendarza',
  prompt: `Przy ${fmtInt(N_SMALL)} sesjach kalendarz daje p < ${fmtNum(ALPHA)} w ok. ${fmtPct(ALARM.kalendarz[0])} tygodni, choć oświetlenie nic nie zmienia. **Co stanie się z tym odsetkiem przy ${fmtInt(N_BIG)} sesjach?**`,
  input: { type: 'choice', options: [
    { id: 'wzrosnie', text: 'wzrośnie' },
    { id: 'zmaleje', text: `zmaleje w stronę ${fmtPct(ALPHA)}` },
    { id: 'bez-zmian', text: 'zostanie mniej więcej taki sam' },
  ] },
  hints: [
    'Zastanów się, co z większą liczbą sesji dzieje się z szumem, a co z przechyleniem składu grup.',
    'Przechylenie składu przy kalendarzu nie zależy od liczby sesji. Szum różnicy średnich maleje.',
    `Pozorny efekt ${BIAS_TEXT} stoi, a błąd różnicy spada z ${ms2(SE[0])} do ${ms2(SE[1])} ms — test widzi ten sam pozorny efekt coraz wyraźniej.`,
  ],
  explanation: 'Stałe przechylenie przy malejącym szumie wygląda coraz „pewniej”, więc fałszywych alarmów przybywa.',
  reveal: (answer, state) => {
    const s = state as State, c = s.alarms!.kalendarz.map(hits);
    const verdict = answer === 'wzrosnie' ? 'trafione' : answer === 'bez-zmian' ? 'blisko' : 'daleko';
    return {
      truthText: `wzrośnie: w tym losowaniu z ${c[0]} do ${c[1]} tygodni na ${WEEKS} (rachunek: ${fmtPct(ALARM.kalendarz[0])} → ${fmtPct(ALARM.kalendarz[1])})`,
      verdict,
      comment: verdict === 'trafione' ? 'Tak: obciążenie stoi, szum maleje, więc test coraz częściej „widzi” efekt, którego nie ma.'
        : verdict === 'blisko' ? 'Przechylenie rzeczywiście się nie zmienia, ale szum maleje — ten sam pozorny efekt staje się coraz bardziej „istotny”.'
          : 'Więcej danych zmniejsza tylko szum. Przechylenie składu zostaje, więc test częściej je wykrywa jako „efekt”.',
    };
  },
  samples: { correct: 'wzrosnie', wrong: 'zmaleje' },
};

// ── kroki ──
const ease1 = (t: number): number => ease(Math.min(1, Math.max(0, t)));
const steps: Array<Step<State>> = [
  {
    id: 'propozycje', title: 'Dwie propozycje',
    what: (s) => {
      const cnt = DAYS_BEFORE.concat(DAYS_AFTER).map((d) => s.week.day.filter((x) => x === d).length);
      return `Na siatce leży ${fmtCount(N_SMALL, 'sesja', 'sesje', 'sesji')} jednego tygodnia w Arenie, ułożonych według dnia: od poniedziałku do niedzieli. W poniedziałek ${verbFor(cnt[0], 'jest', 'są', 'jest')} ${fmtCount(cnt[0], 'sesja', 'sesje', 'sesji')}, w sobotę ${fmtInt(cnt[5])}, więc weekend zajmuje więcej kolumn ([[rytm tygodniowy]]). Kropka oznacza słaby sprzęt, obwódka — nowego gracza. Nikt nie ma jeszcze przydzielonej wersji oświetlenia.`;
    },
    why: `Obie propozycje dzielą te same sesje na dwie grupy. Różnią się tylko tym, kto decyduje o przydziale: los (A) albo kalendarz (B). W kroku ${stepNo('losowanie')} decyduje los.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'losowanie', title: 'Losowanie',
    what: (s) => {
      const b = balOf(s, N_SMALL);
      return `Każda sesja dostaje liczbę ze skrótu swojego identyfikatora (jak w lekcji 4.12). ${fmtInt(N_SMALL / 2)} sesji z najmniejszymi liczbami dostaje nowe oświetlenie (pomarańczowe), reszta zostaje przy starym (niebieskie). To [[losowy przydział]] (random assignment), a porównanie tak utworzonych grup w tym samym czasie to [[eksperyment z losowym przydziałem]] (randomized experiment). Tablica równowagi w tym losowaniu: słaby sprzęt ${vs(b.weak)}, nowi gracze ${vs(b.fresh)}.`;
    },
    why: `Nikt nie dobierał grup, a ich skład jest zbliżony: różnice biorą się tylko z tego, jak padł los. W kroku ${stepNo('nierownowaga')} sprawdzimy, jak duże różnice daje sam los.`,
    formulas: (s) => [diffFormula(balOf(s, N_SMALL).weak, 'odsetek słabego sprzętu')],
    apply: (s, env) => ({ ...s, phase: 2, salt: newSalt(env.rng(STREAM_SALT)) }),
    animate: {
      duration: 2.5, lead: 'Sesje po kolei dostają wersję oświetlenia ze skrótu identyfikatora.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const l = look(next, env), p = ease1(t / 0.8), g = ease1((t - 0.8) / 0.2);
        return sceneOf({ ...l, grid: { ...l.grid!, colors: gridColors(next, p) }, board: boardOf(next, env, Math.max(0.001, g)) });
      },
    },
  },
  {
    id: 'nierownowaga', title: 'Jak duża bywa nierównowaga', predict: predictRatio,
    what: (s) => {
      const [a, b] = s.hists!.weak, sa = fmtFixed(a.sd, 1), sb = fmtFixed(b.sd, 1);
      const ratio = shown(sa) / shown(sb);
      return `Dzielimy te same sesje losowo jeszcze ${fmtInt(SPLITS)} razy i za każdym razem notujemy różnicę odsetka słabego sprzętu (nowe − stare). Górny histogram: ${fmtInt(N_SMALL)} sesji, dolny: ${fmtInt(N_BIG)} sesji z tego samego świata. Pas pokazuje typową nierównowagę ze wzoru: ±${fmtFixed(TRUTH_200, 1)} i ±${fmtFixed(TRUTH_2000, 1)} punktu procentowego. W tym losowaniu rozrzut różnic wyniósł ${sa} i ${sb} punktu procentowego, czyli ${sa} / ${sb} = ${fmtFixed(ratio, 1)}.`;
    },
    why: `Nierównowaga przy losowaniu to szum. Maleje jak 1 / pierwiastek z liczby sesji: ${krotnie(N_BIG / N_SMALL, 0)} więcej sesji daje ${fmtNum(RATIO_TRUE, 2)} raza węższy histogram. Ten sam szum test statystyczny już uwzględnia w [[błąd standardowy|błędzie standardowym]] (lekcja 6.2).`,
    formulas: () => [imbalanceFormula(WEAK_SHARE, N_SMALL / 2, N_SMALL / 2, 'słaby sprzęt'), imbalanceFormula(WEAK_SHARE, N_BIG / 2, N_BIG / 2, 'słaby sprzęt')],
    apply: (s, env) => {
      const rng = env.rng(STREAM_SPLITS), flag = (w: Week, k: 'hw' | 'ultra'): number[] => w[k].map((v) => (k === 'hw' ? (v === 0 ? 1 : 0) : v));
      const h = (w: Week, k: 'hw' | 'ultra'): Hist => { const v = flag(w, k); return histOf(v, splitDiffs(v, SPLITS, rng)); };
      return { ...s, phase: 3, hists: { weak: [h(s.week, 'hw'), h(s.big, 'hw')], ultra: [h(s.week, 'ultra'), h(s.big, 'ultra')] } };
    },
    animate: {
      duration: 2.5, lead: `Dzielimy sesje losowo ${fmtInt(SPLITS)} razy i notujemy różnicę odsetka słabego sprzętu.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf({ ...look(next, env), hists: histLook(next, Math.max(0.001, ease1(t))) })),
    },
  },
  {
    id: 'ukryte', title: 'To, czego nie mierzymy', controls: ['ultra', 'n'],
    what: (s) => {
      const b = balOf(s, N_SMALL), [a, bb] = s.hists!.ultra;
      return `Ultra to ustawienia graficzne, których nie ma w logach; dokładają ${fmtNum(ULTRA_MS)} ms do czasu klatki. Na tablicy pojawia się trzeci wiersz: w tym losowaniu ultra ma ${vs(b.ultra)}. Histogramy pokazują teraz różnice odsetka ultra z ${fmtInt(SPLITS)} podziałów: typowo ±${fmtFixed(a.truth, 1)} punktu procentowego przy ${fmtInt(N_SMALL)} sesjach i ±${fmtFixed(bb.truth, 1)} przy ${fmtInt(N_BIG)}, prawie tyle samo co przy sprzęcie. Grupy o podobnych udziałach wszystkich cech, zmierzonych i niezmierzonych, to [[równowaga grup]] (covariate balance). Przełącznik „pokaż to, czego nie mierzymy” podwyższa klocki sesji z ultra.`;
    },
    why: 'Los nie wie nic o żadnej cesze, więc nie może żadnej przechylić systematycznie — także takiej, o której nie mamy pojęcia. Wyrównanie w analizie (lekcja 11.11) tego nie potrafi: wyrównuje tylko cechy zapisane w logach.',
    formulas: (s) => {
      const u = s.week.ultra.reduce((a, b) => a + b, 0) / s.week.ultra.length;
      return [imbalanceFormula(u, N_SMALL / 2, N_SMALL / 2, 'ultra w tym tygodniu', 3)];
    },
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'kalendarz', title: 'Kalendarz', controls: ['n', 'ultra'],
    what: (s) => {
      const b = balOf(s, N_SMALL);
      return `Teraz o przydziale decyduje kalendarz: od poniedziałku do środy stare oświetlenie, od czwartku do niedzieli nowe. To [[mechanizm przydziału]] (assignment mechanism) propozycji B — reguła, która decyduje, kto dostaje zmianę. W tej siatce: nowi gracze ${vs(b.fresh)}, ultra ${vs(b.ultra)}, słaby sprzęt ${vs(b.weak)}. Tabela liczy to samo z udziałów dni, bez losowania. Na przykład nowi w grupie nowej: ${FRESH_SUM.text} = ${fmtNum(FRESH_SUM.sum, 2)}, a ${fmtNum(FRESH_SUM.sum, 2)} / ${fmtNum(FRESH_SUM.den, 1)} = ${pctText(F_AFTER)}.`;
    },
    why: `Przy kalendarzu o przydziale decyduje dzień tygodnia, a dzień tygodnia wiąże się z tym, kto gra: w weekend jest więcej nowych graczy i więcej ultra. Dzień jest [[wspólna przyczyna|wspólną przyczyną]] wersji oświetlenia i składu grup (lekcja 11.1). Przełącz ${fmtInt(N_SMALL)} / ${fmtInt(N_BIG)} sesji: różnice stoją w miejscu, bo to nie szum.`,
    formulas: () => [
      { result: term('udział nowych graczy w grupie nowej', F_AFTER, pctText(F_AFTER), 'nowe'), expr: [term(`suma (udział nowych w dniu × ruch dnia) ${daysSpan(DAYS_AFTER)}`, FRESH_SUM.sum, fmtNum(FRESH_SUM.sum, 2)), '/', term(`suma ruchu ${daysSpan(DAYS_AFTER)}`, FRESH_SUM.den, fmtNum(FRESH_SUM.den, 1))] },
      { result: term('udział ultra w grupie nowej', U_AFTER, pctText(U_AFTER), 'nowe'), expr: [term(`suma (udział ultra w dniu × ruch dnia) ${daysSpan(DAYS_AFTER)}`, ULTRA_SUM.sum, fmtNum(ULTRA_SUM.sum, 2)), '/', term(`suma ruchu ${daysSpan(DAYS_AFTER)}`, ULTRA_SUM.den, fmtNum(ULTRA_SUM.den, 1))] },
    ],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: {
      duration: 2.5, lead: 'Kolumny dni po kolei dostają wersję oświetlenia według kalendarza.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const l = look(next, env), p = ease1(t);
        return sceneOf({ ...l, grid: { ...l.grid!, colors: gridColors(next, p, prev) }, board: boardOf(next, env, p, prev), hists: histLook(prev, Math.max(0.001, 1 - p)), overlay: null });
      },
    },
  },
  {
    id: 'alarmy', title: 'Skutek: fałszywe alarmy rosną z danymi', predict: predictAlarms,
    what: (s) => {
      const r = s.alarms!.losowy.map(hits), c = s.alarms!.kalendarz.map(hits);
      return `Symulujemy ${fmtInt(WEEKS)} tygodni, w których oświetlenie nic nie zmienia, przy ${fmtInt(N_SMALL)} i przy ${fmtInt(N_BIG)} sesjach, i za każdym razem robimy test Welcha. Każde p < ${fmtNum(ALPHA)} to [[fałszywy alarm]]. W tym losowaniu: losowo ${r[0]} i ${r[1]} na ${WEEKS}, kalendarz ${c[0]} i ${c[1]} na ${WEEKS}. Rachunek bez losowania: losowo ${fmtPct(ALARM.losowy[0])} przy każdej liczbie sesji, kalendarz ${fmtPct(ALARM.kalendarz[0])} przy ${fmtInt(N_SMALL)} i ${fmtPct(ALARM.kalendarz[1])} przy ${fmtInt(N_BIG)}. Pozorny efekt: ${fmtFixed(SHOWN_DU, 3)} × ${fmtNum(ULTRA_MS)} = ${ms2(SHOWN_DU * ULTRA_MS)} ms.`;
    },
    why: `Przy losowaniu [[wymienialność]] grup (lekcja 7.1) zachodzi z założenia, więc test dotrzymuje obietnicy ${fmtPct(ALPHA)} fałszywych alarmów. Przy kalendarzu nie: pozorny efekt ${BIAS_TEXT} stoi w miejscu, a szum maleje. Przy ${fmtInt(N_SMALL)} sesjach to ${ms2(BIAS)} / ${ms2(SE[0])} = ${fmtFixed(shown(ms2(BIAS)) / shown(ms2(SE[0])), 1)} błędu różnicy, przy ${fmtInt(N_BIG)} już ${ms2(BIAS)} / ${ms2(SE[1])} = ${fmtFixed(shown(ms2(BIAS)) / shown(ms2(SE[1])), 1)}. Więcej danych daje coraz „pewniejszy” błędny wynik.`,
    formulas: () => [{
      result: term('pozorny efekt', BIAS, BIAS_TEXT, 'nowe'),
      expr: ['(', term('udział ultra w grupie nowej', U_AFTER, fmtFixed(U_AFTER, 3), 'nowe'), '−', term('udział ultra w grupie starej', U_BEFORE, fmtFixed(U_BEFORE, 3), 'stare'), ') ×', term('wpływ ultra na klatkę [ms]', ULTRA_MS, fmtNum(ULTRA_MS))],
      note: 'oświetlenie naprawdę nic nie zmienia',
    }],
    apply: (s, env) => {
      const [a, b] = alarmRuns(env.seed, () => env.rng(STREAM_ALARM_SMALL), () => env.rng(STREAM_ALARM_BIG));
      return { ...s, phase: 6, alarms: { losowy: [a.losowy, b.losowy], kalendarz: [a.kalendarz, b.kalendarz] } };
    },
    animate: {
      duration: 3, lead: `Symulujemy ${fmtInt(WEEKS)} tygodni bez żadnego efektu oświetlenia i liczymy tygodnie z p < ${fmtNum(ALPHA)}.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf({ ...look(next, env), bars: barsLook(next, Math.round(t * WEEKS)) })),
    },
  },
  {
    id: 'warunki', title: 'Kiedy kalendarz byłby jak losowanie',
    what: `Tabela zbiera ${fmtCount(CONDITIONS.length, 'warunek', 'warunki', 'warunków')}, przy których porównanie ${daysWord(DAYS_BEFORE)} z ${daysWord(DAYS_AFTER)} działałoby jak losowanie: ci sami gracze (także pod względem cech niezapisanych), nic innego się nie zmienia, brak trendu metryki, data zmiany niezależna od metryki, ten sam pomiar. Żadnego z nich nie da się w pełni sprawdzić — co najwyżej uprawdopodobnić (lekcje 11.4 i 11.14).`,
    why: 'Przy losowaniu wszystkie te warunki spełnia sam mechanizm przydziału. Przy przed/po przydziału dokonał kalendarz, więc analityk musi bronić każdego warunku osobno.',
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => `Propozycja B nie jest równoważna A. Dzień tygodnia decyduje i o wersji oświetlenia, i o tym, kto gra: nowi gracze ${pctText(F_BEFORE)} kontra ${pctText(F_AFTER)}, ultra ${pctText(U_BEFORE)} kontra ${pctText(U_AFTER)}. Przy zerowym efekcie daje to ${BIAS_TEXT} i fałszywy alarm w ok. ${fmtPct(ALARM.kalendarz[1])} tygodni przy ${fmtInt(N_BIG)} sesjach (w tym losowaniu ${hits(s.alarms!.kalendarz[1])} na ${WEEKS}). Losowy przydział wyrównuje wszystkie cechy: przy ${fmtInt(N_BIG)} sesjach typowa nierównowaga to ±${fmtFixed(TRUTH_2000, 1)} punktu procentowego dla słabego sprzętu i najwyżej ±${fmtFixed(TRUTH_2000_MAX, 1)} dla dowolnej cechy, a ten szum test uwzględnia.`,
    why: `Jeśli losowanie jest niemożliwe, trzeba co najmniej porównywać pełne tygodnie i bronić warunków z kroku ${stepNo('warunki')}. Najlepiej wdrożyć zmianę tak, żeby losowanie było możliwe (lekcja 11.15).`,
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.3', title: 'Pół tygodnia stare oświetlenie, pół nowe — czy to nie to samo co losowanie?', part: 11, level: 'rdzeń', requires: ['11.2'], defaultSeed: DEFAULT_SEED_X,
  question: `Zespół chce przez tydzień sprawdzić nowe oświetlenie Areny. Propozycja A: każda sesja dostaje stare albo nowe oświetlenie losowo (skrót identyfikatora sesji). Propozycja B, „prostsza”: od poniedziałku do środy stare, od czwartku do niedzieli nowe. Obie dadzą około ${fmtInt(N_BIG / 2)} sesji w każdej wersji. Czy B jest równie dobra jak A, a jeśli nie, co musiałoby być prawdą, żeby była?`,
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
