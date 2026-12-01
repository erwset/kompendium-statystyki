/**
 * 14.25 — pułapki: „testy z raportów” (efekt szuflady: stała tabela tylko z istotnych testów, symulacja szuflady, wykres lejkowy)
 * i „połączony przedział mówi, co da następny build” (pokrycie przedziału efektu i przedziału dla następnego testu).
 * Oba pokazy są płaskie, w niższym obszarze.
 */
import { fmtCount, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  ALPHA, BASE, EMPTY_DRAWER_ACC, INFLATION, K, NEW_BUILDS, NEXT_BUILD, REPS_DRAWER, S_T1, S_T1_REPEAT, S_T2, S_T2_REPEAT, SIG_IDX, SUB, TESTS, WORLD_MEAN, WORLD_TAU, Z95,
  analyze, drawArchive, drawCoverage, drawerChunk, drawerWorld, eggerIntercept, DRAWER, type Analysis, type Archive, type Coverage, type DrawerAcc, type DrawerWorld,
} from './model';
import {
  F_SMALL, FN_SMALL, f2, fI2, fe, forestScene, funnelScene, coverageScene, range2, rowLayout,
  type FBar, type FDiamond, type FRow, type FunnelPoint,
} from './scene';

const LABELS = TESTS.map((t) => `${t.label} · ${fmtInt(t.n)}`);
const cap = (w: number, lay: number, mode: 'flat' | 'weights', wmax: number): number => (mode === 'flat' ? Math.min(0.3, lay * 0.8) : Math.max(0.14, Math.min(0.7, lay * 0.8) * Math.sqrt(w / wmax)));

// ───────────────────────────── pułapka 1: testy z raportów ─────────────────────────────

export interface T1State { only: boolean; world: DrawerWorld; acc: DrawerAcc }

function tableView(d: T1State): SceneSpec {
  const a = BASE, lay = rowLayout(F_SMALL, K), inc = a.sig.map((s) => !d.only || s), used = d.only ? SUB : BASE;
  const wmax = Math.max(...a.weights), idxUsed = inc.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  const rows: FRow[] = TESTS.map((t, i) => {
    const lo = t.effect - Z95 * t.se, hi = t.effect + Z95 * t.se, j = idxUsed.indexOf(i);
    return { key: t.id, slot: i, label: LABELS[i], effect: t.effect, lo, hi, color: inc[i] ? 'blue' : 'muted', opacity: inc[i] ? 1 : 0.45, size: inc[i] ? cap(used.weights[j], lay.pitch, 'weights', Math.max(...used.weights)) : cap(a.weights[i], lay.pitch, 'flat', wmax), info: `${t.label}: ${fe(t.effect)} min (przedział ${range2(lo, hi)})${inc[i] ? '' : ', pominięty w raporcie'}` };
  });
  const diamonds: FDiamond[] = [{ key: 'fixed', slot: K, y: lay.extraY[0], label: d.only ? 'tylko istotne' : 'wszystkie testy', est: used.fixed.est, lo: used.fixed.lower, hi: used.fixed.upper, color: 'orange', valueText: f2(used.fixed.est), tag: 'efekt-staly', info: `efekt stały: ${f2(used.fixed.est)} min (przedział ${range2(used.fixed.lower, used.fixed.upper)})` }];
  if (d.only) diamonds.push({ key: 'ghost', slot: K, y: lay.extraY[1], label: 'wszystkie testy', est: BASE.fixed.est, lo: BASE.fixed.lower, hi: BASE.fixed.upper, color: 'muted', dashed: true, valueText: f2(BASE.fixed.est), info: `wszystkie testy: ${f2(BASE.fixed.est)} min` });
  return forestScene({
    frame: F_SMALL, pitch: lay.pitch, rows, diamonds,
    caption: d.only ? 'Szare wiersze pominięto. Pomarańczowy romb liczy się tylko z testów istotnych, szary przerywany to wynik ze wszystkich.' : 'Romb to efekt stały ze wszystkich testów z tabeli.',
  });
}

function funnelView(d: T1State, env: Env): SceneSpec {
  const w = d.world, truth = Boolean(env.params.prawda);
  const points: FunnelPoint[] = w.effects.map((e, i) => ({ key: `t${i}`, effect: e, se: w.ses[i], color: w.published[i] ? 'blue' : 'muted', opacity: w.published[i] ? 1 : 0.55, info: `test ${i + 1}: ${fe(e)} min, błąd ${f2(w.ses[i])}${w.published[i] ? '' : ', nie trafił do raportu'}` }));
  const marks = [
    { key: 'wszystkie', value: w.all, color: 'orangeSoft' as const, text: `efekt ze wszystkich testów ${f2(w.all)}`, tag: 'wszystkie' },
    ...(w.pub !== null ? [{ key: 'raport', value: w.pub, color: 'orange' as const, text: `efekt z testów w raporcie ${f2(w.pub)}`, tag: 'raport' }] : []),
    ...(truth ? [{ key: 'prawda', value: DRAWER.trueEffect, color: 'accent' as const, dashed: true, text: `prawdziwy efekt ${f2(DRAWER.trueEffect)}`, tag: 'prawda' }] : []),
  ];
  return funnelScene({
    frame: FN_SMALL, points, center: w.all, marks,
    caption: 'Niebieskie kropki: testy w raporcie, szare: pominięte. Przerywane linie: rozrzut samego szumu wokół efektu ze wszystkich testów.',
  });
}

/** Średnie z powtórzeń symulacji szuflady: widoczne w obu widokach, bo przycisk działa w obu. */
function accReadouts(acc: DrawerAcc): Readout[] {
  if (acc.done === 0) return [{ label: 'powtórzenia', text: `przycisk „Powtórz ${fmtInt(REPS_DRAWER)} razy” policzy średnie z całych symulacji szuflady` }];
  const n = fmtCount(acc.done, 'powtórzenia', 'powtórzeń', 'powtórzeń');
  return [
    { label: `średni efekt ze wszystkich testów symulacji (z ${n})`, text: `${f2(acc.sumAll / acc.done)} min`, value: acc.sumAll / acc.done },
    { label: `średni efekt z testów w raporcie (z ${n})`, text: acc.withPub > 0 ? `${f2(acc.sumPub / acc.withPub)} min` : 'żaden test nie trafił do raportu', value: acc.withPub > 0 ? acc.sumPub / acc.withPub : undefined, strong: true },
    { label: 'testów w raporcie średnio', text: `${fmtNum(Math.round((acc.sumCount / acc.done) * 10) / 10, 1)} z ${fmtInt(DRAWER.studies)}` },
  ];
}

function t1Readouts(d: T1State, env: Env): Readout[] {
  const out: Readout[] = [];
  if (env.params.widok === 'lejek') {
    const w = d.world, pubE = w.effects.filter((_, i) => w.published[i]), pubS = w.ses.filter((_, i) => w.published[i]), eg = eggerIntercept(pubE, pubS);
    out.push(
      { label: 'prawdziwy efekt', text: `${f2(DRAWER.trueEffect)} min`, value: DRAWER.trueEffect },
      { label: 'efekt ze wszystkich testów (to losowanie)', text: `${f2(w.all)} min`, value: w.all },
      { label: 'efekt z testów w raporcie (to losowanie)', text: w.pub === null ? 'żaden test nie trafił do raportu' : `${f2(w.pub)} min`, value: w.pub ?? undefined, strong: true },
      { label: 'testów w raporcie', text: `${fmtInt(w.count)} z ${fmtInt(w.total)}` },
      { label: 'asymetria lejka (testy w raporcie)', text: eg ? `${f2(eg.intercept)}` : 'wymaga co najmniej trzech testów o różnych błędach', value: eg?.intercept },
    );
    out.push(...accReadouts(d.acc));
    return out;
  }
  const u: Analysis = d.only ? SUB : BASE;
  out.push(
    { label: d.only ? 'efekt stały (tylko testy istotne)' : 'efekt stały (wszystkie testy)', text: `${f2(u.fixed.est)} min (przedział ${range2(u.fixed.lower, u.fixed.upper)})`, value: u.fixed.est, tag: 'efekt-staly', strong: true },
    { label: 'I²', text: fI2(u.iSq), value: u.iSq },
    { label: 'testów w analizie', text: `${fmtInt(u.k)} z ${fmtInt(K)}`, value: u.k },
  );
  if (d.only) out.push({ label: 'ile razy więcej niż ze wszystkich testów', text: krotnie(INFLATION, 1), value: INFLATION });
  if (d.acc.done > 0) out.push(...accReadouts(d.acc));
  return out;
}

const T1_SLOW = REPS_DRAWER / 50;
export const drawerDemo: Demo<T1State> = {
  params: [
    { id: 'widok', label: 'Widok', help: 'Stała tabela sześciu testów (wykres lasu) albo symulacja szuflady (wykres lejkowy).', kind: 'choice', default: 'las', options: [{ value: 'las', label: 'stała tabela (wykres lasu)' }, { value: 'lejek', label: 'symulacja szuflady (wykres lejkowy)' }] },
    { id: 'tylko', label: 'Tylko testy istotne', help: `W widoku tabeli: łączymy tylko testy z p poniżej ${fmtNum(ALPHA)}.`, kind: 'toggle', default: false },
    { id: 'prawda', label: 'Pokaż prawdę', help: 'W widoku lejkowym: linia prawdziwego efektu.', kind: 'toggle', default: false },
  ],
  init: (env) => ({ only: Boolean(env.params.tylko), world: drawerWorld({}, env.rng(S_T1)), acc: EMPTY_DRAWER_ACC }),
  view: (d, env) => (env.params.widok === 'lejek' ? funnelView(d, env) : tableView(d)),
  readouts: t1Readouts,
  actions: [{
    id: 'powtorz', label: `Powtórz ${fmtInt(REPS_DRAWER)} razy`, progress: (d) => Math.min(1, d.acc.done / REPS_DRAWER),
    *run(d, env) {
      const rng = env.rng(S_T1_REPEAT * 1000 + Math.floor(d.acc.done / REPS_DRAWER));
      let acc = EMPTY_DRAWER_ACC;
      for (let i = 0; i < T1_SLOW; i++) {
        acc = drawerChunk(acc, 50, rng, {});
        yield { ...d, acc };
      }
      return { ...d, acc };
    },
  }],
  intro: `Dwa widoki. Tabela: sześć testów z kroków; przełącznik „Tylko testy istotne” zostawia te, które wyszły z p poniżej ${fmtNum(ALPHA)}. Symulacja szuflady: ${fmtInt(DRAWER.studies)} testów z tym samym prawdziwym efektem ${f2(DRAWER.trueEffect)}, do raportu trafiają głównie istotne z efektem dodatnim. Przełącz „Widok” na „symulacja szuflady” i naciśnij „Powtórz ${fmtInt(REPS_DRAWER)} razy”, żeby zobaczyć średnie.`,
};

// ───────────────────────────── pułapka 2: co da następny build ─────────────────────────────

export interface T2State { tau: number; arch: Archive; reps: Coverage | null }
const CHUNKS = 4;

function t2Forest(d: T2State, env: Env): SceneSpec {
  const a = analyze(d.arch.effects, d.arch.ses), lay = rowLayout(F_SMALL, K), truth = Boolean(env.params.prawda), wmax = Math.max(...a.reWeights);
  const rows: FRow[] = d.arch.effects.map((e, i) => {
    const se = d.arch.ses[i], lo = e - Z95 * se, hi = e + Z95 * se;
    return { key: `t${i}`, slot: i, label: `build 1.${i + 1} · ${fmtInt(d.arch.ns[i])}`, effect: e, lo, hi, color: 'blue', size: cap(a.reWeights[i], lay.pitch, 'weights', wmax), truth: truth ? d.arch.truths[i] : undefined, info: `build 1.${i + 1}: ${fe(e)} min (przedział ${range2(lo, hi)})` };
  });
  const diamonds: FDiamond[] = [{ key: 'random', slot: K, y: lay.extraY[0], label: 'efekty losowe', est: a.random.est, lo: a.random.lower, hi: a.random.upper, color: 'orange', valueText: f2(a.random.est), tag: 'efekt-losowy', info: `efekty losowe: ${f2(a.random.est)} min (przedział ${range2(a.random.lower, a.random.upper)})` }];
  const bar: FBar = { slot: K, y: lay.extraY[1], label: 'następny build', est: a.random.est, lo: a.predLower, hi: a.predUpper, valueText: range2(a.predLower, a.predUpper), info: `przedział dla następnego testu: ${range2(a.predLower, a.predUpper)} min` };
  return forestScene({
    frame: F_SMALL, pitch: lay.pitch, rows, diamonds, bar, trueMean: truth ? { value: WORLD_MEAN, label: `prawdziwa średnia ${f2(WORLD_MEAN)}` } : undefined,
    caption: 'Pomarańczowy romb: przedział efektu. Pomarańczowa belka pod nim: przedział dla następnego testu. Naciśnij „Nowy build ' + fmtInt(NEW_BUILDS) + ' razy”.',
  });
}

function t2Readouts(d: T2State, env: Env): Readout[] {
  const a = analyze(d.arch.effects, d.arch.ses), out: Readout[] = [
    { label: 'efekty losowe (to losowanie)', text: `${f2(a.random.est)} min (przedział ${range2(a.random.lower, a.random.upper)})`, value: a.random.est, tag: 'efekt-losowy', strong: true },
    { label: 'przedział dla następnego testu (to losowanie)', text: `${range2(a.predLower, a.predUpper)} min` },
    { label: 'τ oszacowane z sześciu testów', text: `${f2(a.tau)} min`, value: a.tau },
  ];
  if (env.params.prawda) out.push({ label: 'prawdziwa średnia i τ', text: `${f2(WORLD_MEAN)} min, τ = ${f2(d.tau)} min` });
  if (d.reps) {
    const n = d.reps.pi.length, r = d.reps;
    out.push(
      { label: `nowe buildy w przedziale dla następnego testu (z ${fmtInt(n)})`, text: fmtPct(r.inPi / n, 0), value: r.inPi / n, strong: true },
      { label: `nowe buildy w przedziale efektu (z ${fmtInt(n)})`, text: fmtPct(r.inCi / n, 0), value: r.inCi / n, strong: true },
    );
  } else out.push({ label: 'nowe buildy', text: `przycisk „Nowy build ${fmtInt(NEW_BUILDS)} razy” sprawdzi oba przedziały` });
  return out;
}

export const nextBuildDemo: Demo<T2State> = {
  params: [
    { id: 'tau', label: 'τ: rozrzut prawdziwych efektów', kind: 'slider', default: WORLD_TAU, min: 0, max: 1.5, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'prawda', label: 'Pokaż prawdę', help: 'Krótka kreska w każdym wierszu: prawdziwy efekt buildu; linia: prawdziwa średnia.', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const tau = Number(env.params.tau);
    return { tau, arch: drawArchive({ tests: K, meanEffect: WORLD_MEAN, tau }, env.rng(S_T2)), reps: null };
  },
  view: (d, env) => (d.reps ? coverageScene(d.reps, 'Każda kropka to jeden nowy build: położenie jego prawdziwego efektu względem przedziału (−1 dolny koniec, +1 górny). Wyróżnione kropki leżą poza przedziałem.') : t2Forest(d, env)),
  readouts: t2Readouts,
  actions: [{
    id: 'nowy', label: `Nowy build ${fmtInt(NEW_BUILDS)} razy`, progress: (d) => (d.reps ? d.reps.pi.length / NEW_BUILDS : 0),
    *run(d, env) {
      const rng = env.rng(S_T2_REPEAT * 1000 + (d.reps ? d.reps.pi.length : 0));
      let pi: number[] = [], ci: number[] = [], inPi = 0, inCi = 0;
      for (let c = 0; c < CHUNKS; c++) {
        const part = drawCoverage(d.tau, rng, NEW_BUILDS / CHUNKS);
        pi = [...pi, ...part.pi]; ci = [...ci, ...part.ci]; inPi += part.inPi; inCi += part.inCi;
        yield { ...d, reps: { pi, ci, inPi, inCi } };
      }
      return { ...d, reps: { pi, ci, inPi, inCi } };
    },
  }],
  intro: `Pokazane jest jedno archiwum sześciu testów z przedziałem efektu i przedziałem dla następnego testu. Włącz „Pokaż prawdę”, a potem naciśnij „Nowy build ${fmtInt(NEW_BUILDS)} razy”: ${fmtInt(NEW_BUILDS)} razy losujemy nowe archiwum i nowy build, a potem sprawdzamy, czy prawdziwy efekt nowego buildu mieści się w każdym z dwóch przedziałów.`,
};

export const traps: Trap[] = [
  {
    id: '14.25-t1', title: 'Testy z raportów',
    claim: '„Do metaanalizy bierzemy testy z raportów: tam są te, które wyszły.”',
    body: `Kusi, bo raporty są pod ręką i „czyste”. Ale jeśli raportuje się głównie testy istotne, do łączenia trafiają szczęśliwe wyniki. Łączny efekt jest zawyżony, a niespójność ukryta, bo przetrwały tylko wyniki z jednej strony. Nazywamy to [[efekt szuflady|efektem szuflady]] (file-drawer effect): nieudane testy leżą w szufladzie. Dlatego do archiwum wpisujemy każdy test, także nieistotny. Ten sam mechanizm działa wśród segmentów w lekcji 14.20 ([[klątwa zwycięzcy]]).`,
    watch: `W widoku tabeli włącz „Tylko testy istotne”: efekt stały skacze z ${f2(BASE.fixed.est)} do ${f2(SUB.fixed.est)}, a I² spada z ${fI2(BASE.iSq)} do ${fI2(SUB.iSq)}, czyli raport podaje ${krotnie(INFLATION, 1)} za dużo i nie widać niespójności (${verbFor(SIG_IDX.length, 'zostaje', 'zostają', 'zostaje')} ${fmtCount(SIG_IDX.length, 'test', 'testy', 'testów')}). `
      + `Przełącz widok na symulację szuflady (prawdziwy efekt ${f2(DRAWER.trueEffect)} we wszystkich testach) i naciśnij „Powtórz ${fmtInt(REPS_DRAWER)} razy”: średni efekt z testów w raporcie jest wyraźnie wyższy niż prawdziwy, a niebieskie kropki leżą głównie po prawej stronie lejka (włącz „Pokaż prawdę”).`,
    demo: drawerDemo,
    fix: { lessonId: '14.20', text: 'Klątwa zwycięzcy' },
  },
  {
    id: '14.25-t2', title: 'Co da następny build',
    claim: `„Połączony przedział od ${f2(BASE.random.lower)} do ${f2(BASE.random.upper)} mówi, że w buildzie ${NEXT_BUILD} zysk będzie co najmniej ${f2(BASE.random.lower)}.”`,
    body: 'Kusi, bo przedział wygląda na „pewny”. Ale przedział efektu mówi o średniej w rodzinie buildów. Pojedynczy build ma własny prawdziwy efekt, rozrzucony wokół średniej o τ, więc ten efekt może wypaść także poniżej dolnego końca tego przedziału. Do przewidywania jednego następnego testu służy szerszy przedział dla następnego testu.',
    watch: `Zostaw domyślne τ, włącz „Pokaż prawdę” i naciśnij „Nowy build ${fmtInt(NEW_BUILDS)} razy”. W przedziale dla następnego testu mieści się około dziewięciu na dziesięć prawdziwych efektów nowych buildów (trochę mniej niż 95%, bo τ z sześciu testów bywa niedoszacowane), a w przedziale efektu tylko około dwóch trzecich. Ustaw τ na 0: wtedy wszystkie buildy mają ten sam efekt i różnica się zmniejsza.`,
    demo: nextBuildDemo,
    fix: { lessonId: '6.14', text: 'Przedział predykcji' },
  },
];
