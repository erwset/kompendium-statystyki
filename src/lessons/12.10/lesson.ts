/** Lekcja 12.10 — Zachowanie w sesji: lejek, retencja, kohorty i krzywa powrotów z cenzurowaniem. */
import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  C15, C16, DEFAULT_SEED_12_10, DRAWN_PER_COHORT, EXPORT_DAY, FUNNEL, HORIZON, MIN_AT_RISK, N_PLAYERS, Z95_SHOWN,
  analyze, buildVerdict, compareAt, drawLessonCohorts, stepNo, type Analysis, type Comparison, type Player,
} from './model';
import { cohortScene, funnelScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; p15: readonly Player[]; p16: readonly Player[] }

const setup = (env: Env): State => ({ phase: 0, ...drawLessonCohorts(env) });
export const analysisOf = (s: State): Analysis => analyze(s.p15, s.p16, EXPORT_DAY);

/** Okno obserwacji kohorty w dniu eksportu: od (eksport − ostatni dzień startu) do (eksport − pierwszy dzień startu). */
const winMin = (c: typeof C15): number => EXPORT_DAY - c.lastDay, winMax = (c: typeof C15): number => EXPORT_DAY - c.firstDay;
const pp = (x: number): string => `${fmtFixed(x, 1)} punktu procentowego`;
const p1 = (x: number): string => fmtPct(x, 1);
const sum = (a: Uint8Array): number => a.reduce((t, v) => t + v, 0);
const within = (a: Analysis, which: '15' | '16'): number => {
  const o = which === '15' ? a.o15 : a.o16;
  let k = 0;
  for (let i = 0; i < o.n; i++) if (o.events[i] === 1 && o.times[i] <= HORIZON) k++;
  return k;
};

/** Dzień porównania z suwaka, zablokowany na ostatnim dniu z co najmniej 30 narażonymi w 1.6. */
export function compareDay(a: Analysis, env: Env): { asked: number; day: number } {
  const asked = Number(env.params.dzien ?? HORIZON);
  return { asked, day: Math.max(1, Math.min(asked, a.lastOk16)) };
}

function view(s: State, env: Env, curtain = 1): SceneSpec {
  if (s.phase <= 2) return funnelScene({ showPct: s.phase >= 1, showOther: s.phase >= 2 });
  const a = analysisOf(s), mature = s.phase === 5 && env.params.dojrzali !== false;
  let band15 = `${fmtInt(N_PLAYERS)} graczy, pierwsza sesja w dniach ${C15.firstDay}–${C15.lastDay}`;
  let band16 = `${fmtInt(N_PLAYERS)} graczy, pierwsza sesja w dniach ${C16.firstDay}–${C16.lastDay}`;
  if (s.phase === 4) {
    band15 = `okno ${winMin(C15)}–${winMax(C15)} dni · wróciło do dziś ${p1(a.today15)}`;
    band16 = `okno ${winMin(C16)}–${winMax(C16)} dni · wróciło do dziś ${p1(a.today16)}`;
  } else if (s.phase === 5) {
    band15 = mature ? `dojrzali: ${fmtInt(a.mature15.count)} z ${fmtInt(N_PLAYERS)} · w ciągu ${HORIZON} dni wróciło ${p1(a.mature15.value)}` : `wszyscy · w ciągu ${HORIZON} dni wróciło ${p1(a.within15)}`;
    band16 = mature ? `dojrzali: ${fmtInt(a.mature16.count)} z ${fmtInt(N_PLAYERS)} · w ciągu ${HORIZON} dni wróciło ${p1(a.mature16.value)}` : `wszyscy · w ciągu ${HORIZON} dni wróciło ${p1(a.within16)}`;
  }
  const day = s.phase === 7 ? compareDay(a, env).day : HORIZON;
  const captions: Record<number, string> = {
    3: `Każda linia to gracz (rysujemy co ${N_PLAYERS / DRAWN_PER_COHORT}.): od pierwszej sesji do powrotu (kulka) albo do eksportu (kreska — urwany).`,
    4: 'Gracze buildu 1.6 dołączyli w ostatnich dniach przed eksportem: ich linie są krótkie, większość kończy się kreską.',
    5: mature ? `Przyciemnieni: gracze obserwowani krócej niż ${HORIZON} dni — wyłączeni z porównania.` : `Wszyscy gracze; urwani przed ${HORIZON}. dniem liczeni jak niepowracający.`,
    6: 'Krzywe powrotów (Kaplan–Meier, zdarzenie = powrót): retencja = 1 − odsetek jeszcze niepowracających. Pasy: przedziały 95%.',
    7: 'Krzywą porównujemy tylko w dniach, w których obie kohorty mają dość narażonych.',
    8: `Retencja ${HORIZON}-dniowa z krzywych powrotów, porównana w tym samym dniu.`,
  };
  return cohortScene({
    a, p15: s.p15, p16: s.p16, days: [10, 46], band15, band16, muteBelow: mature ? HORIZON : null,
    curves: s.phase >= 6 ? curtain : null, day: s.phase >= 6 ? day : null, caption: captions[s.phase] ?? '',
  });
}

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const pctTerm = (label: string, v: number, tag?: string) => term(label, v, fmtPct(v), tag);

function funnelFormulas(): LiveFormula[] {
  return [
    { result: pctTerm('krok „Arena po Tunelu”', FUNNEL.arenaAfter / FUNNEL.tunnel, 'lejek'),
      expr: [term('sesje w Arenie po Tunelu', FUNNEL.arenaAfter, fmtInt(FUNNEL.arenaAfter)), '/', term('sesje w Tunelu', FUNNEL.tunnel, fmtInt(FUNNEL.tunnel))] },
    { result: pctTerm('z początku do końca', FUNNEL.task / FUNNEL.sessions, 'lejek'),
      expr: [pctTerm('krok Tunel', FUNNEL.tunnel / FUNNEL.sessions), '×', pctTerm('krok Arena po Tunelu', FUNNEL.arenaAfter / FUNNEL.tunnel), '×', pctTerm('krok zadanie po Arenie', FUNNEL.task / FUNNEL.arenaAfter)] },
  ];
}

export function comparisonFormulas(c: Comparison): LiveFormula[] {
  const src = c.day === HORIZON ? `(z kroku ${stepNo('krzywa')})` : `w dniu ${fmtInt(c.day)}`;
  return [
    { result: term('różnica (punkty procentowe)', c.diff, fmtFixed(c.diff, 1), 'dzien'),
      expr: [term('retencja buildu 1.6 [%]', c.r16, fmtFixed(c.r16, 1), 'b16'), '−', term('retencja buildu 1.5 [%]', c.r15, fmtFixed(c.r15, 1), 'b15')] },
    { result: term('błąd różnicy', c.seShown, fmtFixed(c.seShown, 1)),
      expr: ['pierwiastek z (', term(`błąd buildu 1.5 ${src}`, c.se15, fmtFixed(c.se15, 1), 'b15'), '² +', term(`błąd buildu 1.6 ${src}`, c.se16, fmtFixed(c.se16, 1), 'b16'), '²)'] },
    { result: term('dolny koniec przedziału', c.lower, fmtFixed(c.lower, 1)),
      expr: [term('różnica', c.diff, fmtFixed(c.diff, 1)), '−', term('mnożnik 95%', Z95_SHOWN, fmtFixed(Z95_SHOWN, 2)), '×', term('błąd różnicy', c.seShown, fmtFixed(c.seShown, 1))] },
    { result: term('górny koniec przedziału', c.upper, fmtFixed(c.upper, 1)),
      expr: [term('różnica', c.diff, fmtFixed(c.diff, 1)), '+', term('mnożnik 95%', Z95_SHOWN, fmtFixed(Z95_SHOWN, 2)), '×', term('błąd różnicy', c.seShown, fmtFixed(c.seShown, 1))] },
  ];
}

const diffSentence = (c: Comparison): string =>
  `różnica = ${fmtFixed(c.r16, 1)} − ${fmtFixed(c.r15, 1)} = ${fmtFixed(c.diff, 1)} punktu procentowego, błąd różnicy = pierwiastek z (${fmtFixed(c.se15, 1)}² + ${fmtFixed(c.se16, 1)}²) = ${fmtFixed(c.seShown, 1)}, `
  + `przedział: ${fmtFixed(c.diff, 1)} − ${fmtFixed(Z95_SHOWN, 2)} × ${fmtFixed(c.seShown, 1)} = ${fmtFixed(c.lower, 1)} oraz ${fmtFixed(c.diff, 1)} + ${fmtFixed(Z95_SHOWN, 2)} × ${fmtFixed(c.seShown, 1)} = ${fmtFixed(c.upper, 1)}`;

/** Werdykt z przedziału różnicy (wspólny dla kroku 8 i testu). */
export function verdictOf(c: Comparison): 'lepszy' | 'gorszy' | 'niewiadomo' {
  if (c.lower > 0) return 'lepszy';
  if (c.upper < 0) return 'gorszy';
  return 'niewiadomo';
}

// ── predykcja przed krokiem 4 ──
export const PREDICT_BUILD = '12.10-p-build';
const predictBuild: PredictTask = {
  kind: 'predykcja', id: PREDICT_BUILD, title: 'który build ma lepszą retencję',
  prompt: `Panel z pytania podaje dla obu buildów odsetek graczy, którzy „wrócili do dziś”. **Który build ma lepszą retencję ${HORIZON}-dniową?**`,
  input: { type: 'choice', options: [{ id: '15', text: 'build 1.5' }, { id: '16', text: 'build 1.6' }, { id: 'niewiadomo', text: 'Nie da się powiedzieć z tych liczb' }] },
  hints: ['Zastanów się, kiedy gracze każdej kohorty zaczęli grać.', 'Gracz, który zaczął wczoraj, nie miał jeszcze kiedy wrócić.', `Gracze buildu 1.6 byli obserwowani od ${winMin(C16)} do ${winMax(C16)} dni, gracze buildu 1.5 — od ${winMin(C15)} do ${winMax(C15)} dni. „Wrócił do dziś” mierzy więc także długość obserwacji.`],
  explanation: 'Liczba „wrócił do dziś” zależy od tego, ile dni gracz miał na powrót. Kohorty obserwowane różnie długo trzeba porównać w tym samym horyzoncie.',
  reveal: (answer, state) => {
    const a = analysisOf(state as State), verdict = buildVerdict(String(answer));
    return {
      truthText: `Nie da się — gracze buildu 1.6 byli obserwowani od ${winMin(C16)} do ${winMax(C16)} dni`, verdict,
      comment: verdict === 'trafione'
        ? `Tak. Wynik buildu 1.6 (${p1(a.today16)}) zaniża krótka obserwacja, nie zachowanie graczy.`
        : verdict === 'blisko'
          ? `Kierunek może się zgadzać (sprawdzimy w krokach ${stepNo('dojrzali')}–${stepNo('horyzont')}), ale z tych dwóch liczb go nie wyczytasz: build 1.6 obserwowano krócej.`
          : `Odsetki z panelu (build 1.5: ${p1(a.today15)}, build 1.6: ${p1(a.today16)}) zależą także od tego, że gracze buildu 1.5 mieli od ${winMin(C15)} do ${winMax(C15)} dni na powrót, a gracze buildu 1.6 — najwyżej ${winMax(C16)}.`,
    };
  },
  samples: { correct: 'niewiadomo', wrong: '15' },
};

// ── kroki ──
const steps: Array<Step<State>> = [
  {
    id: 'lejek', title: 'Lejek w sesji',
    what: `Liczymy [[lejek]] (funnel) „Tunel → Arena → zadanie” w ${fmtInt(FUNNEL.sessions)} sesjach dnia. Każdy krok dzielimy przez krok poprzedni: Tunel ${fmtInt(FUNNEL.tunnel)} / ${fmtInt(FUNNEL.sessions)} = ${fmtPct(FUNNEL.tunnel / FUNNEL.sessions)}, Arena po Tunelu ${fmtInt(FUNNEL.arenaAfter)} / ${fmtInt(FUNNEL.tunnel)} = ${fmtPct(FUNNEL.arenaAfter / FUNNEL.tunnel)}, zadanie po Arenie ${fmtInt(FUNNEL.task)} / ${fmtInt(FUNNEL.arenaAfter)} = ${fmtPct(FUNNEL.task / FUNNEL.arenaAfter)}.

Od początku do końca: ${fmtFixed(FUNNEL.tunnel / FUNNEL.sessions, 2)} × ${fmtFixed(FUNNEL.arenaAfter / FUNNEL.tunnel, 2)} × ${fmtFixed(FUNNEL.task / FUNNEL.arenaAfter, 2)} = ${fmtPct(FUNNEL.task / FUNNEL.sessions)}. To samo daje ${fmtInt(FUNNEL.task)} / ${fmtInt(FUNNEL.sessions)} = ${fmtPct(FUNNEL.task / FUNNEL.sessions)}.`,
    why: `Lejek to łańcuch warunków w ustalonej kolejności: każdy odsetek liczymy tylko wśród tych, którzy zrobili krok poprzedni. Dlatego odsetki kroków się mnożą ([[reguła łańcuchowa]]). W kroku ${stepNo('kolejnosc')} sprawdzimy, co się dzieje, gdy kolejność zgubimy.`,
    formulas: () => funnelFormulas(),
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'kolejnosc', title: 'Kolejność ma znaczenie',
    what: `Raport podaje, że do Areny dochodzi ${fmtPct(FUNNEL.arenaAny / FUNNEL.tunnel)} graczy z Tunelu. Arenę odwiedziło ${fmtInt(FUNNEL.arenaAny)} sesji, ale ${fmtInt(FUNNEL.arenaAny)} − ${fmtInt(FUNNEL.arenaAfter)} = ${fmtInt(FUNNEL.arenaAny - FUNNEL.arenaAfter)} z nich nie przeszło przez Tunel (start w Arenie, przejście z Warsztatu).

Raport policzył ${fmtInt(FUNNEL.arenaAny)} / ${fmtInt(FUNNEL.tunnel)} = ${fmtPct(FUNNEL.arenaAny / FUNNEL.tunnel)}: sesje z Areną dowolną drogą przez sesje z Tunelem. To miesza dwie drogi. Krok lejka to ${fmtInt(FUNNEL.arenaAfter)} / ${fmtInt(FUNNEL.tunnel)} = ${fmtPct(FUNNEL.arenaAfter / FUNNEL.tunnel)}.`,
    why: `Tak powstało „${fmtPct(FUNNEL.arenaAny / FUNNEL.tunnel)}” z raportu. Zasada: krok liczy się tylko wtedy, gdy nastąpił po poprzednim. Odsetek odwiedzin strefy to inna wielkość niż krok lejka. Od kroku ${stepNo('retencja')} wracamy do pytania o build 1.6.`,
    formulas: () => [{
      result: term('sesje w Arenie spoza Tunelu', FUNNEL.arenaAny - FUNNEL.arenaAfter, fmtInt(FUNNEL.arenaAny - FUNNEL.arenaAfter)),
      expr: [term('Arena dowolną drogą', FUNNEL.arenaAny, fmtInt(FUNNEL.arenaAny)), '−', term('Arena po Tunelu', FUNNEL.arenaAfter, fmtInt(FUNNEL.arenaAfter))],
    }],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'retencja', title: 'Retencja i kohorta',
    what: `Gracze, którzy zaczęli na tym samym buildzie i są obserwowani razem, to [[kohorta]] (cohort): ${fmtInt(N_PLAYERS)} graczy buildu 1.5 i ${fmtInt(N_PLAYERS)} graczy buildu 1.6. Na osi kalendarza każda linia to gracz (rysujemy co ${N_PLAYERS / DRAWN_PER_COHORT}.): od pierwszej sesji do powrotu (kulka) albo do eksportu (kreska).

Liczba dni od pierwszej sesji do następnej to [[czas do powrotu]] (time to return). [[retencja|Retencję]] (retention) definiujemy tak: retencja ${HORIZON}-dniowa = gracze, którzy wrócili w ciągu ${HORIZON} dni od pierwszej sesji / gracze kohorty.`,
    why: `Jedna definicja dla obu buildów, ustalona przed spojrzeniem w dane. Uwaga na nazwę: „retencja dnia ${HORIZON}” bywa liczona jako „aktywny dokładnie w ${HORIZON}. dniu” — to inna liczba. Dlatego definicję zawsze piszemy obok wyniku.`,
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'okno', title: 'Okno obserwacji', predict: predictBuild,
    what: (s) => {
      const a = analysisOf(s);
      return `Panel liczy „wrócił do dziś”: wszyscy, którzy wrócili przed eksportem, przez wszystkich. W tym losowaniu: build 1.5 — ${fmtInt(sum(a.o15.events))} / ${fmtInt(N_PLAYERS)} = ${p1(a.today15)}, build 1.6 — ${fmtInt(sum(a.o16.events))} / ${fmtInt(N_PLAYERS)} = ${p1(a.today16)}.

Gracze buildu 1.5 zaczęli w dniach ${C15.firstDay}–${C15.lastDay}, więc do eksportu mieli od ${winMin(C15)} do ${winMax(C15)} dni na powrót. Gracze buildu 1.6 zaczęli w dniach ${C16.firstDay}–${C16.lastDay}: mieli od ${winMin(C16)} do ${winMax(C16)} dni, a ci z dnia ${C16.lastDay} grają od wczoraj. O graczu bez powrotu wiemy tylko, że nie wrócił przez tyle dni, ile go obserwowaliśmy (kreska na końcu linii) — to [[cenzurowanie]] (censoring).`;
    },
    why: `Liczba „wrócił do dziś” miesza zachowanie graczy z długością obserwacji. Młodsza kohorta miała mniej dni na powrót, więc wypada gorzej nawet przy takim samym zachowaniu. Potrzebne jest porównanie w tym samym horyzoncie ${HORIZON} dni; kroki ${stepNo('dojrzali')} i ${stepNo('krzywa')} dają dwa sposoby.`,
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'dojrzali', title: 'Tylko dojrzali', controls: ['dojrzali'],
    what: (s) => {
      const a = analysisOf(s), m15 = a.mature15, m16 = a.mature16;
      const k15 = Math.round(m15.value * m15.count), k16 = Math.round(m16.value * m16.count);
      return `Liczymy retencję ${HORIZON}-dniową tylko wśród graczy obserwowanych co najmniej ${HORIZON} dni. Czy gracz był obserwowany tyle dni, ile mierzy wskaźnik, to [[dojrzałość kohorty]] (cohort maturity). Build 1.5: dojrzałych jest ${fmtInt(m15.count)} z ${fmtInt(N_PLAYERS)}, w ciągu ${HORIZON} dni wróciło ${fmtInt(k15)} / ${fmtInt(m15.count)} = ${p1(m15.value)}. Build 1.6: dojrzali to tylko gracze z pierwszą sesją do dnia ${EXPORT_DAY - HORIZON}, jest ich ${fmtInt(m16.count)}; wróciło ${fmtInt(k16)} / ${fmtInt(m16.count)} = ${p1(m16.value)}, [[błąd standardowy]] ${pp(m16.se * 100)}.

Przełącznik „Tylko dojrzali” wyłączony pokazuje liczenie wszystkich, z urwanymi jak niepowracającymi: build 1.6 — ${fmtInt(within(a, '16'))} / ${fmtInt(N_PLAYERS)} = ${p1(a.within16)}.`;
    },
    why: (s) => {
      const a = analysisOf(s), lost = N_PLAYERS - a.mature16.count;
      return `To porównanie jest uczciwe: każdy liczony gracz miał pełne ${HORIZON} dni na powrót. Ale wyrzuca ${fmtInt(lost)} z ${fmtInt(N_PLAYERS)} graczy buildu 1.6 (${fmtPct(lost / N_PLAYERS)}), więc [[przedział ufności]] 95% jest szeroki: od ${p1(a.mature16.lower)} do ${p1(a.mature16.upper)}. Krok ${stepNo('krzywa')} wykorzysta wszystkich graczy.`;
    },
    formulas: (s) => {
      const m = analysisOf(s).mature16, k = Math.round(m.value * m.count);
      return [
        { result: term('retencja buildu 1.6 wśród dojrzałych', m.value, p1(m.value), 'b16'), expr: [term(`wrócili w ciągu ${HORIZON} dni`, k, fmtInt(k)), '/', term('dojrzali gracze buildu 1.6', m.count, fmtInt(m.count))] },
        { result: term('błąd standardowy (punkty procentowe)', m.se * 100, fmtFixed(m.se * 100, 1)),
          expr: ['100 × pierwiastek z (', term('odsetek', m.value, fmtFixed(m.value, 3)), '× (1 −', term('odsetek', m.value, fmtFixed(m.value, 3)), ') /', term('dojrzali', m.count, fmtInt(m.count)), ')'] },
      ];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'krzywa', title: 'Krzywa powrotów z cenzurowaniem',
    what: (s) => {
      const a = analysisOf(s), c16 = a.curve16[HORIZON], c15 = a.curve15[HORIZON], cmp = compareAt(a, HORIZON);
      const f = 1 - c16.returns / c16.atRisk;
      return `Liczymy [[krzywa Kaplana–Meiera|krzywą Kaplana–Meiera]] jak w lekcji 8.I1, tylko zdarzeniem jest powrót. [[narażeni|Narażeni]] w danym dniu to gracze, których obserwacja sięga tego dnia i którzy jeszcze nie wrócili. W każdym dniu: szansa „nie wrócił w tym dniu” = 1 − powroty / narażeni. Odsetek jeszcze niepowracających = iloczyn tych szans, a retencja = 1 − ten odsetek.

Przykład, build 1.6 w dniu ${HORIZON}: narażonych ${fmtInt(c16.atRisk)}, wróciło ${fmtInt(c16.returns)}, więc 1 − ${fmtInt(c16.returns)} / ${fmtInt(c16.atRisk)} = ${fmtFixed(f, 3)}. Retencja do dnia ${HORIZON}: build 1.5 — ${p1(c15.retention)} (przedział od ${p1(c15.lower)} do ${p1(c15.upper)}), build 1.6 — ${p1(c16.retention)} (od ${p1(c16.lower)} do ${p1(c16.upper)}). Błąd standardowy w dniu ${HORIZON} (wzór Greenwooda z lekcji 8.I1): build 1.5 — ${fmtFixed(cmp.se15, 1)}, build 1.6 — ${fmtFixed(cmp.se16, 1)} punktu procentowego. Przedziały liczymy na przekształconej skali, dlatego nie leżą po równo po obu stronach wyniku.`;
    },
    why: (s) => {
      const a = analysisOf(s), c16 = a.curve16[HORIZON], m = a.mature16;
      const narrower = c16.upper - c16.lower < m.upper - m.lower;
      return `Każdy z ${fmtInt(N_PLAYERS)} graczy buildu 1.6 wnosi informację, także ten z jednym dniem obserwacji: do dnia urwania jest wśród narażonych, potem znika z mianownika. Nie udajemy, że nie wrócił (jak „wrócił do dziś”), i go nie wyrzucamy (jak „tylko dojrzali”). ${narrower ? `Dlatego przedział buildu 1.6 jest węższy niż w kroku ${stepNo('dojrzali')}.` : `W tym losowaniu przedział buildu 1.6 nie wyszedł węższy niż w kroku ${stepNo('dojrzali')}, ale metoda nie traci żadnego gracza.`}`;
    },
    formulas: (s) => {
      const a = analysisOf(s), c = a.curve16[HORIZON], prev = a.curve16[HORIZON - 1];
      return [
        { result: term(`odsetek niepowracających buildu 1.6, dzień ${HORIZON}`, c.notBack, fmtFixed(c.notBack, 3), 'b16'),
          expr: [term(`odsetek niepowracających, dzień ${HORIZON - 1}`, prev.notBack, fmtFixed(prev.notBack, 3)), '× (1 −', term(`powroty w dniu ${HORIZON}`, c.returns, fmtInt(c.returns)), '/', term(`narażeni w dniu ${HORIZON}`, c.atRisk, fmtInt(c.atRisk)), ')'] },
        { result: term(`retencja buildu 1.6 do dnia ${HORIZON}`, c.retention, p1(c.retention), 'b16'), expr: ['1 −', term('odsetek niepowracających', c.notBack, fmtFixed(c.notBack, 3))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
    animate: {
      duration: 2.5, lead: 'Odsłaniamy krzywe powrotów dzień po dniu.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : view(next, env, ease(t))),
    },
  },
  {
    id: 'horyzont', title: 'Porównanie w tym samym horyzoncie', controls: ['dzien'],
    what: (s, env) => {
      const a = analysisOf(s), { asked, day } = compareDay(a, env), c = compareAt(a, day);
      const block = asked > day ? ` Wybrany dzień ${fmtInt(asked)} jest za daleko, więc porównujemy w dniu ${fmtInt(day)}.` : '';
      return `Krzywa buildu 1.6 kończy się w dniu ${fmtInt(a.last16)}: dalej nikt z buildu 1.6 nie był obserwowany. Build 1.6 ma co najmniej ${MIN_AT_RISK} narażonych tylko do dnia ${fmtInt(a.lastOk16)}; dalej suwak „Dzień porównania” się zatrzymuje.${block}

W dniu ${fmtInt(day)} (w punktach procentowych): ${diffSentence(c)}.`;
    },
    why: 'Nie przedłużamy krótszej krzywej w wyobraźni. Porównanie ma sens tylko tam, gdzie obie kohorty mają dość narażonych; dalej krzywa buildu 1.6 opiera się na garstce graczy albo w ogóle jej nie ma.',
    formulas: (s, env) => comparisonFormulas(compareAt(analysisOf(s), compareDay(analysisOf(s), env).day)),
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const a = analysisOf(s), c = compareAt(a, HORIZON), v = verdictOf(c);
      const head = v === 'gorszy'
        ? `Panel (build 1.6: ${p1(a.today16)}, build 1.5: ${p1(a.today15)}) zaniża build 1.6 przez krótką obserwację, ale i uczciwe porównanie wypada dla buildu 1.6 gorzej.`
        : a.today16 < a.today15
          ? `Niski wynik buildu 1.6 w panelu (${p1(a.today16)} wobec ${p1(a.today15)}) to skutek krótkiej obserwacji, nie dowód gorszej retencji.`
          : `Panel (build 1.6: ${p1(a.today16)}, build 1.5: ${p1(a.today15)}) zaniża build 1.6 przez krótką obserwację; liczby z panelu i tak nie nadają się do porównania.`;
      const tail = v === 'lepszy' ? 'Przedział leży powyżej zera: build 1.6 ma lepszą retencję.'
        : v === 'gorszy' ? 'Przedział leży poniżej zera: build 1.6 ma gorszą retencję.'
          : c.diff > 0 ? 'Build 1.6 wypada prawdopodobnie lepiej, ale przedział obejmuje zero, więc jeszcze nie wiadomo. Za tydzień gracze buildu 1.6 będą obserwowani dłużej i przedział się zwęzi.'
            : 'Różnica mieści się w granicach przypadku; za tydzień przedział się zwęzi.';
      return `${head} Retencja ${HORIZON}-dniowa z krzywych powrotów: build 1.5 — ${fmtFixed(c.r15, 1)}%, build 1.6 — ${fmtFixed(c.r16, 1)}%, różnica ${pp(c.diff)}, przedział od ${fmtFixed(c.lower, 1)} do ${fmtFixed(c.upper, 1)}. ${tail}

A lejek: z Tunelu do Areny dochodzi ${fmtPct(FUNNEL.arenaAfter / FUNNEL.tunnel)} sesji, nie ${fmtPct(FUNNEL.arenaAny / FUNNEL.tunnel)}.`;
    },
    why: `Panel porównywał kalendarz, nie buildy. Uczciwe porównanie: jedna definicja (powrót w ciągu ${HORIZON} dni), ten sam horyzont dla obu kohort, krzywa z cenzurowaniem albo tylko dojrzali gracze, zawsze z przedziałem.`,
    formulas: (s) => comparisonFormulas(compareAt(analysisOf(s), HORIZON)).slice(0, 1),
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '12.10', title: 'Build 1.6 ma gorszą retencję — czy po prostu krócej go oglądamy?', part: 12, level: 'rdzeń', requires: ['8.I1'],
  defaultSeed: DEFAULT_SEED_12_10,
  question: (s) => {
    const a = analysisOf(s);
    const ask = a.today16 < a.today15 ? 'Producent pyta, dlaczego build 1.6 zniechęca graczy.' : 'Producent pyta, czy build 1.6 coś zmienił.';
    return `Dzisiejszy eksport (dzień ${EXPORT_DAY}): ${fmtInt(N_PLAYERS)} nowych graczy z buildu 1.5 (pierwsza sesja w dniach ${C15.firstDay}–${C15.lastDay}) i ${fmtInt(N_PLAYERS)} z buildu 1.6 (pierwsza sesja w dniach ${C16.firstDay}–${C16.lastDay}, build wszedł w dniu ${C16.firstDay}). Panel [[retencja|retencji]] (retention) „wrócił po pierwszej sesji”: **build 1.5: ${p1(a.today15)}, build 1.6: ${p1(a.today16)}**. ${ask}

W tym samym raporcie [[lejek]] (funnel) sesji „Tunel → Arena → zadanie” pokazuje, że do Areny dochodzi ${fmtPct(FUNNEL.arenaAny / FUNNEL.tunnel)} graczy z Tunelu. Czy build 1.6 naprawdę ma gorszą retencję i jak uczciwie porównać dwie [[kohorta|kohorty]] (cohorts) obserwowane przez różnie długi czas?`;
  },
  params: [
    { id: 'dojrzali', label: 'Tylko dojrzali', help: `Liczy tylko graczy obserwowanych co najmniej ${HORIZON} dni.`, kind: 'toggle', default: true },
    { id: 'dzien', label: 'Dzień porównania', help: `Zatrzymuje się na ostatnim dniu, w którym build 1.6 ma co najmniej ${MIN_AT_RISK} narażonych.`, kind: 'slider', default: HORIZON, min: 1, max: 14, step: 1, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
  ],
  setup, steps, view: (s, env) => view(s, env), sandbox, traps, tasks, sheet,
};
export default lesson;
