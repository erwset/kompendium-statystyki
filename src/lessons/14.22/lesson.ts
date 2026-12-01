import { ease, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A_HALF_OF_SUM, A_SERVER_HALF, A_SUM_OF_HALVES, DEFAULT_SEED_X, DOW_SHORT, HIST_DAYS, HIST_WEEKS, HORIZON, SAT, SERVERS, WEEK,
  fullAnalysis, naiveVerdict, rnd, stepNo, worldOf, type Analysis, type Full,
} from './model';
import { dailyActors, dailyFit, fmtHalf, fmtSessions, mergeActor, serverActors, weekTable, weeklyActors, weeklyFit, type DailyOpts, type WeeklyOpts, CAM } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Historia: suma serwerów i sesje serwerów w dniach 0–139. */
  total: readonly number[];
  servers: ReadonlyArray<readonly number[]>;
  f: Full;
}

const setup = (env: Env): State => {
  const w = worldOf(env), total = w.total.slice(0, HIST_DAYS), servers = w.servers.map((s) => s.slice(0, HIST_DAYS));
  return { phase: 0, total, servers, f: fullAnalysis(total, servers) };
};

const naiveOn = (env: Env): boolean => env.params.naiwna !== false;
const hwOn = (env: Env): boolean => env.params.hw === true;

interface Anim { shown?: number; merge?: number; whiskers?: number }
const dailyOpts = (s: State, env: Env, o: Anim = {}): DailyOpts => ({
  history: s.total, shown: s.phase >= 1 ? (o.shown ?? HIST_DAYS) : 0,
  naive: s.phase >= 5 && naiveOn(env) ? s.f.naiveDay : null,
  forecast: s.phase >= 6 ? { mean: s.f.day, lower: s.f.band.lower, upper: s.f.band.upper } : null,
  hw: s.phase >= 6 && hwOn(env) ? s.f.hw : null,
  fit: dailyFit(s.f, s.total),
});
const weeklyOpts = (s: State, env: Env, o: Anim = {}): WeeklyOpts => ({
  a: s.f.a, sums: s.phase >= 2 ? HIST_WEEKS : 0, grow: o.merge === undefined ? 1 : phase(o.merge, 0.75, 1), trend: s.phase >= 3,
  whiskers: s.phase >= 4 ? (o.whiskers ?? 1) : undefined, naive: s.phase >= 5 && naiveOn(env), fit: weeklyFit(s.f.a),
});
const CAPTIONS = [
  'Za chwilę: 140 dni sesji Stacji (góra) i ich sumy tygodniowe (dół).',
  'Niebieskie kropki to dni; pasy w tle to weekendy.',
  'Dół: jedna kropka = suma jednego tygodnia (poniedziałek–niedziela).',
  'Prosta trendu przedłużona przerywaną kreską; pomarańczowe kropki to prognozy tygodni.',
  'Pomarańczowe wąsy to pas każdego tygodnia; rośnie z horyzontem.',
  'Szare (neutralne) kropki i kreska to prognoza naiwna sezonowa.',
  'Góra: prognoza dzienna (pomarańczowa) z pasem; przerywana pionowa kreska oddziela historię od prognozy.',
  'Dół: sześć serwerów i ich prognozy; słupki porównują sumę pasów z pasem sumy.',
  'Tabela: prognozy tygodni, pasy i razem cztery tygodnie.',
];

function sceneOf(s: State, env: Env, o: Anim = {}): SceneSpec {
  const d = dailyOpts(s, env, o), w = weeklyOpts(s, env, o);
  const actors = [...dailyActors(d), ...(s.phase >= 7 ? serverActors(s.f) : weeklyActors(w))];
  if (o.merge !== undefined && o.merge < 1) actors.push(mergeActor(d, w, ease(phase(o.merge, 0, 0.8))));
  const overlays = s.phase >= 3 ? [weekTable(s.f.a, { fc: true, half: s.phase >= 4, naive: s.phase >= 5 && naiveOn(env), total: s.phase >= 8 })] : [];
  return { camera: CAM, actors, overlays, caption: CAPTIONS[Math.min(s.phase, CAPTIONS.length - 1)] };
}
const view = (s: State, env: Env): SceneSpec => sceneOf(s, env);
const go = (p: number) => (s: State): State => ({ ...s, phase: p });

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
const s0 = (v: number): string => fmtSessions(v);
const m3 = (v: number): string => fmtFixed(v, 3);
const t2 = (v: number): string => fmtFixed(v, 2);
const sl = (v: number): string => fmtFixed(v, 1);

const weekSumFormula = (s: State, w: number): LiveFormula => {
  const days = s.total.slice(w * WEEK, w * WEEK + WEEK), expr: Array<string | FormulaTerm> = [];
  days.forEach((v, i) => { if (i > 0) expr.push('+'); expr.push(term(DOW_SHORT[i], v, s0(v), 'historia')); });
  return { result: term(`suma tygodnia ${w}`, s.f.a.weekly[w], s0(s.f.a.weekly[w]), 'suma'), expr };
};
const forecastFormula = (s: State, k: number): LiveFormula => {
  const a = s.f.a;
  return { result: term(`prognoza tygodnia ${a.fWeeks[k]}`, a.fc[k], s0(a.fc[k]), 'prognoza'),
    expr: [term('poziom w tygodniu 0', a.levelR, s0(a.levelR), 'trend'), '+', term('nachylenie', a.slopeR, sl(a.slopeR), 'trend'), '×', term('numer tygodnia', a.fWeeks[k], fmtInt(a.fWeeks[k]))] };
};
/** Podstawienie pod pierwiastek pasu dla k-tego tygodnia prognozy (liczby pośrednie z trzema miejscami). */
export function rootChain(a: Analysis, k: number): string {
  const dev = a.fWeeks[k] - a.meanWeek, frac = rnd(dev * dev / a.sxx, 3), inv = rnd(1 / a.n, 3);
  return `pierwiastek z (1 + ${fmtNum(inv, 3)} + ${fmtNum(dev, 1)}² / ${fmtInt(a.sxx)}) = pierwiastek z (1 + ${fmtNum(inv, 3)} + ${m3(frac)}) = pierwiastek z ${m3(1 + inv + frac)} = ${m3(a.root[k])}`;
}
const halfFormula = (s: State, k: number): LiveFormula => {
  const a = s.f.a;
  return { result: term(`połowa pasu, tydzień ${a.fWeeks[k]}`, a.half[k], s0(a.half[k]), 'pas'),
    expr: [term('t', a.t, t2(a.t)), '×', term('odchylenie reszt', a.sdR, s0(a.sdR)), '×', term(`pierwiastek z (1 + 1/${a.n} + (tydzień − ${fmtNum(a.meanWeek, 1)})² / ${fmtInt(a.sxx)})`, a.root[k], m3(a.root[k]))],
    note: 'Pierwiastek rośnie z odległością tygodnia od środka historii.' };
};

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_NAIVE = '14.22-p-naiwna', PREDICT_SUM = '14.22-p-pas-sumy';
const DEFAULT_STATE = setup(makeEnv(DEFAULT_SEED_X, {}));
const LAST = HORIZON - 1;
const predictNaive: PredictTask = {
  kind: 'predykcja', id: PREDICT_NAIVE, title: 'o ile zaniży naiwna',
  prompt: `Prognoza naiwna sezonowa powtarza ostatni tydzień historii (tydzień ${HIST_WEEKS - 1}) w każdym przyszłym tygodniu. **O ile zaniży ona tydzień ${HIST_WEEKS + LAST} wobec prognozy z prostej trendu?** Ustaw suwak.`,
  input: { type: 'slider', min: 0, max: 3000, step: 50, format: (v) => `${fmtInt(v)} sesji` },
  hints: ['Prosta trendu rośnie co tydzień, a naiwna stoi w miejscu.', `Od tygodnia ${HIST_WEEKS - 1} do tygodnia ${HIST_WEEKS + LAST} prosta rośnie przez ${fmtCount(HORIZON, 'tydzień', 'tygodnie', 'tygodni')}.`, `niedobór = prognoza trendu na ostatni tydzień − suma ostatniego tygodnia historii, czyli mniej więcej ${HORIZON} × nachylenie prostej.`],
  explanation: 'Naiwna prognoza nie widzi trendu, więc jej niedobór rośnie o jedno nachylenie na każdy tydzień horyzontu.',
  reveal: (answer, state) => {
    const a = (state as State).f.a, truth = a.short[LAST], verdict = naiveVerdict(Number(answer), truth, a.slopeR);
    const g = Number(answer);
    const comment = verdict === 'trafione' ? `Dobrze: ${fmtCount(HORIZON, 'tydzień', 'tygodnie', 'tygodni')} trendu, których naiwna nie widzi.`
      : Math.abs(g) < Math.abs(g - truth) ? 'Naiwna trzyma rytm, ale nie trend. Rytm znika w sumie tygodnia, a trend zostaje i z każdym tygodniem dokłada niedoboru.'
        : Math.abs(g - a.slopeR) < Math.abs(g - truth) ? `To jeden tydzień trendu. Do tygodnia ${HIST_WEEKS + LAST} naiwna zostaje w tyle przez ${fmtCount(HORIZON, 'tydzień', 'tygodnie', 'tygodni')}.`
          : 'Policz: prosta rośnie o nachylenie co tydzień, a naiwna stoi na sumie ostatniego tygodnia.';
    return { truthText: `${fmtInt(truth)} sesji`, verdict, comment };
  },
  samples: { correct: Math.round(DEFAULT_STATE.f.a.short[LAST] / 50) * 50, wrong: 0 },
};
const predictSum: PredictTask = {
  kind: 'predykcja', id: PREDICT_SUM, title: 'pas sumy serwerów',
  prompt: `Każdy z ${SERVERS} serwerów ma pas ${fmtHalf(A_SERVER_HALF)} sesji na tydzień, a szum serwerów jest niezależny. **Jaki pas ma suma Stacji?**`,
  input: { type: 'choice', options: [
    { id: 'suma', text: `${fmtHalf(A_SUM_OF_HALVES)} (suma pasów)` },
    { id: 'pierwiastek', text: fmtHalf(A_HALF_OF_SUM) },
    { id: 'jeden', text: `${fmtHalf(A_SERVER_HALF)} (jak jeden serwer)` },
  ] },
  hints: ['Odchylenia serwerów w tym samym tygodniu idą w różne strony.', 'Dodaje się [[wariancja|wariancje]] (kwadraty), nie same pasy.', `pas sumy = pierwiastek z (${SERVERS} × ${fmtInt(A_SERVER_HALF)}²)`],
  explanation: 'Niezależne odchylenia częściowo się znoszą, więc pas sumy rośnie jak pierwiastek z liczby serwerów, a nie jak ich liczba.',
  reveal: (answer) => {
    const ok = answer === 'pierwiastek';
    return { truthText: fmtHalf(A_HALF_OF_SUM), verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? `Tak: pierwiastek z (${SERVERS} × ${fmtInt(A_SERVER_HALF)}²) = ${fmtInt(A_HALF_OF_SUM)}.`
        : answer === 'suma' ? 'Suma pasów zakłada, że wszystkie serwery mylą się w tę samą stronę naraz. Przy niezależnym szumie to prawie się nie zdarza.'
          : 'Suma ma większy szum niż jeden serwer, bo zbiera szum sześciu serwerów. Rośnie tylko wolniej niż liczba serwerów.' };
  },
  samples: { correct: 'pierwiastek', wrong: 'suma' },
};

// ───────────────────────────── kroki ─────────────────────────────

const fcList = (s: State): string => fmtList(s.f.a.fc.map(s0));
const sumHalves = (s: State): number => s.f.a.half.reduce((x, y) => x + y, 0);
const avgServer = (s: State): number => rnd(s.f.a.fc[0] / SERVERS);
const meanHalf = (s: State): number => rnd(s.f.srv.half.reduce((x, y) => x + y, 0) / SERVERS);
const relServer = (s: State): number => s.f.srv.half.reduce((x, h, i) => x + h / s.f.srv.fc[i], 0) / SERVERS;

const steps: Array<Step<State>> = [
  {
    id: 'historia', title: `Historia: ${fmtCount(HIST_DAYS, 'dzień', 'dni', 'dni')}`,
    what: (s) => `Rysujemy ${fmtCount(HIST_DAYS, 'dzień', 'dni', 'dni')} sesji zsumowanych z ${SERVERS} serwerów. Tydzień 0 ma ${s0(s.f.a.weekly[0])} sesji, tydzień ${HIST_WEEKS - 1} — ${s0(s.f.a.weekly[HIST_WEEKS - 1])}. W każdym tygodniu dwa najwyższe dni to sobota i niedziela (pasy w tle).`,
    why: 'Zanim wybierzemy model, nazywamy [[rozkład szeregu na składniki|składniki szeregu]]. Jest [[trend]] (ruch rośnie) i [[rytm tygodniowy]] (weekend wyżej). Skoków ani przerw tu nie ma.',
    apply: go(1),
    animate: { duration: 2, lead: 'Wpuszczamy dni na wykres, jeden po drugim.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(next, env, { shown: HIST_DAYS * ease(t) })) },
  },
  {
    id: 'tygodnie', title: 'Sumy tygodniowe',
    what: (s) => `Każde siedem dni (poniedziałek–niedziela) zlewamy w jedną kropkę: suma tygodnia = suma 7 dni. Na dole jest ${fmtCount(HIST_WEEKS, 'suma', 'sumy', 'sum')}, od ${s0(Math.min(...s.f.a.weekly))} do ${s0(Math.max(...s.f.a.weekly))} sesji. Rytm znika, bo w każdej sumie jest dokładnie jedna sobota i jedna niedziela ([[pełny tydzień]]). Zostaje prawie prosta linia.`,
    why: `Najprostszy sposób na rytm to liczyć na poziomie, na którym go nie ma. Plan na miesiąc i tak potrzebuje tygodni. Do dni wrócimy w kroku ${stepNo('dni')}.`,
    formulas: (s) => [weekSumFormula(s, HIST_WEEKS - 1)],
    apply: go(2),
    animate: { duration: 2.5, lead: 'Siedem kropek każdego tygodnia zjeżdża w jedną.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(next, env, { merge: t })) },
  },
  {
    id: 'trend', title: 'Trend: prosta przez sumy',
    what: (s) => {
      const a = s.f.a;
      return `Przez ${fmtCount(a.n, 'sumę', 'sumy', 'sum')} prowadzimy [[prosta regresji|prostą regresji]]: nachylenie = suma ((tydzień − ${fmtFixed(a.meanWeek, 1)}) × (suma − średnia sum)) / suma (tydzień − ${fmtFixed(a.meanWeek, 1)})² ≈ ${sl(a.slopeR)} sesji na tydzień, a poziom w tygodniu 0 ≈ ${s0(a.levelR)}. Prognoza: suma tygodnia ${a.fWeeks[0]} = ${s0(a.levelR)} + ${sl(a.slopeR)} × ${a.fWeeks[0]} = ${s0(a.fc[0])}, dalej ${fmtList(a.fc.slice(1).map(s0))}.`;
    },
    why: `Prosta przedłużona poza dane to ekstrapolacja (lekcja 14.8). Wolno ją robić na krótki horyzont i tylko wtedy, gdy historia jest długa i spokojna. Tu mamy ${fmtCount(HIST_WEEKS, 'tydzień', 'tygodnie', 'tygodni')} bez skoków, a prognozujemy ${fmtCount(HORIZON, 'tydzień', 'tygodnie', 'tygodni')}.`,
    formulas: (s) => [forecastFormula(s, 0)],
    apply: go(3),
  },
  {
    id: 'pas', title: 'Pas tygodnia',
    what: (s) => {
      const a = s.f.a;
      return `połowa pasu = t × odchylenie reszt × pierwiastek z (1 + 1/${a.n} + (tydzień − ${fmtFixed(a.meanWeek, 1)})² / ${fmtInt(a.sxx)}). To [[przedział predykcji]] z regresji: [[odchylenie reszt]] wokół prostej wynosi ${s0(a.sdR)} sesji, a t dla ${a.df} stopni swobody to ${t2(a.t)}. Tu ${fmtNum(a.meanWeek, 1)} to średni tydzień historii, a ${fmtInt(a.sxx)} = suma (tydzień − ${fmtNum(a.meanWeek, 1)})² po ${fmtCountCase(a.n, 'tygodniu', 'tygodniach')}, ten sam mianownik co w nachyleniu z kroku 3. Dla tygodnia ${a.fWeeks[0]}: ${rootChain(a, 0)}, więc połowa pasu = ${t2(a.t)} × ${s0(a.sdR)} × ${m3(a.root[0])} = ${s0(a.half[0])}. Dla tygodnia ${a.fWeeks[LAST]}: ${rootChain(a, LAST)}, więc połowa pasu = ${t2(a.t)} × ${s0(a.sdR)} × ${m3(a.root[LAST])} = ${s0(a.half[LAST])}.`;
    },
    why: (s) => `Pas jest szerszy niż ${t2(s.f.a.t)} × ${s0(s.f.a.sdR)} = ${s0(rnd(s.f.a.t * s.f.a.sdR))} sesji w każdą stronę, bo dolicza niepewność samej prostej. Ta rośnie z odległością od środka historii. Zakup serwerów robi się na górny koniec pasu, nie na samą prognozę.`,
    formulas: (s) => [halfFormula(s, 0), halfFormula(s, LAST)],
    apply: go(4),
    animate: { duration: 1.5, lead: 'Wąsy pasu rosną od prognozy w górę i w dół.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf(next, env, { whiskers: ease(t) })) },
  },
  {
    id: 'naiwna', title: 'Model prosty kontra trend', predict: predictNaive, controls: ['naiwna'],
    what: (s) => {
      const a = s.f.a;
      return `Przełącznik pokazuje [[prognoza naiwna sezonowa|prognozę naiwną sezonową]] z lekcji 10.5: każdy przyszły tydzień = ostatni tydzień historii = ${s0(a.naive)} sesji. Niedobór w tygodniu ${a.fWeeks[LAST]} = ${s0(a.fc[LAST])} − ${s0(a.naive)} = ${s0(a.short[LAST])}. Różnice prognoza trendu − naiwna w tygodniach ${a.fWeeks[0]}–${a.fWeeks[LAST]}: ${fmtList(a.short.map((v) => fmtSigned(v, 0)))}.`;
    },
    why: (s) => `Model prosty jest dobry, gdy szereg nie ma struktury, której ten model nie widzi. Tu jest trend, więc naiwna prognoza z każdym tygodniem bardziej zostaje w tyle, za każdym razem o nachylenie prostej (${sl(s.f.a.slopeR)} sesji).`,
    formulas: (s) => [{ result: term(`niedobór, tydzień ${s.f.a.fWeeks[LAST]}`, s.f.a.short[LAST], s0(s.f.a.short[LAST]), 'naiwna'),
      expr: [term('prognoza trendu', s.f.a.fc[LAST], s0(s.f.a.fc[LAST]), 'prognoza'), '−', term('naiwna', s.f.a.naive, s0(s.f.a.naive), 'naiwna')] }],
    apply: go(5),
  },
  {
    id: 'dni', title: 'Z tygodni na dni', controls: ['hw'],
    what: (s) => {
      const a = s.f.a, r = s.f.hwRel, pct = fmtPct(Math.abs(r), 1);
      const hw = pct === fmtPct(0, 1) ? 'prawie tyle samo, co nasz model' : `o ${pct} ${r > 0 ? 'więcej' : 'mniej'} niż nasz model (${s0(a.sumFc)})`;
      return `mnożnik dnia = średnia z (wartość dnia / średnia dnia w jego tygodniu), policzona ze wszystkich ${fmtCount(a.n, 'tygodnia', 'tygodni', 'tygodni')}. To [[mnożnik dnia tygodnia]] (seasonal index): ${a.mult.map((m, i) => `${DOW_SHORT[i]} ${m3(m)}`).join(', ')}. prognoza soboty = prognoza tygodnia / 7 × mnożnik soboty = ${s0(a.fc[0])} / 7 × ${m3(a.mult[SAT])} = ${s0(a.sat)}. Przełącznik „Holt–Winters” pokazuje model złożony: [[wygładzanie wykładnicze z rytmem]] z parametrami dobranymi z siatki. Na ${fmtCount(HORIZON, 'tydzień', 'tygodnie', 'tygodni')} daje razem ${s0(s.f.hwSum)} sesji, ${hw}.`;
    },
    why: 'To [[rozkład multiplikatywny]] z lekcji 10.1: rytm działa jako „razy mnożnik”, więc różnica weekend − dzień roboczy rośnie razem z ruchem. Do planowania szczytu (lekcja 14.24) potrzeba dni, a nie tygodni. Model złożony daje tu podobne liczby, a prosty da się sprawdzić ręcznie. Który prognozuje lepiej, rozstrzygnie dopiero ocena na historii (lekcja 14.23).',
    formulas: (s) => [{ result: term(`prognoza soboty, tydzień ${s.f.a.fWeeks[0]}`, s.f.a.sat, s0(s.f.a.sat), 'prognoza'),
      expr: [term('prognoza tygodnia', s.f.a.fc[0], s0(s.f.a.fc[0]), 'prognoza'), '/', '7', '×', term('mnożnik soboty', s.f.a.mult[SAT], m3(s.f.a.mult[SAT]))] }],
    apply: go(6),
  },
  {
    id: 'serwery', title: 'Serwery i pas sumy', predict: predictSum,
    what: (s) => {
      const v = s.f.srv, a = s.f.a;
      return `Tę samą prostą liczymy dla każdego serwera osobno (dół). Prognoza Stacji na tydzień ${a.fWeeks[0]} to ${s0(a.fc[0])}, więc serwer o przeciętnym udziale ma ${s0(a.fc[0])} / ${SERVERS} = ${s0(avgServer(s))} sesji. Pasy serwerów: ${fmtList(v.half.map(fmtHalf))}, przeciętnie ${fmtPct(relServer(s), 1)} prognozy serwera wobec ${fmtPct(a.half[0] / a.fc[0], 1)} dla Stacji. suma pasów = ${v.half.map(s0).join(' + ')} = ${s0(v.sumOfHalves)}. pas sumy = pierwiastek z (suma kwadratów pasów) = ${s0(v.halfOfSum)}. Pas policzony wprost z sumy Stacji (krok ${stepNo('pas')}): ${fmtHalf(a.half[0])}. To [[prognoza hierarchiczna]] (hierarchical forecasting): prognozy części i całości mają się sumować, a pasy liczy się dla każdego poziomu osobno.`;
    },
    why: (s) => `Szum serwerów jest niezależny, więc ich odchylenia w jednym tygodniu częściowo się znoszą. Suma pasów jest ${krotnie(s.f.srv.sumOfHalves / s.f.srv.halfOfSum)} większa od pasa sumy. Kto planuje całą Stację z sumy pasów serwerów, kupuje za dużo.`,
    formulas: (s) => {
      const v = s.f.srv, plus: Array<string | FormulaTerm> = [], sq: Array<string | FormulaTerm> = ['pierwiastek z ('];
      v.half.forEach((h, i) => { if (i > 0) { plus.push('+'); sq.push('+'); } plus.push(term(`serwer ${i + 1}`, h, s0(h), 'suma-pasow')); sq.push(term(`serwer ${i + 1} do kwadratu`, h, `${s0(h)}²`, 'pas-sumy')); });
      sq.push(')');
      return [{ result: term('suma pasów', v.sumOfHalves, s0(v.sumOfHalves), 'suma-pasow'), expr: plus },
        { result: term('pas sumy', v.halfOfSum, s0(v.halfOfSum), 'pas-sumy'), expr: sq, note: 'Kwadraty pasów (wariancje) się dodają; pierwiastek wraca do sesji.' }];
    },
    apply: go(7),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const a = s.f.a;
      return `Tygodnie ${a.fWeeks[0]}–${a.fWeeks[LAST]}: ${fcList(s)} sesji, z pasami od ${fmtHalf(a.half[0])} do ${fmtHalf(a.half[LAST])}. Razem: ${a.fc.map(s0).join(' + ')} = ${s0(a.sumFc)} sesji. Pas sumy czterech tygodni = ${t2(a.t)} × ${s0(a.sdR)} × ${m3(a.sumRoot)} = ${s0(a.sumHalf)}, gdzie ${m3(a.sumRoot)} to pierwiastek z (${HORIZON} + ${HORIZON * HORIZON}/${a.n} + ${fmtInt(a.sumDev)}² / ${fmtInt(a.sxx)}). Suma czterech pasów dałaby ${s0(sumHalves(s))}. Sobota tygodnia ${a.fWeeks[0]}: ${s0(a.sat)} sesji. Serwer o przeciętnym udziale: ${s0(avgServer(s))} sesji w tygodniu, pas przeciętnie ${fmtHalf(meanHalf(s))}.`;
    },
    why: 'Pas miesiąca to nie suma pasów tygodni, a pas Stacji to nie suma pasów serwerów: przypadkowe odchylenia się znoszą, a wspólny błąd nachylenia nie. Te liczby idą do planu pojemności (lekcja 14.24), a ich jakość sprawdzimy na historii (lekcja 14.23).',
    formulas: (s) => {
      const a = s.f.a, expr: Array<string | FormulaTerm> = [];
      a.fc.forEach((v, i) => { if (i > 0) expr.push('+'); expr.push(term(`tydzień ${a.fWeeks[i]}`, v, s0(v), 'prognoza')); });
      return [{ result: term('razem 4 tygodnie', a.sumFc, s0(a.sumFc), 'prognoza'), expr },
        { result: term('pas sumy 4 tygodni', a.sumHalf, s0(a.sumHalf), 'pas'), expr: [term('t', a.t, t2(a.t)), '×', term('odchylenie reszt', a.sdR, s0(a.sdR)), '×', term('pierwiastek dla sumy tygodni', a.sumRoot, m3(a.sumRoot))] }];
    },
    apply: go(8),
  },
];

const lesson: Lesson<State> = {
  id: '14.22', title: `Ile sesji będzie w Stacji przez następne ${HORIZON} tygodnie — i na każdym serwerze?`, part: 14, level: 'rdzeń', requires: ['10.5', '10.1', '9.3'],
  defaultSeed: DEFAULT_SEED_X,
  question: `Zespół infrastruktury planuje serwery i budżet na miesiąc. Mamy **${fmtCount(HIST_WEEKS, 'tydzień', 'tygodnie', 'tygodni')}** (${fmtCount(HIST_DAYS, 'dzień', 'dni', 'dni')}) dziennej liczby sesji z **${SERVERS} serwerów** Stacji. Ruch rośnie, a w weekend jest go wyraźnie więcej. Ile sesji będzie w każdym z następnych **${HORIZON} tygodni**, ile w sobotę pierwszego z nich i ile na pojedynczym serwerze? Prognozy mają mieć pasy, bo zakupy robi się z zapasem.`,
  params: [
    { id: 'naiwna', label: 'Prognoza naiwna sezonowa', kind: 'toggle', default: true, help: 'Każdy przyszły tydzień = ostatni tydzień historii.' },
    { id: 'hw', label: 'Model złożony: Holt–Winters', kind: 'toggle', default: false, help: 'Wygładzanie wykładnicze z rytmem, parametry z siatki.' },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
