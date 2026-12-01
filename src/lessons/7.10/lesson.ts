import { ease } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALL_DAYS, ALPHA, BONF, DAYS, LOOK_PLANS, NAIVE_INDEP, NAIVE_ONE, N_BEFORE, OFFLINE, PER_DAY, SD_MS, SEQ_BOUND, WORLDS,
  type World, countAlarms, firstAlarm, firstAlarmHistogram, lookDays, rateVerdict, stepWorlds,
} from './model';
import { ALPHA_TXT, type Bar, barsScene, pathsScene, pctText, type Rule, warmPaths } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; worlds: readonly World[] }

export const STEP_ORDER = ['jedno', 'codziennie', 'dlaczego', 'swiaty', 'kiedy', 'czesciej', 'lekarstwa', 'odpowiedz'] as const;
const k = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;

export const SEQ_TXT = fmtNum(SEQ_BOUND, 4);
export const BONF_TXT = fmtNum(BONF, 4);
const RULE_05: Rule = { value: ALPHA, label: `próg ${ALPHA_TXT}`, decides: true };
const RULE_05_QUIET: Rule = { value: ALPHA, label: `próg ${ALPHA_TXT}` };
const RULE_SEQ: Rule = { value: SEQ_BOUND, label: `granica ${SEQ_TXT}`, dashed: true };
const nAfter = (d: number): number => d * PER_DAY;
const sessionsTxt = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const dayTxt = (d: number): string => `dniu ${fmtInt(d)}`;

const world0 = (s: State): World => s.worlds[0];
/** Dzień pierwszego alarmu (codziennie, 0,05) albo — gdy go nie ma — dzień najmniejszego p. */
export function markDay(w: World): number {
  const fa = firstAlarm(w, ALL_DAYS, ALPHA);
  if (fa > 0) return fa;
  let best = 1;
  for (let d = 2; d <= DAYS; d++) if (w.p[d - 1] < w.p[best - 1]) best = d;
  return best;
}
const alarms = (s: State, threshold = ALPHA, days = ALL_DAYS): number => countAlarms(s.worlds, days, threshold);
const looksOf = (env: Env): number => {
  const v = Number(env.params.looks ?? DAYS);
  return (LOOK_PLANS as readonly number[]).includes(v) ? v : DAYS;
};
const planCounts = (s: State): number[] => LOOK_PLANS.map((n) => alarms(s, ALPHA, lookDays(n)));

function shareFormula(count: number, label: string, tag = 'alarm', note?: string): LiveFormula {
  return {
    result: { label, value: count / WORLDS, text: pctText(count / WORLDS), tag },
    expr: [{ label: 'światy z alarmem', value: count, text: fmtInt(count), tag }, '/', { label: 'wszystkie światy', value: WORLDS, text: fmtInt(WORLDS) }],
    note,
  };
}

/** Rachunek testu w dniu d: liczby pokazane w tekście i we wzorze z tych samych zaokrągleń. */
export function dayTest(w: World, d: number): { a: number; b: number; diff: number; se: number; z: number } {
  const a = Math.round(w.afterMeans[d - 1] * 100) / 100, b = Math.round(w.before * 100) / 100;
  const diff = Math.round((a - b) * 100) / 100, se = Math.round(w.se[d - 1] * 1000) / 1000;
  return { a, b, diff, se, z: diff / se };
}

// ───────────────────────────── widoki ─────────────────────────────

const singleScene = (s: State, shown: number, withRule: boolean): SceneSpec => {
  const w = world0(s), md = markDay(w);
  return pathsScene({
    worlds: [w], days: DAYS, looks: ALL_DAYS, rules: [withRule ? RULE_05 : RULE_05_QUIET], shown, single: true, extraDots: [DAYS],
    markDay: withRule ? md : DAYS,
    counters: s.phase >= 3 ? [`dzień ${fmtInt(md)}: ${fmtInt(N_BEFORE)} + ${fmtInt(nAfter(md))} sesji`] : [],
    caption: withRule ? 'Jeden świat bez efektu: wartość p liczona co wieczór. Kropka pod progiem świeci (alarm), dalsza część ścieżki blednie: tu analityk już ogłosił wynik.' : `Jeden świat bez efektu. Analityk patrzy raz, po ${fmtInt(DAYS)} dniach.`,
  });
};

const manyScene = (s: State, shown: number, rules: readonly Rule[], counters: readonly string[], caption: string): SceneSpec =>
  pathsScene({ worlds: s.worlds, days: DAYS, looks: ALL_DAYS, rules, shown, counters, caption });

const histScene = (s: State): SceneSpec => {
  const h = firstAlarmHistogram(s.worlds), max = Math.max(4, ...h);
  const yMax = Math.ceil(max / 4) * 4;
  const bars: Bar[] = h.map((c, i) => ({ key: `d${i + 1}`, label: (i + 1) % 5 === 0 || i === 0 ? fmtInt(i + 1) : '', value: c, color: i < 3 ? 'orange' : 'blue', info: `dzień ${fmtInt(i + 1)}: ${fmtCount(c, 'świat', 'światy', 'światów')}` }));
  return barsScene({ bars, yMax, yTitle: 'pierwsze alarmy', xTitle: 'dzień pierwszego alarmu', yFmt: fmtInt, ticks: 4, counters: [`alarmy: ${fmtInt(alarms(s))} z ${fmtInt(WORLDS)}`], caption: `Ile z ${fmtInt(WORLDS)} światów ogłosiło fałszywy sukces po raz pierwszy w danym dniu. Pomarańczowe: dni 1–3.` });
};

const plansScene = (s: State, env: Env): SceneSpec => {
  const counts = planCounts(s), chosen = looksOf(env);
  const max = Math.max(...counts) / WORLDS;
  const yMax = Math.max(0.3, Math.ceil(max * 10) / 10);
  const bars: Bar[] = LOOK_PLANS.map((n, i) => ({ key: `k${n}`, label: fmtInt(n), value: counts[i] / WORLDS, color: n === chosen ? 'orange' : 'blue', top: pctText(counts[i] / WORLDS), info: `${fmtCount(n, 'spojrzenie', 'spojrzenia', 'spojrzeń')}: ${fmtInt(counts[i])} z ${fmtInt(WORLDS)} światów` }));
  return barsScene({ bars, yMax, yTitle: 'fałszywe alarmy', xTitle: 'liczba spojrzeń', yFmt: (v) => fmtPct(v), ticks: 3, ref: { value: ALPHA, label: `obietnica ${fmtPct(ALPHA)}` }, caption: `Te same ${fmtInt(WORLDS)} światów, różne plany spojrzeń (rozłożone równo na ${fmtInt(DAYS)} dni). Pomarańczowy słupek: plan wybrany suwakiem.` });
};

const seqCounters = (s: State): string[] => [`granica ${SEQ_TXT}: ${fmtInt(alarms(s, SEQ_BOUND))} z ${fmtInt(WORLDS)}`, `Bonferroni ${BONF_TXT}: ${fmtInt(alarms(s, BONF))} z ${fmtInt(WORLDS)}`];

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 0: return pathsScene({ worlds: [], days: DAYS, looks: ALL_DAYS, rules: [RULE_05_QUIET], caption: `Oś pozioma: dni po wdrożeniu. Oś pionowa: wartość p w skali logarytmicznej (każda podpisana potęga dziesiątki to dziesięć razy mniej).` });
    case 1: return singleScene(s, 0, false);
    case 2: case 3: return singleScene(s, DAYS, true);
    case 4: return manyScene(s, DAYS, [RULE_05], [`alarmy: ${fmtInt(alarms(s))} z ${fmtInt(WORLDS)}`], `${fmtInt(WORLDS)} światów bez efektu. Pomarańczowe ścieżki choć raz zeszły pod próg ${ALPHA_TXT}: tam analityk ogłosiłby sukces.`);
    case 5: return histScene(s);
    case 6: return plansScene(s, env);
    case 7: return manyScene(s, DAYS, [RULE_05_QUIET, { ...RULE_SEQ, decides: true }], seqCounters(s), `Ta sama codzienna kontrola, ale alarm dopiero pod przerywaną granicą ${SEQ_TXT}. Pomarańczowe: ścieżki, które ją przekroczyły.`);
    default: return manyScene(s, DAYS, [RULE_05, RULE_SEQ], [`alarmy: ${fmtInt(alarms(s))} z ${fmtInt(WORLDS)}`], `Codzienne podglądanie z progiem ${ALPHA_TXT}: pomarańczowe ścieżki to fałszywe sukcesy. Przerywana linia: granica sekwencyjna.`);
  }
}

// ───────────────────────────── predykcja ─────────────────────────────

export const PREDICT_RATE = '7.10-p-odsetek';
const RATE_HINTS: [string, string, string] = [
  'Każde spojrzenie to osobna szansa na fałszywy alarm, ale spojrzenia nie są od siebie niezależne.',
  `Przy jednym spojrzeniu wychodzi ${fmtPct(ALPHA)}. Gdyby ${fmtInt(DAYS)} spojrzeń było niezależnych, szansa choć jednego alarmu wyniosłaby 1 − ${fmtNum(1 - ALPHA)}^${fmtInt(DAYS)} = ${fmtPct(NAIVE_INDEP / 100)}. Prawda leży między tymi liczbami.`,
  `Spojrzenia dzielą większość sesji, więc ścieżka zmienia się z dnia na dzień powoli. Symulacja wielu światów daje ok. ${fmtPct(OFFLINE.rates[4])}: ${krotnie(OFFLINE.rates[4] / ALPHA)} więcej niż ${fmtPct(ALPHA)}, ale daleko od ${fmtPct(NAIVE_INDEP / 100)}.`,
];
export function rateComment(guess: number, verdict: string, truthPct?: number): string {
  const luck = verdict === 'trafione' && truthPct !== undefined && Math.abs(guess - truthPct) > 5 ? ' Twoja liczba zgadza się z rachunkiem; w tym losowaniu wyszło trochę inaczej.' : '';
  return rateCommentBase(guess, verdict) + luck;
}
function rateCommentBase(guess: number, verdict: string): string {
  if (Math.abs(guess - NAIVE_ONE) < 2) return `${fmtPct(ALPHA)} to obietnica testu przy jednym, z góry zaplanowanym spojrzeniu. Tu analityk patrzy ${fmtInt(DAYS)} razy i każde spojrzenie to nowa szansa na alarm.`;
  if (Math.abs(guess - NAIVE_INDEP) < 6) return `Tyle wyszłoby z „co najmniej raz” przy ${fmtInt(DAYS)} niezależnych testach. Spojrzenia dzielą jednak dane (dzień 7 zawiera sesje z dni 1–6), więc są powiązane i wynik jest dużo niższy.`;
  return verdict === 'trafione' ? `Dobrze: więcej niż obiecane ${fmtPct(ALPHA)}, mniej niż przy niezależnych testach (${fmtPct(NAIVE_INDEP / 100)}). Wielokrotne spojrzenie dokłada szans, ale każde kolejne dokłada coraz mniej.` : `Prawda leży między ${fmtPct(ALPHA)} (jedno spojrzenie) a ${fmtPct(NAIVE_INDEP / 100)} (niezależne testy): spojrzenia dokładają szans, ale są powiązane.`;
}
export const rateInput = { type: 'slider' as const, min: 0, max: 100, step: 1, unit: '%', format: (v: number) => `${fmtInt(v)}%` };
const predictRate: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATE, title: 'Ile fałszywych sukcesów',
  prompt: `Build nic nie zmienia. Analityk patrzy codziennie przez ${fmtInt(DAYS)} dni i zatrzymuje się przy pierwszym p < ${ALPHA_TXT}. **W jakim odsetku światów ogłosi fałszywy sukces?** Ustaw suwak.`,
  input: rateInput,
  hints: RATE_HINTS,
  explanation: `Odsetek fałszywych alarmów przy codziennym podglądaniu to ok. ${fmtPct(OFFLINE.rates[4])}, nie ${fmtPct(ALPHA)}.`,
  reveal: (answer, state) => {
    const s = state as State, c = alarms(s), truth = (c / WORLDS) * 100, g = Number(answer);
    const verdict = rateVerdict(g, truth);
    return { truthText: `${pctText(c / WORLDS)} (${fmtInt(c)} z ${fmtInt(WORLDS)} światów, w tym losowaniu)`, verdict, comment: rateComment(g, verdict, truth) };
  },
  samples: { correct: 22, wrong: NAIVE_ONE },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'jedno', title: `Jedno spojrzenie po ${fmtInt(DAYS)} dniach`,
    what: (s) => {
      const p = world0(s).p[DAYS - 1];
      const tail = p < ALPHA
        ? ` To akurat świat, w którym jedyne spojrzenie daje [[fałszywy alarm]] (false positive): zdarza się to w ${fmtPct(ALPHA)} światów bez efektu.`
        : ` Wynik nieistotny: build nic nie zmienia i test tego nie przeczy.`;
      return `Losujemy świat, w którym build 1.6 nic nie zmienia. „Przed”: ${sessionsTxt(N_BEFORE)} Areny. „Po”: ${sessionsTxt(PER_DAY)} dziennie przez ${fmtInt(DAYS)} dni, razem ${sessionsTxt(nAfter(DAYS))}. Analityk liczy test raz, na pełnych danych: [[wartość p]] (p-value) w tym losowaniu wynosi ${fmtP(p)}.${tail}`;
    },
    why: `Tak działa obietnica testu: przy jednym, z góry zaplanowanym spojrzeniu szansa fałszywego alarmu równa się [[poziom istotności|poziomowi istotności]] (significance level), czyli ${fmtPct(ALPHA)}. Za chwilę analityk zacznie patrzeć częściej.`,
    formulas: () => [{
      result: { label: 'szansa fałszywego alarmu', value: ALPHA, text: fmtPct(ALPHA), tag: 'prog' },
      expr: [{ label: 'poziom istotności', value: ALPHA, text: ALPHA_TXT, tag: 'prog' }],
    }],
    apply: (s, env) => ({ ...s, phase: 1, worlds: stepWorlds(env) }),
  },
  {
    id: 'codziennie', title: 'Codziennie',
    what: (s) => {
      const w = world0(s), fa = firstAlarm(w, ALL_DAYS, ALPHA), p1 = w.p[0], p20 = w.p[DAYS - 1];
      const start = `Ten sam świat, ale analityk liczy test co wieczór na wszystkich sesjach „po” zebranych do tego dnia. W dniu 1 p = ${fmtP(p1)}${p1 < ALPHA ? ' — alarm już pierwszego wieczoru' : ''}.`;
      if (fa === 0) {
        const md = markDay(w);
        return `${start} W tym losowaniu ścieżka ani razu nie zeszła pod ${ALPHA_TXT}: najniżej p = ${fmtP(w.p[md - 1])} w ${dayTxt(md)}. W innych światach schodzi — krok ${k('swiaty')} policzy, jak często. To sprawdzanie testu w trakcie zbierania danych z gotowością do zatrzymania to [[podglądanie wyników]] (peeking, optional stopping).`;
      }
      const later = fa < DAYS ? (p20 >= ALPHA ? ` Potem ścieżka wraca w górę: w dniu ${fmtInt(DAYS)} p = ${fmtP(p20)}.` : ` W dniu ${fmtInt(DAYS)} p = ${fmtP(p20)}.`) : '';
      return `${start} W ${dayTxt(fa)} kropka schodzi pod ${ALPHA_TXT} (p = ${fmtP(w.p[fa - 1])}) i świeci.${later} Takie sprawdzanie testu w trakcie zbierania danych z gotowością do zatrzymania to [[podglądanie wyników]] (peeking, optional stopping).`;
    },
    why: (s) => {
      const w = world0(s), fa = firstAlarm(w, ALL_DAYS, ALPHA), p20 = w.p[DAYS - 1];
      if (fa === 0) return `Ten świat nie skusił analityka. Pytanie brzmi, jak często skusi: zasada „stop przy p < ${ALPHA_TXT}” daje alarmowi szansę co wieczór, a nie raz.`;
      const end = p20 >= ALPHA ? `, a w dniu ${fmtInt(DAYS)} wynik byłby nieistotny` : '';
      return `Analityk z zasadą „stop przy p < ${ALPHA_TXT}” ogłosiłby sukces w ${dayTxt(fa)} — choć build nic nie robi${end}. Zasada daje alarmowi szansę co wieczór, a nie raz.`;
    },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 4, lead: 'Analityk liczy test co wieczór; ścieżka rośnie dzień po dniu.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : singleScene(next, Math.max(1, ease(t) * DAYS), true)),
    },
  },
  {
    id: 'dlaczego', title: 'Dlaczego ścieżka błądzi',
    what: (s) => {
      const w = world0(s), d = markDay(w), r = dayTest(w, d);
      return `Weźmy dzień ${fmtInt(d)}. „Po” ma już ${sessionsTxt(nAfter(d))} (${fmtInt(PER_DAY)} × ${fmtInt(d)} = ${fmtInt(nAfter(d))}). Średnia „po” do tego dnia: ${fmtFixed(r.a, 2)} ms, średnia „przed”: ${fmtFixed(r.b, 2)} ms, różnica ${fmtFixed(r.a, 2)} − ${fmtFixed(r.b, 2)} = ${fmtFixed(r.diff, 2)} ms. Dzielimy ją przez [[błąd standardowy różnicy]] i dostajemy [[miara testowa|miarę testową]] (test statistic): ${fmtFixed(r.diff, 2)} / ${fmtFixed(r.se, 3)} = ${fmtFixed(r.z, 2)}. Każdego wieczoru dochodzi ${sessionsTxt(PER_DAY)}: średnia „po” trochę się przesuwa, a test przelicza wszystko od nowa.`;
    },
    why: `Przy zerowym efekcie każdego dnia szansa, że miara testowa wyjdzie poza granicę (p < ${ALPHA_TXT}), wynosi ${fmtPct(ALPHA)}. Każde spojrzenie to więc nowa szansa na fałszywy alarm, jak kolejny sektor w lekcji 7.8. Tyle że dni są powiązane: wieczorem w dniu 7 test liczy też wszystkie sesje z dni 1–6, więc ścieżka nie skacze dowolnie, tylko błądzi. Odchylenie sesji ${fmtFixed(SD_MS, 2)} ms znamy z ${sessionsTxt(N_BEFORE)} „przed”, więc wartość p bierzemy z dzwonu.`,
    formulas: (s) => {
      const w = world0(s), d = markDay(w), r = dayTest(w, d);
      return [
        {
          result: { label: `miara testowa (dzień ${fmtInt(d)})`, value: r.z, text: fmtFixed(r.z, 2), tag: 'alarm' },
          expr: [{ label: 'różnica średnich (po − przed)', value: r.diff, text: fmtFixed(r.diff, 2) }, '/', { label: 'błąd standardowy różnicy', value: r.se, text: fmtFixed(r.se, 3) }],
          note: `Wartość p tego dnia: ${fmtP(w.p[d - 1])}.`,
        },
        {
          result: { label: `błąd standardowy różnicy (dzień ${fmtInt(d)})`, value: r.se, text: fmtFixed(r.se, 3) },
          expr: [{ label: 'odchylenie sesji', value: SD_MS, text: fmtFixed(SD_MS, 2) }, '× pierwiastek z (1 /', { label: 'sesje „przed”', value: N_BEFORE, text: fmtInt(N_BEFORE) }, '+ 1 /', { label: 'sesje „po” do tego dnia', value: nAfter(d), text: fmtInt(nAfter(d)) }, ')'],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'swiaty', title: `${fmtInt(WORLDS)} światów`, predict: predictRate,
    what: (s) => {
      const c = alarms(s);
      return `Powtarzamy całą historię w ${fmtInt(WORLDS)} światach bez efektu (pierwszy to świat z poprzednich kroków). W każdym analityk patrzy codziennie i staje przy pierwszym p < ${ALPHA_TXT}. W tym losowaniu fałszywy sukces ogłosił w ${fmtInt(c)} z ${fmtInt(WORLDS)} światów: ${fmtInt(c)} / ${fmtInt(WORLDS)} = ${pctText(c / WORLDS)}. Symulacja ${fmtInt(OFFLINE.worlds)} światów daje ok. ${pctText(OFFLINE.rates[4])}.`;
    },
    why: (s) => `To odpowiedź na pytanie lekcji: zamiast obiecanych ${fmtPct(ALPHA)} — ok. ${fmtPct(OFFLINE.rates[4])}, ${krotnie(OFFLINE.rates[4] / ALPHA)} więcej (w tym losowaniu ${pctText(alarms(s) / WORLDS)}). Zarazem dużo mniej niż ${fmtPct(NAIVE_INDEP / 100)} z rachunku [[co najmniej raz]] dla ${fmtInt(DAYS)} niezależnych testów, bo spojrzenia dzielą dane.`,
    formulas: (s) => [shareFormula(alarms(s), 'odsetek fałszywych alarmów', 'alarm', `W tym losowaniu. Symulacja ${fmtInt(OFFLINE.worlds)} światów: ok. ${pctText(OFFLINE.rates[4])}.`)],
    // geometria 200 ścieżek liczona raz tu, nie w pierwszej klatce animacji (pamięć podręczna po świecie)
    apply: (s) => (warmPaths(s.worlds, DAYS), { ...s, phase: 4 }),
    animate: {
      duration: 4, lead: `Puszczamy ${fmtInt(WORLDS)} światów naraz, dzień po dniu.`,
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env)
        : manyScene(next, Math.max(1, ease(t) * DAYS), [RULE_05], [`alarmy: ${fmtInt(countAlarms(next.worlds, ALL_DAYS.filter((d) => d <= ease(t) * DAYS), ALPHA))} z ${fmtInt(WORLDS)}`], `${fmtInt(WORLDS)} światów bez efektu, dzień po dniu.`)),
    },
  },
  {
    id: 'kiedy', title: 'Kiedy padają alarmy',
    what: (s) => {
      const h = firstAlarmHistogram(s.worlds), c = alarms(s), early = h[0] + h[1] + h[2], late = h[DAYS - 3] + h[DAYS - 2] + h[DAYS - 1];
      return `Słupki pokazują, w którym dniu padł pierwszy alarm. W tym losowaniu w dniach 1–3: ${fmtInt(early)} z ${fmtInt(c)} alarmów, w dniach ${fmtInt(DAYS - 2)}–${fmtInt(DAYS)}: ${fmtInt(late)}. Symulacja ${fmtInt(OFFLINE.worlds)} światów: pierwszy alarm w dniu 1 ma ok. ${pctText(OFFLINE.firstDays[0])} światów, w dniu 2 — ${pctText(OFFLINE.firstDays[1])}, w dniu 3 — ${pctText(OFFLINE.firstDays[2])}, razem prawie połowa wszystkich alarmów.`;
    },
    why: `W pierwszych dniach „po” ma tylko ${fmtInt(nAfter(1))}–${fmtInt(nAfter(3))} sesji, więc jego średnia skacze najmocniej i ścieżka p też. Kolejne dni dokładają do dużej puli, więc zmieniają ją coraz mniej. „Wczesny sukces” to najczęstszy fałszywy alarm.`,
    formulas: (s) => {
      const h = firstAlarmHistogram(s.worlds), c = alarms(s), early = h[0] + h[1] + h[2];
      if (c === 0) return [];
      return [{
        result: { label: 'część alarmów w dniach 1–3', value: early / c, text: fmtPct(early / c), tag: 'alarm' },
        expr: [{ label: 'pierwsze alarmy w dniach 1–3', value: early, text: fmtInt(early), tag: 'alarm' }, '/', { label: 'wszystkie alarmy', value: c, text: fmtInt(c) }],
        note: 'W tym losowaniu.',
      }];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'czesciej', title: 'Im częściej, tym gorzej', controls: ['looks'],
    what: (s, env) => {
      const counts = planCounts(s), n = looksOf(env), i = (LOOK_PLANS as readonly number[]).indexOf(n);
      const list = LOOK_PLANS.map((m, j) => `${fmtInt(m)} → ${pctText(counts[j] / WORLDS)}`).join(', ');
      const anchors = LOOK_PLANS.map((_m, j) => pctText(OFFLINE.rates[j])).join(' / ');
      return `Te same ${fmtInt(WORLDS)} światów, ale analityk patrzy rzadziej: spojrzenia rozłożone równo na ${fmtInt(DAYS)} dni (dwa spojrzenia = dni ${fmtInt(DAYS / 2)} i ${fmtInt(DAYS)}). Wybrano ${fmtCount(n, 'spojrzenie', 'spojrzenia', 'spojrzeń')}: ${fmtInt(counts[i])} z ${fmtInt(WORLDS)} światów kończy się fałszywym sukcesem. Wszystkie plany w tym losowaniu: ${list}. Symulacja ${fmtInt(OFFLINE.worlds)} światów: ${anchors}.`;
    },
    why: `Problem nie znika przy „tylko kilku” spojrzeniach: już dwa podnoszą fałszywe alarmy do ok. ${pctText(OFFLINE.rates[1])}. Każde dodatkowe spojrzenie dokłada szans, choć coraz mniej.`,
    formulas: (s, env) => {
      const n = looksOf(env), c = alarms(s, ALPHA, lookDays(n));
      return [shareFormula(c, `fałszywe alarmy (${fmtCount(n, 'spojrzenie', 'spojrzenia', 'spojrzeń')})`, 'alarm', `W tym losowaniu. Symulacja: ok. ${pctText(OFFLINE.rates[(LOOK_PLANS as readonly number[]).indexOf(n)])}.`)];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'lekarstwa', title: 'Lekarstwa',
    what: (s) => {
      const sq = alarms(s, SEQ_BOUND), bf = alarms(s, BONF);
      return `Pierwsze lekarstwo: liczbę sesji ustalić z góry ([[analiza mocy]], lekcja 7.7) i spojrzeć raz, na końcu. Drugie: [[test sekwencyjny]] (sequential test). Wolno patrzeć codziennie, ale próg jest surowszy i ustalony przed startem tak, żeby łącznie dać ${fmtPct(ALPHA)}. Przy ${fmtInt(DAYS)} spojrzeniach wychodzi stała granica ok. ${SEQ_TXT} przy każdym spojrzeniu (linia przerywana). W tym losowaniu przekroczyło ją ${fmtInt(sq)} z ${fmtInt(WORLDS)} światów. [[poprawka bonferroniego|Poprawka Bonferroniego]] na ${fmtInt(DAYS)} spojrzeń (${ALPHA_TXT} / ${fmtInt(DAYS)} = ${BONF_TXT}) dała ${fmtCount(bf, 'alarm', 'alarmy', 'alarmów')}.`;
    },
    why: `Bonferroni też trzyma alarmy poniżej ${fmtPct(ALPHA)}, ale jest za surowy: symulacja daje ok. ${pctText(OFFLINE.bonf)} zamiast ${fmtPct(ALPHA)}, bo Bonferroni niczego nie zakłada o powiązaniu spojrzeń i zabezpiecza się na najgorszy przypadek (szansa choć jednego alarmu nie przekracza sumy szans pojedynczych spojrzeń). Przy niezależnych spojrzeniach byłby prawie dokładny — łączna szansa wyszłaby ok. ${pctText(1 - (1 - BONF) ** DAYS)}. Tu spojrzenia dzielą dane, więc są mocno powiązane, i zapas wychodzi duży. Za surowy próg to mniejsza [[moc testu]]. Chcesz patrzeć często — zapłać surowszym progiem, ustalonym przed startem.`,
    formulas: (s) => [
      shareFormula(alarms(s, SEQ_BOUND), `alarmy z granicą ${SEQ_TXT}`, 'alarm', `W tym losowaniu. Symulacja: ok. ${pctText(OFFLINE.seq)}.`),
      shareFormula(alarms(s, BONF), `alarmy z progiem Bonferroniego ${BONF_TXT}`, 'prog', `W tym losowaniu. Symulacja: ok. ${pctText(OFFLINE.bonf)}.`),
    ],
    apply: (s) => ({ ...s, phase: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => `Przy codziennym podglądaniu przez ${fmtInt(DAYS)} dni i zatrzymaniu przy pierwszym p < ${ALPHA_TXT} fałszywy sukces pada w ok. ${fmtPct(OFFLINE.rates[4])} światów bez efektu (w tym losowaniu ${fmtInt(alarms(s))} z ${fmtInt(WORLDS)}). Wyjścia są dwa: jedno spojrzenie po zaplanowanych ${fmtInt(DAYS)} dniach albo test sekwencyjny z progiem ustalonym przed wdrożeniem.`,
    why: `Patrzenie na wynik nie zmienia danych, ale zmienia regułę decyzji: „stop, gdy wyjdzie” to wiele testów, nie jeden. Obietnica ${fmtPct(ALPHA)} dotyczy reguły, którą ustalono, zanim zobaczono dane.`,
    formulas: (s) => [shareFormula(alarms(s), 'odsetek fałszywych alarmów', 'alarm', `W tym losowaniu. Symulacja ${fmtInt(OFFLINE.worlds)} światów: ok. ${pctText(OFFLINE.rates[4])}.`)],
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const setup = (_env: Env): State => ({ phase: 0, worlds: [] });

export const PARAMS: ParamDef[] = [
  { id: 'looks', label: 'Liczba spojrzeń', kind: 'choice', default: String(DAYS), options: LOOK_PLANS.map((n) => ({ value: String(n), label: fmtInt(n) })) },
];

const lesson: Lesson<State> = {
  id: '7.10', title: 'Codziennie sprawdzam test — co w tym złego?', part: 7, level: 'rdzeń', requires: ['7.2'], defaultSeed: 2431,
  question: `Build 1.6 wdrożono w poniedziałek. Okres „przed” jest już zebrany: ${sessionsTxt(N_BEFORE)} Areny. Analityk co wieczór dopisuje ${sessionsTxt(PER_DAY)} z kolejnego dnia „po”, liczy test „przed kontra po do dziś” i ma zasadę: gdy tylko p spadnie poniżej ${ALPHA_TXT}, ogłasza wynik. Plan: najwyżej ${fmtInt(DAYS)} dni. Jaki jest naprawdę odsetek fałszywych alarmów, gdy build nic nie zmienia?`,
  params: PARAMS, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
