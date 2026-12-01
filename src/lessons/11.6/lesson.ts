import { ease, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtSigned, krotnie } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, ParamDef, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ALPHA, AMP, BASE, BINS, type Config, LEVEL, PHI_STRONG, DAYS, DEFAULT_SEED_116, FAKE_DATE, HISTORIES, type History, OFFLINE, PER_DAY, PHI, PHI_MAX_STEP, STREAM_HIST, STREAM_OTHER, STREAM_SIM,
  type Sim, type Split, TREND, WEEKS, WORLDS, allDates, dateRange, drawHistory, effectiveDays, historyRates, per100Verdict, rateOf, simulate, stepNo, testSplit,
} from './model';
import { diffText, pEq, histActors, histMax, marginText, pctOf, r2, rnd, scene, shownDiff, topActors } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface Rates { sesje: number; dni: number }
export interface State {
  phase: number;
  hist: History;
  date: number | null;
  unit: 'sesje' | 'dni';
  collapsed: boolean;
  /** Wartości p pokazane na histogramie (ostatnia seria fałszywych dat). */
  sim: Sim | null;
  base: Rates | null;
  mem: (Rates & { phi: number; rytm: boolean }) | null;
  trend: Rates | null;
  own: Rates | null;
  others: { mean: number; p10: number; p90: number } | null;
}

// ── pamięć podręczna: historia i serie zależą tylko od ziarna i ustawień ──
const histCache = new Map<number, History>();
export function historyOf(env: Env): History {
  let h = histCache.get(env.seed);
  if (!h) { h = drawHistory(BASE, env.rng(STREAM_HIST)); histCache.set(env.seed, h); }
  return h;
}
const simCache = new Map<string, Sim>();
export function simOf(env: Env, cfg: Config): Sim {
  const key = `${env.seed}|${cfg.phi}|${cfg.amp}|${cfg.trend}`;
  let s = simCache.get(key);
  if (!s) { s = simulate(cfg, env.rng(STREAM_SIM)); simCache.set(key, s); }
  return s;
}
const ratesOf = (s: Sim): Rates => ({ sesje: rateOf(s.sesje), dni: rateOf(s.dni) });
const memCfg = (env: Env): { phi: number; rytm: boolean; cfg: Config } => {
  const phi = Number(env.params.phi ?? PHI), rytm = env.params.rytm !== false;
  return { phi, rytm, cfg: { ...BASE, phi, amp: rytm ? AMP : 0 } };
};

const TOTAL = DAYS * PER_DAY, N_HALF = FAKE_DATE * PER_DAY, N_DATES = dateRange(DAYS).length;
const pct = pctOf;
const datesOf = (n: number): string => fmtCount(n, 'fałszywa data', 'fałszywe daty', 'fałszywych dat');

const params: ParamDef[] = [
  { id: 'phi', label: 'Pamięć szumu dnia', help: 'Jaka część wczorajszego szumu dnia przechodzi na dziś.', kind: 'slider', default: PHI, min: 0, max: PHI_MAX_STEP, step: 0.1, format: (v) => fmtFixed(v, 1) },
  { id: 'rytm', label: 'Rytm tygodniowy', kind: 'toggle', default: true },
];

const setup = (env: Env): State => ({ phase: 0, hist: historyOf(env), date: null, unit: 'sesje', collapsed: false, sim: null, base: null, mem: null, trend: null, own: null, others: null });

function summaryTable(s: State): OverlaySpec {
  const row = (header: string, r: Rates | null) => ({ header, cells: [{ text: r ? pct(r.sesje) : '—' }, { text: r ? pct(r.dni) : '—', strong: true }] });
  return { kind: 'table', id: 'podsumowanie', placement: 'bottom', title: 'Fałszywe alarmy (p < 0,05) bez żadnej zmiany', columns: ['test na sesjach', 'test na dniach'], rows: [
    { header: 'obietnica progu', cells: [{ text: pct(ALPHA) }, { text: pct(ALPHA) }] },
    row(`${fmtInt(WORLDS)} światów`, s.base),
    row(`z trendem ${fmtSigned(TREND, 2)} ms dziennie`, s.trend),
    row('wszystkie daty tej historii', s.own),
  ] };
}

const CAPTIONS = [
  'Osie czekają na dane: góra — dni Areny, dół — wartości p z fałszywych dat.',
  'Kropka = sesja, linia = średnia dnia, szare pasy = weekendy. Nic nie wdrożono.',
  'Niebieskie sesje przed fałszywą datą, pomarańczowe po. Kreski: średnie obu okresów.',
  'Histogram wartości p z kolejnych fałszywych dat. Pierwszy koszyk to fałszywe alarmy.',
  'Jeden klocek = średnia dnia. Test liczy teraz dni, nie sesje.',
  'Te same daty, inna pamięć szumu dnia. Test na dniach.',
  'Te same światy z trendem. Test na dniach.',
  'Jedna historia, wszystkie fałszywe daty. Test na sesjach.',
  'Podsumowanie: fałszywe alarmy zamiast obiecanych 5%.',
];

function view(s: State): SceneSpec {
  const top = topActors(s.hist, { date: s.date, dots: !s.collapsed && s.phase >= 1, blocks: s.collapsed ? 1 : 0 });
  if (s.phase === 0) return scene(topActors(s.hist, { date: null, dots: false }).filter((a) => a.kind !== 'lines'), CAPTIONS[0]);
  if (s.phase >= stepNo('odpowiedz')) return scene(top, CAPTIONS[s.phase], [summaryTable(s)]);
  const ps = s.sim ? s.sim[s.unit] : [];
  const note = s.sim ? undefined : s.date === null ? 'jeszcze żadnej daty' : 'jedna data to jeszcze nie odsetek';
  return scene([...top, ...histActors({ ps, unit: s.unit, yMax: histMax(ps), note })], CAPTIONS[s.phase]);
}

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
/** Błąd standardowy policzony z pokazanych (zaokrąglonych do 3 miejsc) rozrzutów — wzór i wynik mówią to samo. */
const seShown = (sp: Split): number => rnd(Math.sqrt(rnd(sp.sd1, 3) ** 2 / sp.n1 + rnd(sp.sd2, 3) ** 2 / sp.n2), 3);
function diffFormulas(s: State): LiveFormula[] {
  const sp = testSplit(s.hist, FAKE_DATE, 'sesje'), d = shownDiff(sp), se = seShown(sp), t = rnd(d / se, 1);
  return [
    { result: term('różnica', d, fmtSigned(d, 2), 'roznica'), expr: [term('średnia po', r2(sp.m2), fmtFixed(sp.m2, 2), 'po'), '−', term('średnia przed', r2(sp.m1), fmtFixed(sp.m1, 2), 'przed')] },
    { result: term('t', t, fmtFixed(t, 1)), expr: [term('różnica', d, fmtFixed(d, 2), 'roznica'), '/', term('błąd standardowy różnicy (na sesjach)', se, fmtFixed(se, 3))],
      note: `błąd standardowy = √(rozrzut przed² / ${fmtInt(sp.n1)} + rozrzut po² / ${fmtInt(sp.n2)}); ${pEq(sp.p)} z rozkładu t` },
  ];
}
const rateFormula = (ps: readonly number[], tag = 'alarmy'): LiveFormula => {
  const k = ps.filter((p) => p < ALPHA).length;
  return { result: term('odsetek fałszywych alarmów', k / ps.length, pct(k / ps.length), tag), expr: [term('daty z p < 0,05', k, fmtInt(k)), '/', term('wszystkie fałszywe daty', ps.length, fmtInt(ps.length))] };
};
function seFormulas(s: State): LiveFormula[] {
  const a = testSplit(s.hist, FAKE_DATE, 'sesje'), b = testSplit(s.hist, FAKE_DATE, 'dni');
  const sa = seShown(a), sb = seShown(b);
  return [
    { result: term('błąd na sesjach', sa, fmtFixed(sa, 3)), expr: ['√(', term('rozrzut sesji przed', a.sd1, fmtFixed(a.sd1, 3)), '² /', term('sesje przed', a.n1, fmtInt(a.n1)), '+', term('rozrzut sesji po', a.sd2, fmtFixed(a.sd2, 3)), '² /', term('sesje po', a.n2, fmtInt(a.n2)), ')'] },
    { result: term('błąd na dniach', sb, fmtFixed(sb, 3)), expr: ['√(', term('rozrzut średnich dni przed', b.sd1, fmtFixed(b.sd1, 3)), '² /', term('dni przed', b.n1, fmtInt(b.n1)), '+', term('rozrzut średnich dni po', b.sd2, fmtFixed(b.sd2, 3)), '² /', term('dni po', b.n2, fmtInt(b.n2)), ')'] },
    { result: term('ile razy za mały', rnd(sb / sa, 1), fmtFixed(rnd(sb / sa, 1), 1)), expr: [term('błąd na dniach', sb, fmtFixed(sb, 3)), '/', term('błąd na sesjach', sa, fmtFixed(sa, 3))] },
  ];
}

// ── predykcje ──
export const PREDICT_RATE = '11.6-p-odsetek', PREDICT_TREND = '11.6-p-trend';
const defaultEnv = makeEnv(DEFAULT_SEED_116, {});
const SAMPLE_RATE = Math.round(rateOf(simOf(defaultEnv, BASE).sesje) * 100);
const predictRate: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATE, title: 'ile fałszywych alarmów na 100',
  prompt: `Powtórzymy test ${fmtInt(WORLDS)} razy: za każdym razem nowy świat bez zmiany i losowa fałszywa data z dni ${marginText(DAYS)}. **W ilu fałszywych datach na 100 test na sesjach da p < 0,05?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: 'na 100' },
  hints: [
    'Próg 0,05 coś obiecuje — ale tylko wtedy, gdy spełnione są założenia testu.',
    'Test zakłada, że wszystkie sesje są od siebie niezależne. Czy sesje jednego dnia są niezależne, skoro dzielą szum dnia?',
    `Sesje dzielą szum dnia, a dni pamiętają poprzednie dni, więc błąd standardowy na sesjach jest wyraźnie za mały. Symulacja offline (8 000 losowań) daje ok. ${fmtInt(Math.round(OFFLINE.sessions * 100))} na 100.`,
  ],
  explanation: 'Próg 0,05 obiecuje 5 alarmów na 100 tylko wtedy, gdy założenia testu są spełnione. Tu sesje nie są niezależne, więc alarmów jest wielokrotnie więcej.',
  reveal: (answer, state) => {
    const truth = (state as State).base!.sesje * 100, g = Number(answer), verdict = per100Verdict(g, truth, 10, 8, 20);
    const comment = g <= 10 && verdict === 'daleko'
      ? '5 na 100 obiecuje próg, ale tylko dla niezależnych sesji. Tu sesje jednego dnia dzielą szum dnia.'
      : verdict === 'trafione' ? 'Dobrze: naiwny test przed/po alarmuje mniej więcej co drugi raz.' : 'Kierunek dobry, skala inna: przyczyny rozbieramy w następnych krokach.';
    return { truthText: `${fmtInt(Math.round(truth))} na 100`, verdict, comment };
  },
  samples: { correct: SAMPLE_RATE, wrong: 5 },
};

const trendVerdict = (s: State): 'mniej' | 'tyle' | 'wiecej' => {
  const d = s.trend!.dni - s.base!.dni;
  return d > 0.02 ? 'wiecej' : d < -0.02 ? 'mniej' : 'tyle';
};
const TREND_LABEL = { mniej: 'mniej', tyle: 'tyle samo', wiecej: 'więcej' } as const;
const predictTrend: PredictTask = {
  kind: 'predykcja', id: PREDICT_TREND, title: 'trend a fałszywe alarmy',
  prompt: `Wracamy do pamięci ${fmtNum(PHI)} i rytmu tygodniowego. Dokładamy [[trend]] (trend): metryka poprawia się o ${fmtNum(-TREND)} ms dziennie. **Fałszywych alarmów testu na dniach będzie…**`,
  input: { type: 'choice', options: [{ id: 'mniej', text: 'mniej niż bez trendu' }, { id: 'tyle', text: 'tyle samo' }, { id: 'wiecej', text: 'więcej niż bez trendu' }] },
  hints: [
    'Trend przesuwa metrykę z dnia na dzień, także bez żadnego wdrożenia.',
    'Okres „po” leży później niż okres „przed”. Co trend robi z różnicą ich średnich?',
    `Dla daty w dniu ${fmtInt(FAKE_DATE)} środki okresów dzieli ${fmtInt(FAKE_DATE)} dni, więc trend sam robi różnicę ${fmtNum(TREND)} × ${fmtInt(FAKE_DATE)} = ${fmtNum(TREND * FAKE_DATE)} ms. Test widzi w niej „efekt”.`,
  ],
  explanation: 'Trend zawsze odróżnia wcześniejsze od późniejszego, więc dokłada fałszywych alarmów.',
  reveal: (answer, state) => {
    const s = state as State, truth = trendVerdict(s);
    return { truthText: `${TREND_LABEL[truth]}: ${pct(s.trend!.dni)} zamiast ${pct(s.base!.dni)}`, verdict: answer === truth ? 'trafione' : 'daleko',
      comment: 'Trend robi różnicę między wcześniejszym a późniejszym okresem bez żadnego wdrożenia — test bierze ją za efekt.' };
  },
  samples: { correct: 'wiecej', wrong: 'mniej' },
};

// ── kroki ──
const steps: Array<Step<State>> = [
  {
    id: 'historia', title: `${fmtCount(WEEKS, 'tydzień', 'tygodnie', 'tygodni')} bez zmiany`,
    what: (s) => {
      const lo = Math.min(...s.hist.mean), hi = Math.max(...s.hist.mean);
      return `Na scenie ${fmtCount(DAYS, 'dzień', 'dni', 'dni')} Areny, po ${fmtInt(PER_DAY)} sesji dziennie — razem ${fmtInt(TOTAL)} sesji. Kropka to jedna sesja, linia to średnia dnia, szare pasy to weekendy. W tej historii średnie dni wahają się od ${fmtFixed(lo, 2)} do ${fmtFixed(hi, 2)} ms.\n\nTak zbudowany jest ten świat: czas sesji = poziom dnia + szum sesji (rozrzut ${fmtNum(BASE.sessionSd)} ms); poziom dnia = ${fmtInt(LEVEL)} ms + [[rytm tygodniowy]] (weekly seasonality) + szum dnia (rozrzut ${fmtNum(BASE.daySd)} ms), który w części pamięta wczorajszy. Nic nie wdrożono: wiemy to na pewno, bo to symulacja. W praktyce taki okres bierze się z dziennika wdrożeń.`;
    },
    why: 'Skoro nic się nie zmieniło, każdy „efekt”, który tu znajdziemy, jest [[fałszywy alarm|fałszywym alarmem]] (false positive). To pole do sprawdzenia metody: znamy prawidłową odpowiedź — zero.',
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'data', title: 'Fałszywa data',
    what: (s) => {
      const sp = testSplit(s.hist, FAKE_DATE, 'sesje'), alarm = sp.p < ALPHA;
      return `Udajemy, że w dniu ${fmtInt(FAKE_DATE)} wszedł build. Sesje przed datą są niebieskie, po dacie pomarańczowe: ${fmtInt(sp.n1)} i ${fmtInt(sp.n2)}. Robimy test różnicy średnich z lekcji 7.1 na sesjach ([[test t Welcha]] (Welch's t-test)): różnica = średnia po − średnia przed = ${fmtFixed(sp.m2, 2)} − ${fmtFixed(sp.m1, 2)} = ${diffText(sp)}, [[wartość p]] (p-value): ${pEq(sp.p)}. Test dzieli różnicę przez [[błąd standardowy]] (standard error) różnicy — wzory obok. ${alarm ? 'Przy progu 0,05 to wynik „istotny”.' : 'Tym razem p jest powyżej 0,05 — bez alarmu.'}\n\nTo [[test a/a|test A/A]] (A/A test): porównanie, w którym obie „wersje” są takie same. Tu w czasie: udawana data zmiany na danych, w których nic się nie zmieniło.`;
    },
    why: (s) => (testSplit(s.hist, FAKE_DATE, 'sesje').p < ALPHA
      ? 'Jedno „istotne” na danych bez zmiany to sygnał, że metoda może kłamać. Ale jeden raz to jeszcze nie odsetek — trzeba wielu fałszywych dat.'
      : 'Jedna data bez alarmu niczego nie dowodzi, tak samo jak jeden alarm. Odsetek fałszywych alarmów da dopiero wiele fałszywych dat.'),
    formulas: (s) => diffFormulas(s),
    apply: (s) => ({ ...s, phase: 2, date: FAKE_DATE }),
  },
  {
    id: 'tysiac', title: `${fmtInt(WORLDS)} fałszywych dat`, predict: predictRate,
    what: (s) => `Każde losowanie: nowy świat bez zmiany i losowa fałszywa data z dni ${marginText(DAYS)}; w każdym test na sesjach. Gdyby test był uczciwy, ${fmtInt(BINS)} koszyków histogramu miałoby po ok. 5% losowań — [[rozkład wartości p]] przy braku efektu jest płaski (lekcja 7.2). Tu wartości p tłoczą się przy zerze: pierwszy koszyk (p < 0,05) zebrał ${pct(s.base!.sesje)} losowań. Tyle jest fałszywych alarmów (offline, przy 8 000 losowań: ok. ${pct(OFFLINE.sessions)}).`,
    why: (s) => {
      const k = Math.round(s.base!.sesje * 100), promised = Math.round(ALPHA * 100);
      return `Próg obiecywał ${fmtInt(promised)} alarmów na 100, wyszło ${fmtInt(k)} — ${krotnie(k / promised)} więcej. Metoda, która tak często alarmuje bez żadnej zmiany, nie odróżni wdrożenia od zwykłego dryfu metryki.`;
    },
    formulas: (s) => [rateFormula(s.sim!.sesje)],
    apply: (s, env) => { const sim = simOf(env, BASE); return { ...s, phase: 3, sim, base: ratesOf(sim) }; },
    animate: {
      duration: 3, lead: 'Data skacze, a każda nowa wartość p trafia do histogramu.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const k = Math.max(1, Math.round(ease(t) * WORLDS)), sim = next.sim!;
        const top = topActors(next.hist, { date: sim.dates[k - 1], dots: true });
        return scene([...top, ...histActors({ ps: sim.sesje.slice(0, k), unit: 'sesje', yMax: histMax(sim.sesje) })], CAPTIONS[3]);
      },
    },
  },
  {
    id: 'dni', title: 'Przyczyna 1: sesje jednego dnia nie są niezależne',
    what: (s) => `Kropki ściągają się do średnich swoich dni. Wszystkie sesje dnia dzielą szum dnia (obciążenie serwera, pora, w której grają gracze). Test liczy ${fmtInt(TOTAL)} niezależnych sesji, a niezależnie zmienia się tylko ${fmtInt(DAYS)} dni. Wzory obok: dla daty w dniu ${fmtInt(FAKE_DATE)} błąd standardowy różnicy liczony z sesji jest wyraźnie mniejszy niż liczony z dni; trzeci wzór mówi, ile razy.\n\nTen sam test na średnich dziennych, w tych samych ${fmtInt(WORLDS)} losowaniach: ${pct(s.base!.dni)} fałszywych alarmów zamiast ${pct(s.base!.sesje)} (offline ok. ${pct(OFFLINE.days)}).`,
    why: (s) => `To ta sama „fałszywa liczebność” co w pułapce lekcji 7.1 i w [[bootstrap grupowy|bootstrapie grupowym]] (lekcja 6.9): losowo zmienia się tylko to, co niezależne — tu dni. Pełną nazwę zjawiska poda lekcja 12.1. ${s.base!.dni > 0.06 ? `Ale ${pct(s.base!.dni)} to wciąż więcej niż 5% — szukamy dalszych przyczyn.` : 'Offline na dniach zostaje jednak ok. 10% — szukamy dalszych przyczyn.'}`,
    formulas: (s) => [...seFormulas(s), rateFormula(s.sim!.dni)],
    apply: (s) => ({ ...s, phase: 4, unit: 'dni', collapsed: true }),
    animate: {
      duration: 2.5, lead: 'Kropki ściągają się do średnich swoich dni.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const sim = next.sim!, top = topActors(next.hist, { date: next.date, collapse: ease(phase(t, 0, 0.6)), blocks: phase(t, 0.45, 1), dots: true });
        return scene([...top, ...histActors({ ps: sim.sesje, unit: 'dni', yMax: Math.max(histMax(sim.sesje), histMax(sim.dni)), mix: { ps: sim.dni, t: ease(phase(t, 0.3, 1)) } })], CAPTIONS[4]);
      },
    },
  },
  {
    id: 'pamiec', title: 'Przyczyna 2: dni pamiętają poprzednie dni', controls: ['phi', 'rytm'],
    what: (s) => {
      const m = s.mem!;
      return `Suwak „Pamięć szumu dnia” mówi, jaka część wczorajszego szumu dnia przechodzi na dziś: szum dziś = pamięć × szum wczoraj + świeża część. To [[autokorelacja]] (autocorrelation) dni. Przy pamięci ${fmtFixed(m.phi, 1)} ${m.rytm ? 'z rytmem tygodniowym' : 'bez rytmu tygodniowego'} test na średnich dziennych daje ${pct(m.dni)} fałszywych alarmów, test na sesjach ${pct(m.sesje)} (te same daty co w krokach ${stepNo('tysiac')}–${stepNo('dni')}).\n\nOffline, z rytmem, test na dniach: pamięć 0 — ok. ${pct(OFFLINE.phi0Days)}, pamięć ${fmtNum(PHI)} — ok. ${pct(OFFLINE.days)}, pamięć ${fmtNum(PHI_STRONG)} — ok. ${pct(OFFLINE.phiStrongDays)}. Bez rytmu przy pamięci ${fmtNum(PHI)}: ok. ${pct(OFFLINE.noRhythmDays)} — rytm zawyża rozrzut dni w obu okresach, więc test staje się ostrożniejszy.`;
    },
    why: 'Sąsiednie dni są do siebie podobne, więc okres przed i po różni się „blokami” dni, a nie pojedynczymi dniami. Test liczy wszystkie dni jako niezależne, a niezależnych informacji jest mniej: tyle, ile mówi [[efektywna liczebność]] (effective sample size) we wzorze obok.',
    formulas: (s) => {
      const m = s.mem!, e = effectiveDays(DAYS, m.phi);
      return [
        { result: term('efektywna liczba dni', e, fmtFixed(e, 1)), expr: [term('liczba dni', DAYS, fmtInt(DAYS)), '× (1 −', term('pamięć', m.phi, fmtFixed(m.phi, 1)), ') / (1 +', term('pamięć', m.phi, fmtFixed(m.phi, 1)), ')'], note: 'wzór z lekcji 10.2, w przybliżeniu: liczy tylko pamięć szumu dnia; średnie dni mają też niezależny szum sesji, więc niezależnych dni jest trochę więcej' },
        rateFormula(s.sim!.dni),
      ];
    },
    apply: (s, env) => {
      const { phi, rytm, cfg } = memCfg(env), sim = simOf(env, cfg);
      return { ...s, phase: 5, sim, mem: { phi, rytm, ...ratesOf(sim) } };
    },
  },
  {
    id: 'trend', title: 'Trend dokłada resztę', predict: predictTrend,
    what: (s) => `Metryka powoli się poprawia: ${fmtNum(TREND)} ms dziennie, od pierwszego do ostatniego dnia razem ${fmtNum(TREND * (DAYS - 1))} ms. Pamięć ${fmtNum(PHI)}, rytm włączony, te same światy i daty co w krokach ${stepNo('tysiac')}–${stepNo('dni')}, tylko z trendem: test na dniach daje ${pct(s.trend!.dni)} fałszywych alarmów (bez trendu ${pct(s.base!.dni)}), test na sesjach ${pct(s.trend!.sesje)} (bez trendu ${pct(s.base!.sesje)}). Offline: ok. ${pct(OFFLINE.trendDays)} i ${pct(OFFLINE.trendSessions)}.`,
    why: `Trend zawsze odróżnia wcześniejsze od późniejszego: okres „po” jest lepszy o trend × odstęp między środkami okresów, choć nic nie wdrożono. Dla daty w dniu ${fmtInt(FAKE_DATE)} odstęp wynosi ${fmtInt(FAKE_DATE)} dni: ${fmtNum(TREND)} × ${fmtInt(FAKE_DATE)} = ${fmtNum(TREND * FAKE_DATE)} ms. Test bierze tę różnicę za efekt.`,
    formulas: (s) => [rateFormula(s.sim!.dni)],
    apply: (s, env) => { const sim = simOf(env, { ...BASE, trend: TREND }); return { ...s, phase: 6, sim, trend: ratesOf(sim) }; },
  },
  {
    id: 'kalibracja', title: 'Kalibracja na własnej historii',
    what: (s) => {
      const o = s.others!, k = s.sim!.sesje.filter((p) => p < ALPHA).length;
      return `Analityk ma jedną historię, nie ${fmtInt(WORLDS)} światów. Robi więc to, co może: przesuwa fałszywą datę po wszystkich dniach ${marginText(DAYS)} (${datesOf(N_DATES)}) i w każdej robi test na sesjach. W tej historii p < 0,05 wyszło w ${fmtInt(k)} z ${fmtInt(N_DATES)} dat: ${pct(s.own!.sesje)}. Na dniach: ${pct(s.own!.dni)}.\n\nOdsetek zależy od historii. W ${fmtInt(HISTORIES)} innych historiach tego samego świata (nowe losowanie) średnio ${pct(o.mean)}, a środkowe 80% historii ma od ${pct(o.p10)} do ${pct(o.p90)}. Offline, w ${fmtInt(OFFLINE.histN)} historiach: od ${pct(OFFLINE.histP10)} do ${pct(OFFLINE.histP90)}. Zmień ziarno (pole „Ziarno” pod sceną), żeby zobaczyć inną historię.`;
    },
    why: 'Zanim użyjesz metody przed/po na wdrożeniu, puść ją na fałszywych datach w swojej historii z okresu bez zmian. Jeśli alarmuje często, wynik z prawdziwej daty nic nie znaczy. Ten sprawdzian wróci w lekcji 11.14.',
    formulas: (s) => [rateFormula(s.sim!.sesje)],
    apply: (s, env) => {
      const sim = allDates(s.hist);
      return { ...s, phase: 7, unit: 'sesje', collapsed: false, sim, own: ratesOf(sim), others: historyRates(BASE, env.rng(STREAM_OTHER)) };
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const p = testSplit(s.hist, FAKE_DATE, 'sesje').p;
      return `Naiwny test przed/po na sesjach, gdy nic się nie zmieniło, dał „istotne” w ${pct(s.base!.sesje)} fałszywych dat, a z trendem w ${pct(s.trend!.sesje)} — zamiast w 5%. Przejście na średnie dzienne zmniejsza to do ${pct(s.base!.dni)}, ale pamięć dni i trend zostają (z trendem: ${pct(s.trend!.dni)}). ${p < ALPHA ? `${pEq(p)} z dnia ${fmtInt(FAKE_DATE)} to zwykły fałszywy alarm.` : `Dzień ${fmtInt(FAKE_DATE)} akurat nie dał alarmu (${pEq(p)}), ale wiele innych dat by dało.`}`;
    },
    why: 'Lekarstwa: model czasu z poprawką na autokorelację (lekcja 11.7), grupa porównawcza w tych samych dniach (lekcja 11.8), a najlepiej losowy przydział w tym samym czasie (lekcje 11.3 i 11.15). Każdą z tych metod też najpierw sprawdź na fałszywych datach.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.6', title: 'Nic się nie zmieniło, a test mówi: istotne', part: 11, level: 'rdzeń', requires: ['7.1'], defaultSeed: DEFAULT_SEED_116,
  question: (_s, env) => {
    const sp = testSplit(historyOf(env), FAKE_DATE, 'sesje');
    return `Analityk przejrzał historię Areny z ostatnich ${fmtCountCase(WEEKS, 'tygodnia', 'tygodni')} — okresu, w którym nie wdrożono niczego. Dla próby udał, że w dniu ${fmtInt(FAKE_DATE)} był „build”, i porównał ${fmtInt(N_HALF)} sesji przed z ${fmtInt(N_HALF)} po, tak jak w lekcji 7.1. Wyszło ${pEq(sp.p)}. Jak często naiwny test przed/po krzyczy „istotne”, gdy nic się nie zmieniło — w 5% dat, jak obiecuje próg, czy znacznie częściej?`;
  },
  params, setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
