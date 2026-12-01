import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import { tQuantile } from '../../stats/dist';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  AA_DAYS, DAYS_10, DAYS_50, DEFAULT_SEED_X, DESIGNS5, DRIVERS, EFFECT, FINAL_DAYS, HALF, HOLD, HOLD_FINAL, PERIODS, PRE_DAYS,
  SERVERS, SESSIONS_DAY, SIGMA, STAGE1, STAGE2, SWITCH_DAYS, TARGET, TEST_DAYS, TREND, WORLD0, Z_ALPHA, Z_POWER, Z_SUM,
  covers, daySdOf, daysVerdict, fullWeeks, groupSizes, holdSe, itsFormulaHw, planOf, r2, r4, runDesign, sessionsNeeded, shareFactor, stepNo,
  STREAM_PLAN, varFactor, type Design, type Plan, type Result, type World,
} from './model';
import { DESIGN_NAME, sceneOf, type Row } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

type Key = 'naraz' | 'wP' | 'w10' | 'w10x28' | 'w50' | 'stopniowe' | 'schodkowe' | 'przelaczanie' | 'plan' | 'aa';
export interface State { k: number; p: number; r: Partial<Record<Key, Result>> }

const W = WORLD0;
const f4 = (x: number): string => fmtFixed(x, 4), f1 = (x: number): string => fmtFixed(x, 1), f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);
const s2 = (x: number): string => fmtSigned(x, 2), s1 = (x: number): string => fmtSigned(x, 1);
const pct = (p: number): string => fmtPct(p);
const range = (r: Result): string => `od ${s2(r.lo)} do ${s2(r.hi)} ms`;

// światy kroków (wszystkie z WORLD0; różnią się projektem i liczbą dni)
const WORLDS: Record<Exclude<Key, 'aa' | 'wP'>, [Design, World]> = {
  naraz: ['naraz', W], w10: ['wstrzymana', { ...W, p: HOLD }], w10x28: ['wstrzymana', { ...W, p: HOLD, days: 2 * TEST_DAYS }],
  w50: ['wstrzymana', { ...W, p: HALF }], stopniowe: ['stopniowe', W], schodkowe: ['schodkowe', { ...W, days: PERIODS * 7 }],
  przelaczanie: ['przelaczanie', { ...W, days: SWITCH_DAYS }], plan: ['plan', W],
};
const pOf = (env: Env): number => Number(env.params.p ?? HOLD * 100) / 100;
const planFor = (key: keyof typeof WORLDS, env: Env): Plan => planOf(WORLDS[key][0], WORLDS[key][1], env.rng(STREAM_PLAN));
const wP = (p: number): World => ({ ...W, p });

function setup(env: Env): State {
  const r: State['r'] = {};
  for (const key of Object.keys(WORLDS) as Array<keyof typeof WORLDS>) {
    const out = runDesign(WORLDS[key][0], WORLDS[key][1], env);
    r[key] = out.res;
    if (out.aa) r.aa = out.aa;
  }
  return { k: 0, p: HOLD, r };
}

// ─── liczby ze wzorów (bez losowania) ───
const NARAZ_HW = itsFormulaHw(W);
const holdNums = (p: number, days = TEST_DAYS): { held: number; rest: number; se: number; hw: number } => {
  const [held, rest] = groupSizes({ ...W, p, days }), se = r4(holdSe(SIGMA, held, rest));
  return { held, rest, se, hw: Z_ALPHA * se };
};
const needOf = (p: number): { N: number; days: number } => { const N = Math.round(sessionsNeeded(SIGMA, p, TARGET)); return { N, days: N / SESSIONS_DAY }; };
const SE_NEED = TARGET / Z_SUM;
const SW_DAY_SD = r2(daySdOf(W)), SW_SE = r2(SW_DAY_SD * Math.sqrt(2 / (SWITCH_DAYS / 2)));
const SW_DF = SWITCH_DAYS - 2, SW_T = r2(tQuantile(0.975, SW_DF)); // t, zaokrąglone jak w tekście

const holdFormulas = (p: number, days = TEST_DAYS): LiveFormula[] => {
  const h = holdNums(p, days);
  return [
    { result: { label: 'błąd różnicy grup', value: h.se, text: `${f4(h.se)} ms` },
      expr: [{ label: 'rozrzut sesji', value: SIGMA, text: fmtNum(SIGMA) }, '× √(1 /', { label: 'sesje bez zmiany', value: h.held, text: fmtInt(h.held), tag: 'stare' }, '+ 1 /', { label: 'sesje ze zmianą', value: h.rest, text: fmtInt(h.rest), tag: 'nowe' }, ')'] },
    { result: { label: 'połowa przedziału', value: h.hw, text: `${f2(h.hw)} ms`, tag: 'przedzial' },
      expr: [{ label: 'mnożnik 95%', value: Z_ALPHA, text: f2(Z_ALPHA) }, '×', { label: 'błąd', value: h.se, text: f4(h.se) }] },
  ];
};
const daysFormula = (p: number, label: string): LiveFormula => {
  const n = needOf(p);
  return { result: { label, value: n.days, text: `${f1(n.days)} dnia` },
    expr: [{ label: 'potrzebne sesje', value: n.N, text: fmtInt(n.N) }, '/', { label: 'sesje dziennie', value: SESSIONS_DAY, text: fmtInt(SESSIONS_DAY) }] };
};

// ─── obraz ───
const row = (key: string, name: string, res: Result | undefined): Row[] => (res ? [{ key, name, res }] : []);
function view(s: State, env: Env): SceneSpec {
  const r = s.r, truth = EFFECT;
  const holdPlan = (): Plan => planOf('wstrzymana', wP(s.p), env.rng(STREAM_PLAN));
  switch (s.k) {
    case 0: return sceneOf({ plans: [planFor('naraz', env)], rows: [], truth, caption: 'Plan domyślny: od poniedziałku wszyscy dostają nowe oświetlenie (pomarańczowe), wcześniej wszyscy mają stare (niebieskie). Szare pasy to weekendy.' });
    case 1: return sceneOf({ plans: [planFor('naraz', env)], threats: ['naraz'], rows: row('naraz', 'naraz', r.naraz), truth,
      lines: [`przerwany szereg: ${PRE_DAYS} + ${TEST_DAYS} dni`, `ze wzoru: ± ${f2(r.naraz!.hwFormula)} ms`, 'dłuższe czekanie nie usunie', 'sterowników z wyniku'],
      caption: 'Przedział (kolor akcentu) z przerwanego szeregu. Przerywana kreska to prawda, znana tylko w symulacji.' });
    case 2: { const h = holdNums(s.p);
      return sceneOf({ plans: [holdPlan()], threats: ['naraz', 'wstrzymana'], rows: [...row('naraz', 'naraz', r.naraz), ...row('wP', `wstrzymane ${pct(s.p)}`, r.wP)], truth,
        lines: [`${fmtInt(h.held)} kontra ${fmtInt(h.rest)} sesji`, `ze wzoru: ± ${f2(h.hw)} ms`],
        caption: 'Niebieski pas to grupa wstrzymana: przez cały test ma stare oświetlenie, w tych samych dniach co reszta.' }); }
    case 3: return sceneOf({ plans: [planFor('w10x28', env)], threats: ['wstrzymana'], truth,
      rows: [...row('w10', `${pct(HOLD)}, ${TEST_DAYS} dni`, r.w10), ...row('w10x28', `${pct(HOLD)}, ${2 * TEST_DAYS} dni`, r.w10x28), ...row('w50', `${pct(HALF)}, ${TEST_DAYS} dni`, r.w50)],
      lines: [`${pct(HOLD)}: ${f1(needOf(HOLD).days)} dnia → ${fullWeeks(needOf(HOLD).days)} pełne tygodnie`, `${pct(HALF)}: ${f1(needOf(HALF).days)} dnia → ${fullWeeks(needOf(HALF).days)} pełne tygodnie`],
      caption: `Kalendarz: grupa wstrzymana ${pct(HOLD)} przez ${2 * TEST_DAYS} dni. Na dole trzy przedziały z tego samego świata.` });
    case 4: return sceneOf({ plans: [planFor('stopniowe', env)], threats: ['wstrzymana', 'stopniowe'], rows: row('stopniowe', `etap ${pct(HALF)}`, r.stopniowe), truth,
      lines: [`etap ${pct(HALF)}: ${TEST_DAYS} dni`, `ze wzoru: ± ${f2(holdNums(HALF).hw)} ms`, `do wykrycia: ${f1(needOf(HALF).days)} dnia`],
      caption: 'Każdy pas to kawałek graczy wybrany skrótem identyfikatora; kolejne pasy dostają oświetlenie coraz później. Ostatni pas zostaje wstrzymany.' });
    case 5: return sceneOf({ plans: [planFor('schodkowe', env), planFor('przelaczanie', env)], threats: ['schodkowe', 'przelaczanie'], truth,
      rows: [...row('schodkowe', 'schodkowe', r.schodkowe), ...row('przelaczanie', 'przełączanie', r.przelaczanie)],
      lines: [`schodkowe: wzór ± ${f2(r.schodkowe!.hwFormula)} ms`, `przełączanie: wzór ± ${f2(SW_T * SW_SE)} ms`],
      caption: `Górne pasy: ${SERVERS} serwerów w losowej kolejności. Dolny pas: cała Arena, losowe dni z nowym oświetleniem.` });
    case 6: return sceneOf({ plans: [planFor('plan', env)], threats: ['plan'], rows: row('aa', 'test A/A', r.aa), truth: 0,
      lines: ['A/A: obie grupy na starym', 'metryka główna: czas klatki', 'zabezpieczające: awarie, długość', 'sesji; zapisane przed startem'],
      caption: 'Pierwszy tydzień (podpis A/A nad kolumnami): ten sam podział skrótem, ale obie grupy mają stare oświetlenie. Przy A/A prawdą jest zero.' });
    case 7: return sceneOf({ wide: true, threats: DESIGNS5, truth,
      rows: DESIGNS5.map((d) => ({ key: d, name: DESIGN_NAME[d], res: (d === 'wstrzymana' ? r.w10 : r[d as Key])! })),
      caption: `U góry przedziały pięciu projektów z kroków ${stepNo('naraz')}–${stepNo('serwery')}, na dole: które zagrożenia każdy z nich usuwa.` });
    default: return sceneOf({ plans: [planFor('plan', env)], threats: ['plan'], rows: [...row('plan', 'etap 50/50', r.plan), ...row('aa', 'test A/A', r.aa)], truth,
      lines: [`50/50 przez ${TEST_DAYS} dni: ± ${f2(holdNums(HALF).hw)} ms`, `do wykrycia ${fmtNum(TARGET)} ms: ${f1(needOf(HALF).days)} dnia`],
      caption: `Odpowiedź: tydzień A/A, etapy ${pct(STAGE1.share)} i ${pct(STAGE2.share)}, ${fullWeeks(TEST_DAYS)} pełne tygodnie 50/50, potem wszyscy poza grupą wstrzymaną ${pct(HOLD_FINAL)}.` });
  }
}

// ─── predykcja kroku 3 ───
export const PREDICT_DAYS = '11.15-p-dni';
const predictDays: PredictTask = {
  kind: 'predykcja', id: PREDICT_DAYS, title: `ile dni przy ${pct(HOLD)} wstrzymanych`,
  prompt: `Grupa wstrzymana ma ${pct(HOLD)} sesji, Arena ma ${fmtInt(SESSIONS_DAY)} sesji dziennie, rozrzut sesji ${fmtNum(SIGMA)} ms. **Ile dni potrzeba, żeby wykryć ${fmtNum(TARGET)} ms z mocą 80%?** Wpisz liczbę dni.`,
  input: { type: 'number', min: 0, max: 60, step: 0.5, unit: 'dni' },
  hints: [
    'Precyzję różnicy grup psuje głównie mniejsza grupa.',
    `Przy podziale 50/50 czynnik √(1 / odsetek wstrzymanych + 1 / odsetek reszty) wynosi ${f2(shareFactor(HALF))}, przy ${pct(HOLD)} — ${f2(shareFactor(HOLD))}. Liczba dni rośnie z kwadratem tego czynnika.`,
    `potrzebne sesje = (${fmtNum(SIGMA)} × ${f2(shareFactor(HOLD))} × ${f2(Z_SUM)} / ${fmtNum(TARGET)})² ≈ ${fmtInt(needOf(HOLD).N)}; dni = ${fmtInt(needOf(HOLD).N)} / ${fmtInt(SESSIONS_DAY)} = ${f1(needOf(HOLD).days)}`,
  ],
  explanation: `Przy ${pct(HOLD)} wstrzymanych potrzeba ${f1(DAYS_10)} dnia, czyli ${fullWeeks(DAYS_10)} pełne tygodnie. Przy 50/50 wystarcza ${f1(DAYS_50)} dnia.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = daysVerdict(g);
    const comment = verdict === 'trafione' ? `Tak. Mała grupa jest tania dla graczy, ale droga w czasie: ${fullWeeks(DAYS_10)} pełne tygodnie zamiast ${fullWeeks(DAYS_50)}.`
      : Math.abs(g - TEST_DAYS) < 1 || Math.abs(g - DAYS_50) < 1 ? `Tyle wystarcza przy 50/50. Grupa ${pct(HOLD)} ma ${f2(varFactor(HOLD) / varFactor(HALF))} raza większą wariancję różnicy, więc potrzebuje ${f2(varFactor(HOLD) / varFactor(HALF))} raza więcej dni.`
      : verdict === 'blisko' ? 'Kierunek dobry, rachunek niedokładny: policz sesje ze wzoru i podziel przez sesje dziennie.' : 'Policz potrzebne sesje ze wzoru z kroku i podziel przez sesje dziennie.';
    return { truthText: `${f1(DAYS_10)} dnia → ${fullWeeks(DAYS_10)} pełne tygodnie`, verdict, comment };
  },
  samples: { correct: Math.round(DAYS_10), wrong: TEST_DAYS },
};

// ─── kroki ───
const steps: Array<Step<State>> = [
  {
    id: 'naraz', title: 'Plan domyślny: wszystko naraz',
    what: (s) => { const r = s.r.naraz!;
      return `Kalendarz jest pomarańczowy od poniedziałku: od dnia ${PRE_DAYS + 1} każda sesja ma nowe oświetlenie. Jedyna analiza, jaka zostaje, to [[przerwany szereg czasowy]] (zob. 11.7) na ${PRE_DAYS} dniach przed i ${TEST_DAYS} dniach po. W tym scenariuszu w dniu startu wchodzi też aktualizacja sterowników (${s1(DRIVERS)} ms), a czas klatki ma trend ${s2(TREND)} ms dziennie. Szereg widzi jeden skok, więc oczekujemy sumy obu zmian: ${s1(EFFECT)} + (${s1(DRIVERS)}) = ${s1(EFFECT + DRIVERS)} ms. W tym losowaniu skok wynosi ${s2(r.est)} ms, przedział ${range(r)}; ${covers(r, EFFECT) ? 'obejmuje' : 'nie obejmuje'} prawdy (${s1(EFFECT)} ms, znanej tylko w symulacji). Ze wzoru przedział ma ± ${f2(r.hwFormula)} ms.`; },
    why: `To punkt odniesienia. Przerwany szereg nie ma jak oddzielić oświetlenia od sterowników, a trend i zmiana składu graczy też zostają w wyniku. Wszystko, co pokazały lekcje 11.4, 11.5, 11.6 i 11.7, mówi, że przy takim wdrożeniu analiza może już tylko łatać. Krok ${stepNo('wstrzymana')} zmienia samo wdrożenie.`,
    formulas: () => [{ result: { label: 'oczekiwany skok', value: EFFECT + DRIVERS, text: `${s1(EFFECT + DRIVERS)} ms` },
      expr: [{ label: 'oświetlenie', value: EFFECT, text: s1(EFFECT), tag: 'prawda' }, '+', '(', { label: 'sterowniki', value: DRIVERS, text: s1(DRIVERS) }, ')'] }],
    apply: (s) => ({ ...s, k: 1 }),
  },
  {
    id: 'wstrzymana', title: 'Grupa wstrzymana', controls: ['p'],
    what: (s) => { const h = holdNums(s.p), r = s.r.wP!;
      return `Wprowadzamy [[grupa wstrzymana|grupę wstrzymaną]] (holdout group): ${pct(s.p)} sesji, wybranych [[skrót|skrótem]] identyfikatora gracza (zob. 4.12), zostaje na starym oświetleniu w tych samych dniach, w których reszta ma nowe. Przy ${TEST_DAYS} dniach to ${fmtInt(h.held)} sesji wstrzymanych kontra ${fmtInt(h.rest)} z oświetleniem. Błąd różnicy grup = rozrzut × √(1 / sesje wstrzymane + 1 / sesje z oświetleniem) = ${fmtNum(SIGMA)} × √(1 / ${fmtInt(h.held)} + 1 / ${fmtInt(h.rest)}) = ${f4(h.se)} ms, a połowa przedziału: ${f2(Z_ALPHA)} × ${f4(h.se)} = ${f2(h.hw)} ms. Wzór liczy każdą sesję jak niezależną: w świecie tej lekcji sesje są od siebie niezależne, jakby każda była innym graczem. Gdy gracz ma kilka podobnych sesji, a losujemy graczy, prawdziwy błąd jest większy; wtedy błąd licz na średnich graczy (albo z grupowaniem po graczu). W tym losowaniu różnica grup wynosi ${s2(r.est)} ms, przedział z dziennych różnic ${range(r)}. Przerwany szereg z kroku ${stepNo('naraz')} dał ${s2(s.r.naraz!.est)} ms.`; },
    why: `Obie grupy przeżywają te same dni: ten sam szum dnia, ten sam trend, te same sterowniki. W różnicy między grupami to wszystko się znosi, a skład grup wyrównuje [[losowy przydział]] (zob. 11.3). Dlatego tablica pokazuje cztery zagrożenia usunięte jeszcze przed analizą. Suwak „odsetek wstrzymanych” zmienia podział; krok ${stepNo('cena')} policzy, ile kosztuje mała grupa.`,
    formulas: (s) => holdFormulas(s.p),
    apply: (s, env) => { const p = pOf(env); return { ...s, k: 2, p, r: { ...s.r, wP: runDesign('wstrzymana', wP(p), env).res } }; },
  },
  {
    id: 'cena', title: 'Cena małej grupy wstrzymanej', predict: predictDays,
    what: () => { const a = needOf(HOLD), b = needOf(HALF);
      return `Liczymy, ile dni potrzeba, żeby wykryć ${fmtNum(TARGET)} ms z [[moc testu|mocą]] 80% przy teście dwustronnym 5% (zob. 7.7). Mnożnik to ${f2(Z_ALPHA)} + ${f2(Z_POWER)} = ${f2(Z_SUM)}, więc potrzebny błąd to ${fmtNum(TARGET)} / ${f2(Z_SUM)} = ${f3(SE_NEED)} ms. Potrzebna liczba sesji = (rozrzut × √(1 / odsetek wstrzymanych + 1 / odsetek reszty) × ${f2(Z_SUM)} / efekt)². Przy ${pct(HOLD)}: (${fmtNum(SIGMA)} × ${f2(shareFactor(HOLD))} × ${f2(Z_SUM)} / ${fmtNum(TARGET)})² ≈ ${fmtInt(a.N)} sesji, czyli ${fmtInt(a.N)} / ${fmtInt(SESSIONS_DAY)} = ${f1(a.days)} dnia → ${fullWeeks(a.days)} pełne tygodnie. Przy 50/50: (${fmtNum(SIGMA)} × ${f2(shareFactor(HALF))} × ${f2(Z_SUM)} / ${fmtNum(TARGET)})² ≈ ${fmtInt(b.N)} sesji, ${fmtInt(b.N)} / ${fmtInt(SESSIONS_DAY)} = ${f1(b.days)} dnia → ${fullWeeks(b.days)} pełne tygodnie. Rachunek zakłada niezależne sesje; przy kilku sesjach na gracza dni potrzeba więcej. Na dole przedziały: ${pct(HOLD)} przez ${TEST_DAYS} i ${2 * TEST_DAYS} dni oraz ${pct(HALF)} przez ${TEST_DAYS} dni.`; },
    why: () => `Mała grupa jest tania dla graczy: tylko ${pct(HOLD)} sesji czeka na nowość. Jest za to droga w czasie. Wariancja różnicy grup rośnie jak 1 / odsetek wstrzymanych + 1 / odsetek reszty: przy ${pct(HOLD)} to 1 / ${fmtNum(HOLD)} + 1 / ${fmtNum(1 - HOLD)} = ${f2(varFactor(HOLD))}, przy 50/50 to 1 / ${fmtNum(HALF)} + 1 / ${fmtNum(HALF)} = ${f2(varFactor(HALF))}. Stąd ${f2(r2(varFactor(HOLD)))} / ${f2(varFactor(HALF))} = ${f2(varFactor(HOLD) / varFactor(HALF))} raza więcej sesji, a więc i dni. Dwa pełne tygodnie testu wystarczą przy 50/50, ale nie przy ${pct(HOLD)} wstrzymanych.`,
    formulas: () => [daysFormula(HOLD, `dni przy ${pct(HOLD)}`), daysFormula(HALF, 'dni przy 50/50'),
      { result: { label: 'ile razy więcej dni', value: varFactor(HOLD) / varFactor(HALF), text: f2(varFactor(HOLD) / varFactor(HALF)) },
        expr: [{ label: `wariancja przy ${pct(HOLD)}`, value: varFactor(HOLD), text: f2(varFactor(HOLD)) }, '/', { label: 'wariancja przy 50/50', value: varFactor(HALF), text: f2(varFactor(HALF)) }] }],
    apply: (s) => ({ ...s, k: 3 }),
  },
  {
    id: 'stopniowe', title: 'Wdrożenie stopniowe',
    what: (s) => { const h = holdNums(HALF), r = s.r.stopniowe!;
      return `Wprowadzamy [[wdrożenie stopniowe]] (staged rollout): ${pct(STAGE1.share)} sesji przez ${STAGE1.days} dni, potem ${pct(STAGE2.share)} przez ${STAGE2.days} dni, potem ${pct(HALF)} przez ${TEST_DAYS} dni, a na koniec wszyscy oprócz grupy wstrzymanej ${pct(HOLD_FINAL)} przez ${FINAL_DAYS} dni. Każdy pas w kalendarzu to kawałek graczy wybrany skrótem; kolejny etap dokłada następny pas. Główna analiza idzie na etapie ${pct(HALF)}: ${fmtInt(h.held)} kontra ${fmtInt(h.rest)} sesji, błąd ${f4(h.se)} ms, połowa przedziału ${f2(Z_ALPHA)} × ${f4(h.se)} = ${f2(h.hw)} ms. W tym losowaniu wynik etapu (dni ${STAGE1.days + STAGE2.days + 1}–${STAGE1.days + STAGE2.days + TEST_DAYS} wdrożenia) wynosi ${s2(r.est)} ms, przedział ${range(r)}.`; },
    why: `Każdy etap to osobne porównanie z losowym przydziałem w tych samych dniach. Etap ${pct(STAGE1.share)} łapie awarie, zanim dotkną wszystkich. Kolejne etapy dają różne dawki do sprawdzianu [[zależność dawka–efekt|dawka–efekt]] (zob. 11.14). Etap ${pct(HALF)} daje najwęższy przedział na dzień testu, bo dzieli sesje po równo. Długa grupa wstrzymana ${pct(HOLD_FINAL)} pokaże, czy wynik przetrwa, gdy minie [[efekt nowości]].`,
    formulas: () => holdFormulas(HALF),
    apply: (s) => ({ ...s, k: 4 }),
  },
  {
    id: 'serwery', title: 'Gdy nie da się losować sesji',
    what: (s) => { const a = s.r.schodkowe!, b = s.r.przelaczanie!;
      return `Oświetlenie liczone na serwerze dotyczy wszystkich graczy instancji naraz, więc sesji nie da się losować. (a) [[wdrożenie schodkowe]] (stepped rollout): ${SERVERS} serwerów Areny w losowej kolejności, co tydzień ${SERVERS / (PERIODS - 1)} kolejne dostają zmianę; w tygodniach 2–${PERIODS - 1} są serwery z i bez zmiany w tych samych dniach. Analiza to [[różnica w różnicach]] z wieloma datami (zob. 11.8). W tym losowaniu ${s2(a.est)} ms, przedział ${range(a)}; ze wzoru ± ${f2(a.hwFormula)} ms. (b) [[przełączanie]] (switchback): cała Arena na przemian, losowo ${SWITCH_DAYS / 2} dni „wł.” i ${SWITCH_DAYS / 2} „wył.” przez ${SWITCH_DAYS} dni. Rozrzut średniej dnia = √(szum dnia² + rozrzut sesji² / sesje dziennie) = √(${fmtNum(W.daySd)}² + ${fmtNum(SIGMA)}² / ${fmtInt(SESSIONS_DAY)}) = ${f2(SW_DAY_SD)} ms; błąd = ${f2(SW_DAY_SD)} × √(1 / ${SWITCH_DAYS / 2} + 1 / ${SWITCH_DAYS / 2}) = ${f2(SW_SE)} ms; połowa przedziału ${f2(SW_T)} × ${f2(SW_SE)} = ${f2(SW_T * SW_SE)} ms. W tym losowaniu ${s2(b.est)} ms, przedział ${range(b)}.`; },
    why: `[[jednostka losowania|Jednostką losowania]] (zob. 5.5) staje się serwer albo dzień: zamiast ${fmtInt(SESSIONS_DAY * TEST_DAYS)} sesji mamy ${SERVERS} serwerów albo ${SWITCH_DAYS} dni. Mniej jednostek daje szerszy przedział, ale czas nadal nie obciąża wyniku, bo porównujemy jednostki z i bez zmiany w tych samych dniach albo losowo wymieszane dni. Przełączanie działa tylko wtedy, gdy efekt znika po wyłączeniu. Skutek, który trwa dłużej, to [[przeniesienie]] (carryover): przenosi część efektu na dni „wył.”, więc różnica „wł. − wył.” wychodzi bliżej zera niż prawdziwy efekt.`,
    formulas: (s) => {
      const st = s.r.schodkowe!, q = Math.round(tQuantile(0.975, st.df) * 1000) / 1000, se = r4(st.hwFormula / tQuantile(0.975, st.df)), hw = q * se;
      return [
      { result: { label: 'połowa przedziału, schodkowe', value: hw, text: `${f2(hw)} ms`, tag: 'p-schodkowe' },
        expr: [{ label: `t dla ${fmtInt(st.df)} stopni swobody`, value: q, text: fmtFixed(q, 3) }, '×', { label: 'błąd z modelu serwer × dzień', value: se, text: f4(se) }],
        note: 'Błąd liczymy z różnicy w różnicach na tablicy serwer × dzień (lekcja 11.8).' },
      { result: { label: 'połowa przedziału, przełączanie', value: SW_T * SW_SE, text: `${f2(SW_T * SW_SE)} ms`, tag: 'p-przelaczanie' },
        expr: [{ label: `t dla ${SW_DF} stopni swobody`, value: SW_T, text: f2(SW_T) }, '×', { label: 'błąd', value: SW_SE, text: f2(SW_SE) }] },
      ];
    },
    apply: (s) => ({ ...s, k: 5 }),
  },
  {
    id: 'plan', title: 'Przed startem: test A/A i plan',
    what: (s) => { const a = s.r.aa!, ok = covers(a, 0);
      return `Przed startem dokładamy tydzień [[test a/a|testu A/A]]: ten sam podział skrótem, obie grupy na starym oświetleniu. Sprawdza on, czy grupy mają zakładane proporcje sesji i czy cała ścieżka (przydział, zapis, zapytanie, test) nie daje fałszywych alarmów (zob. 11.6). W tym losowaniu różnica A/A wynosi ${s2(a.est)} ms, przedział ${range(a)}: ${ok ? 'obejmuje zero, jak powinien' : 'nie obejmuje zera; przy poprawnej ścieżce zdarza się to mniej więcej w 1 tygodniu A/A na 20, ale najpierw szukamy błędu w ścieżce'}. Okna liczymy z pełnych tygodni (zob. 10.8). Przed startem zapisujemy [[metryka główna|metrykę główną]] (primary metric): czas klatki w Arenie, oraz [[metryka zabezpieczająca|metryki zabezpieczające]] (guardrail metric): odsetek awarii i długość sesji, a razem z nimi test, okno i próg decyzji.`; },
    why: `Plan zapisany z góry zamyka [[ogród rozwidlających się ścieżek]] (zob. 7.9): po zobaczeniu danych nie ma już wyboru metryki, okna ani testu. Test A/A sprawdza rurę, zanim przepłynie przez nią prawdziwa zmiana. Metryka zabezpieczająca zatrzymuje wdrożenie, nawet gdy główna się poprawia.`,
    apply: (s) => ({ ...s, k: 6 }),
  },
  {
    id: 'dobor', title: 'Dobór projektu',
    what: `Tablica zbiera pięć projektów. Naraz nie usuwa żadnego zagrożenia. Grupa wstrzymana i wdrożenie stopniowe usuwają trend, rytm tygodnia, sterowniki i zmianę składu. Schodkowe usuwa trend, rytm i zdarzenia wspólne dla wszystkich serwerów, o ile serwery działają równolegle; skład serwera może się zmienić, gdy gracze przechodzą między instancjami. Przełączanie usuwa trend, rytm, zdarzenia i skład dni, bo dni są losowane, ale nie usuwa przeniesienia. Efektu nowości nie usuwa żaden projekt: pokazuje go dopiero długa grupa wstrzymana. U góry przedziały pięciu projektów z kroków ${stepNo('naraz')}–${stepNo('serwery')} (grupa wstrzymana ${pct(HOLD)}, w tym losowaniu).`,
    why: 'Wybór projektu to wybór, które zagrożenia usuwamy z góry, a które zostawiamy sprawdzianom z lekcji 11.14. Losowanie sesji usuwa najwięcej i daje najwęższy przedział; serwer albo dzień jako jednostka to wyjście awaryjne, gdy sesji nie da się losować.',
    apply: (s) => ({ ...s, k: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => { const r = s.r.plan!;
      return `Oświetlenie liczy klient, więc losujemy graczy skrótem identyfikatora. Plan: tydzień A/A; ${pct(STAGE1.share)} przez ${STAGE1.days} dni (awarie) i ${pct(STAGE2.share)} do końca tygodnia; potem 50/50 przez ${fullWeeks(TEST_DAYS)} pełne tygodnie (połowa przedziału ze wzoru ${f2(holdNums(HALF).hw)} ms, a ${fmtNum(TARGET)} ms wymaga ${f1(DAYS_50)} dnia, więc jest wykrywalne); na koniec 100% z grupą wstrzymaną ${pct(HOLD_FINAL)} przez ${fullWeeks(FINAL_DAYS)} tygodnie, żeby sprawdzić, czy efekt przetrwa. Metryki, okno, test i próg zapisujemy przed startem. W tym losowaniu etap 50/50 tego planu (inne dni niż w kroku ${stepNo('stopniowe')}, bo plan zaczyna się tygodniem A/A) dał ${s2(r.est)} ms, przedział ${range(r)}. Gdyby oświetlenie liczył serwer: schodkowo po serwerach albo przełączanie dniami z dniem przerwy po każdym przełączeniu.`; },
    why: `Plan daje odpowiedź w terminie: ${AA_DAYS} dni A/A i ${fullWeeks(TEST_DAYS)} pełne tygodnie głównego testu. Plan domyślny dałby przedział ± ${f2(NARAZ_HW)} ms z wliczonymi sterownikami. Tej szkody żadna analiza po fakcie nie naprawi.`,
    formulas: () => [daysFormula(HALF, 'dni przy 50/50'), holdFormulas(HALF)[1]],
    apply: (s) => ({ ...s, k: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.15', title: 'Nowe oświetlenie Areny wchodzi za dwa tygodnie — jak je wpuścić, żeby potem wiedzieć, co dało?', part: 11, level: 'rdzeń', requires: ['11.4'], defaultSeed: DEFAULT_SEED_X,
  question: `Zespół grafiki kończy nowe oświetlenie Areny; termin wdrożenia: poniedziałek za dwa tygodnie. Domyślny plan: „wszyscy dostają naraz, po dwóch tygodniach porównamy przed i po”. Analityk ma jedno spotkanie, żeby zaproponować lepszy plan. Arena ma ok. ${fmtInt(SESSIONS_DAY)} sesji dziennie, rozrzut czasu klatki sesji ${fmtNum(SIGMA)} ms, a interesuje nas efekt rzędu ${fmtNum(TARGET)} ms. Jaki plan wdrożenia da odpowiedź i ile dni będzie potrzebował?`,
  params: [{ id: 'p', label: 'odsetek wstrzymanych', kind: 'slider', default: HOLD * 100, min: 5, max: 50, step: 5, format: (v) => `${fmtNum(v)}%` }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
