/**
 * 14.9 — Ranking małych grup i ściąganie do średniej (rdzeń, scena płaska).
 */
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ANCHOR, BIG, DEFAULT_SEED_X, G, MEAN, MORE, N_MAX, N_MIN, PRIOR_FAIL, PRIOR_OK, PRIOR_STRENGTH, SIX, SMALL, TABLE, TABLE_CI, TINY, TOP, TRUE_SD, VAR_D,
  drawWorld, funnelHalf, others, hasTie, outside, placeOf, rankOrder, rates, rmse, round, shrunk, spread, stepNo, tableRows, topChances, weight,
  type World,
} from './model';
import { STEP_DOMAIN, fm, fr, fw, logAxis, meanLabel, mixDot, plotScene, rankAxis, sixTable, topTable, xLog, xRank, type Dot } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; w: World }
export const PARAM_S = 'sila';
export const PREDICT_MORE = '14.9-p-wiecej';
export const PREDICT_PLACE = '14.9-p-miejsce';

const xOf = xLog(STEP_DOMAIN);
const fv = (v: number): string => fmtFixed(v, VAR_D);
const podejsc = (n: number): string => fmtCount(n, 'podejście', 'podejścia', 'podejść');
const przyPodejsciach = (n: number): string => fmtCountCase(n, 'podejściu', 'podejściach');
const porazek = (k: number): string => fmtCount(k, 'porażka', 'porażki', 'porażek');
/** Siła używana w obrazie: suwak w krokach 6–7, potem stała 100 z kroku 5. */
const strengthAt = (phase: number, env: Env): number => (phase === 6 || phase === 7 ? Number(env.params[PARAM_S]) : PRIOR_STRENGTH);

// ── dane pochodne ──
const rawOf = (w: World): number[] => rates(w.k, w.n);
const orderOf = (w: World): number[] => rankOrder(rawOf(w), w.n);
const rates10 = (w: World): number[] => w.k10.map((k, i) => k / (MORE * w.n[i]));
const winner = (w: World): number => orderOf(w)[0];
const sixSorted = (s: number) => [...tableRows(s)].sort((a, b) => b.sh - a.sh || a.n - b.n);

// ── kulki ──
const info = (w: World, i: number, k: number, n: number): string => `${w.names[i]}: ${porazek(k)} na ${podejsc(n)} (${fr(k / n)})`;
const letter = (i: number, w: World): string | undefined => (i < SIX ? w.names[i] : undefined);
function rankDots(w: World, highlight: boolean): Dot[] {
  const order = orderOf(w), raw = rawOf(w);
  return order.map((i, r) => ({ key: `w${i}`, x: xRank(r, G), y: raw[i], color: highlight && r < TOP ? 'orange' : 'blue', glow: highlight && r === 0, info: info(w, i, w.k[i], w.n[i]) }));
}
function funnelDots(w: World): Dot[] {
  const raw = rawOf(w);
  return raw.map((r, i) => ({ key: `w${i}`, x: xOf(w.n[i]), y: r, color: outside(r, w.n[i]) ? 'orange' : 'blue', label: letter(i, w), info: info(w, i, w.k[i], w.n[i]) }));
}
function moreDots(w: World): Dot[] {
  const r10 = rates10(w), win = winner(w), raw = rawOf(w);
  return r10.map((r, i) => ({
    key: `w${i}`, x: xOf(MORE * w.n[i]), y: r, color: outside(r, MORE * w.n[i]) ? 'orange' : 'blue', glow: i === win, label: letter(i, w),
    ghost: { x: xOf(w.n[i]), y: raw[i] }, info: info(w, i, w.k10[i], MORE * w.n[i]),
  }));
}
/** Kulki po ściągnięciu: `who` — które są już ściągnięte (reszta stoi na surowym wyniku). */
function shrunkDots(w: World, s: number, who: (i: number) => boolean, ci = false): Dot[] {
  const raw = rawOf(w);
  return raw.map((r, i) => {
    const on = who(i), x = xOf(w.n[i]);
    return {
      key: `w${i}`, x, y: on ? shrunk(w.k[i], w.n[i], s) : r, color: on ? 'orange' : 'blue', label: letter(i, w),
      ghost: on ? { x, y: r } : undefined, ci: ci && i < SIX ? [TABLE_CI[i].lower, TABLE_CI[i].upper] : undefined,
      info: on ? `${info(w, i, w.k[i], w.n[i])}, ściągnięty ${fr(shrunk(w.k[i], w.n[i], s))}` : info(w, i, w.k[i], w.n[i]),
    };
  });
}

// ── obrazy ──
const CENTER = { rate: MEAN, label: meanLabel() };
const FUNNEL = { xOf, dom: STEP_DOMAIN, center: MEAN };
function view(st: State, env: Env): SceneSpec {
  const { w, phase } = st;
  if (phase <= 1) {
    return plotScene({ dots: rankDots(w, phase === 1), axes: [rankAxis(G)], overlays: phase === 1 ? [topTable(w.names, w.k, w.n, orderOf(w), TOP)] : undefined,
      caption: phase === 1 ? `Ranking surowy: pomarańczowe — ${fmtInt(TOP)} pierwszych, świeci zwycięzca.` : `${fmtCount(G, 'wyzwanie', 'wyzwania', 'wyzwań')} od najwyższego odsetka porażek.` });
  }
  if (phase === 3) {
    return plotScene({ dots: moreDots(w), axes: [logAxis(STEP_DOMAIN)], center: CENTER, funnel: FUNNEL, overlays: [winnerTable(w)],
      caption: `Po ${fmtInt(MORE)} razy większej liczbie podejść: szare kulki to stare miejsca, świeci dotychczasowy zwycięzca.` });
  }
  if (phase <= 5) {
    return plotScene({ dots: funnelDots(w), axes: [logAxis(STEP_DOMAIN)], center: CENTER, funnel: FUNNEL, overlays: [sixTable(tableRows(PRIOR_STRENGTH), false, 'Wyzwania z raportu')],
      caption: 'Wykres lejkowy: pomarańczowe kulki leżą poza lejkiem.' });
  }
  const s = strengthAt(phase, env);
  return plotScene({
    dots: shrunkDots(w, s, phase === 6 ? (i) => i === 0 : () => true, phase === 9), axes: [logAxis(STEP_DOMAIN)], center: CENTER, funnel: FUNNEL,
    overlays: [sixTable(tableRows(s), true, `Wyzwania z raportu, siła ${fmtInt(s)}`, phase === 6 ? 'a' : phase === 7 ? 'wagi' : 'pelne')],
    caption: phase === 9 ? 'Pomarańczowe kreski przy A–F to przedziały wiarygodności 95%.' : 'Szara kulka — wynik surowy, pomarańczowa — ściągnięty.',
  });
}
function winnerTable(w: World) {
  const win = winner(w), r10 = rates10(w);
  return {
    kind: 'table' as const, id: 'tabela', title: `Zwycięzca: ${w.names[win]}`, placement: 'corner' as const, columns: ['podejścia', 'odsetek', 'miejsce'],
    rows: [
      { header: 'przed', cells: [{ text: fmtInt(w.n[win]) }, { text: fr(rawOf(w)[win]) }, { text: '1' }] },
      { header: `po ${fmtInt(MORE)}× danych`, cells: [{ text: fmtInt(MORE * w.n[win]) }, { text: fr(r10[win]) }, { text: fmtInt(placeOf(win, r10)), strong: true }] },
    ],
  };
}

// ── wzory ──
const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, tag });
function rateFormula(name: string, k: number, n: number, label = `odsetek porażek ${name}`): LiveFormula {
  return { result: term(label, k / n, fr(k / n), 'surowo'), expr: [term('porażki', k, fmtInt(k)), '/', term('podejścia', n, fmtInt(n))] };
}
function halfFormula(n: number): LiveFormula {
  return { result: term(`połowa szerokości lejka przy ${przyPodejsciach(n)}`, funnelHalf(n), fr(funnelHalf(n)), 'lejek'),
    expr: [term('1,96 (95% wyników)', 1.96, '1,96'), '×', 'pierwiastek z (', term('średnia', MEAN, fm(MEAN)), '×', term('(1 − średnia)', 1 - MEAN, fm(1 - MEAN)), '/', term('podejścia', n, fmtInt(n)), ')'] };
}
const spreadOf = (w: World) => { const o = others(w); return spread(o.k, o.n); };
function spreadFormulas(w: World): LiveFormula[] {
  const sp = spreadOf(w);
  const out: LiveFormula[] = [
    { result: term('średni rozrzut losowy', sp.noise, fv(sp.noise)), expr: [term('średnia', MEAN, fm(MEAN)), '×', term('(1 − średnia)', 1 - MEAN, fm(1 - MEAN)), '×', term('średnia z (1 / podejścia)', sp.meanInv, fv(sp.meanInv))] },
    { result: term('rozrzut prawdziwy', sp.tau2, fv(sp.tau2)), expr: [term('rozrzut widoczny', sp.visible, fv(sp.visible)), '−', term('średni rozrzut losowy', sp.noise, fv(sp.noise))] },
  ];
  if (sp.tau2 > 0) out.push({ result: term('odchylenie prawdziwych odsetków', sp.sd, fr(sp.sd)), expr: ['pierwiastek z', term('rozrzut prawdziwy', sp.tau2, fv(sp.tau2))] });
  return out;
}
function shrinkFormulas(s: number): LiveFormula[] {
  const a = TABLE[0], fail = MEAN * s, sh = shrunk(a.k, a.n, s), wt = weight(a.n, s), w3 = round(wt, 3), mix = w3 * (a.k / a.n) + (1 - w3) * MEAN;
  return [
    { result: term('wynik ściągnięty A', sh, fr(sh), 'sciagniety'), expr: ['(', term('porażki', a.k, fmtInt(a.k)), '+', term('porażki wirtualne', fail, fmtNum(fail)), ')', '/', '(', term('podejścia', a.n, fmtInt(a.n)), '+', term('siła przekonania', s, fmtInt(s)), ')'] },
    { result: term('waga A', wt, fw(wt), 'waga'), expr: [term('podejścia', a.n, fmtInt(a.n)), '/', '(', term('podejścia', a.n, fmtInt(a.n)), '+', term('siła przekonania', s, fmtInt(s)), ')'] },
    { result: term('wynik ściągnięty A', mix, fr(mix), 'sciagniety'), expr: [term('waga', w3, fw(w3), 'waga'), '×', term('wynik grupy', a.k / a.n, fr(a.k / a.n), 'surowo'), '+', term('(1 − waga)', 1 - w3, fw(1 - w3)), '×', term('średnia wszystkich', MEAN, fm(MEAN))],
      note: fr(mix) === fr(sh) ? undefined : 'Ostatnia cyfra różni się od pierwszego wzoru przez zaokrąglenie wagi.' },
  ];
}

// ── predykcje ──
const MORE_OPTIONS = [
  { id: 'pierwszy', text: 'zostanie pierwszy — tak wysoki odsetek to dużo' },
  { id: 'srodek', text: 'spadnie w stronę środka — jego odsetek opadnie ku średniej' },
  { id: 'dol', text: 'spadnie na sam dół' },
];
const predictMore: PredictTask = {
  kind: 'predykcja', id: PREDICT_MORE, title: `co ze zwycięzcą po ${fmtInt(MORE)}× danych`,
  prompt: `Zbieramy ${fmtInt(MORE)} razy więcej podejść w każdym wyzwaniu. **Gdzie wyląduje obecny zwycięzca rankingu?**`,
  input: { type: 'choice', options: MORE_OPTIONS },
  hints: [
    'Pomyśl, jak zwycięzca trafił na szczyt: dzięki trudności czy dzięki szczęściu w małej liczbie podejść?',
    'Nowe podejścia losują od nowa. Szczęście z pierwszych podejść się nie powtarza, trudność zostaje.',
    `Wynik po ${fmtInt(MORE)}× danych to głównie nowe podejścia, a te skupiają się wokół prawdziwego odsetka, zwykle bliżej średniej niż szczęśliwy początek.`,
  ],
  explanation: 'Na szczyt rankingu trafia zwykle mała grupa, której los dołożył porażek. Po nowych podejściach jej wynik wraca w stronę prawdziwego, więc spada w stronę środka.',
  reveal(answer, state) {
    const w = (state as State).w, win = winner(w), place = placeOf(win, rates10(w));
    const truthText = `${w.names[win]}: miejsce ${fmtInt(place)} z ${fmtInt(G)} (odsetek ${fr(rawOf(w)[win])} → ${fr(rates10(w)[win])})`;
    const happened = place === 1
      ? `Tym razem zwycięzca utrzymał szczyt. W wielu losowaniach zdarza się to tylko w ok. ${fmtPct(ANCHOR.staysFirst)} przypadków.`
      : `Tym razem spadł z miejsca 1 na ${fmtInt(place)}.`;
    if (answer === 'srodek') return { truthText, verdict: 'trafione', comment: `${happened} Rachunek jest po Twojej stronie: typowo zwycięzca traci szczyt, a jego odsetek opada ku średniej. Zwykle ląduje niedaleko czołówki (mediana nowego miejsca w symulacji: ${fmtInt(ANCHOR.newPlaceMedian)}), bo jego prawdziwy odsetek i tak bywa powyżej średniej.` };
    if (answer === 'dol') return { truthText, verdict: 'daleko', comment: `${happened} Na sam dół spada rzadko: nowe podejścia ciągną go ku prawdziwemu odsetkowi, a ten zwykle leży trochę powyżej średniej.` };
    return { truthText, verdict: 'daleko', comment: `${happened} Wysoki odsetek z małej liczby podejść to w dużej części szczęście, które się nie powtarza. Typowo zwycięzca traci szczyt, a jego odsetek opada ku średniej.` };
  },
  samples: { correct: 'srodek', wrong: 'pierwszy' },
};
const predictPlace: PredictTask = {
  kind: 'predykcja', id: PREDICT_PLACE, title: 'miejsce A po ściągnięciu',
  prompt: `Ściągamy wyniki sześciu wyzwań z tabeli przy sile ${fmtInt(PRIOR_STRENGTH)}. **Które miejsce wśród sześciu zajmie A?**`,
  input: { type: 'number', min: 1, max: SIX, step: 1, format: (v) => `miejsce ${fmtInt(v)}` },
  hints: [
    'A ma najmniej podejść z całej szóstki. Jak mocno je ściągniemy?',
    `Policz wynik ściągnięty A: (porażki + ${fmtInt(PRIOR_FAIL)}) / (podejścia + ${fmtInt(PRIOR_STRENGTH)}). Porównaj z resztą tabeli.`,
    `A: (${fmtInt(TABLE[0].k)} + ${fmtInt(PRIOR_FAIL)}) / (${fmtInt(TABLE[0].n)} + ${fmtInt(PRIOR_STRENGTH)}) = ${fr(shrunk(TABLE[0].k, TABLE[0].n, PRIOR_STRENGTH))}; to mniej niż wynik ściągnięty każdego z pozostałych wyzwań: ${tableRows(PRIOR_STRENGTH).slice(1).map((r) => `${r.key} ${fr(r.sh)}`).join(', ')}.`,
  ],
  explanation: `Po ściągnięciu A ma najniższy wynik z sześciu: przy ${przyPodejsciach(TABLE[0].n)} jego własny wynik ma wagę tylko ${fw(weight(TABLE[0].n, PRIOR_STRENGTH))}.`,
  reveal(answer) {
    const rows = tableRows(PRIOR_STRENGTH), a = rows[0], g = Number(answer);
    const truthText = `miejsce ${fmtInt(a.placeSh)} (${fr(a.sh)})`;
    if (g === a.placeSh) return { truthText, verdict: 'trafione', comment: 'Tak: z pierwszego miejsca na ostatnie. Mała grupa traci najwięcej, bo jej waga jest najmniejsza.' };
    if (g === a.placeRaw) return { truthText, verdict: 'daleko', comment: `To miejsce z rankingu surowego. Po ściągnięciu własny wynik A ma wagę tylko ${fw(weight(TABLE[0].n, PRIOR_STRENGTH))}, reszta należy do średniej.` };
    return { truthText, verdict: Math.abs(g - a.placeSh) === 1 ? 'blisko' : 'daleko', comment: 'A po ściągnięciu ma najniższy wynik. Różnice między wynikami ściągniętymi są małe, więc łatwo się pomylić o jedno miejsce.' };
  },
  samples: { correct: tableRows(PRIOR_STRENGTH)[0].placeSh, wrong: 1 },
};

// ── kroki ──
/** Części klatek niezależne od t — liczone raz na świat (i siłę). */
const frameCache = new WeakMap<World, Map<string, unknown>>();
function cached<T>(w: World, key: string, make: () => T): T {
  let m = frameCache.get(w);
  if (!m) frameCache.set(w, (m = new Map()));
  if (!m.has(key)) m.set(key, make());
  return m.get(key) as T;
}
function frameOf(prevDots: Dot[], nextDots: Dot[], t: number): Dot[] {
  const prev = new Map(prevDots.map((d) => [d.key, d]));
  return nextDots.map((d) => mixDot(prev.get(d.key) ?? d, d, t));
}
const step2Frame = (prev: State, next: State, t: number, env: Env): SceneSpec => {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const e = ease(t), c = cached(next.w, 'lejek', () => ({ a: rankDots(prev.w, true), b: funnelDots(next.w), o: view(next, env).overlays }));
  return plotScene({ dots: frameOf(c.a, c.b, e), axes: [rankAxis(G, Math.max(0, 1 - 2 * e)), logAxis(STEP_DOMAIN, Math.max(0, 2 * e - 1))],
    center: { ...CENTER, opacity: e }, funnel: { ...FUNNEL, opacity: e }, overlays: c.o, caption: 'Kulki przesuwają się na swoją liczbę podejść.' });
};
const step3Frame = (prev: State, next: State, t: number, env: Env): SceneSpec => {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const e = ease(t), c = cached(next.w, 'wiecej', () => ({ a: funnelDots(prev.w), b: moreDots(next.w), o: view(prev, env).overlays }));
  return plotScene({ dots: frameOf(c.a, c.b, e), axes: [logAxis(STEP_DOMAIN)], center: CENTER, funnel: FUNNEL, ghostOpacity: e,
    overlays: c.o, caption: 'Nowe podejścia: kulki jadą w prawo i ku średniej.' });
};
const step7Frame = (prev: State, next: State, t: number, env: Env): SceneSpec => {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const s = strengthAt(next.phase, env), e = ease(t);
  const c = cached(next.w, `wagi-${s}`, () => ({
    a: shrunkDots(prev.w, strengthAt(prev.phase, env), (i) => i === 0).map((d) => ({ ...d, ghost: d.ghost ?? { x: d.x, y: d.y } })),
    b: shrunkDots(next.w, s, () => true), o: view(next, env).overlays,
  }));
  return plotScene({ dots: frameOf(c.a, c.b, e), axes: [logAxis(STEP_DOMAIN)], center: CENTER, funnel: FUNNEL,
    overlays: c.o, caption: 'Każda kulka zjeżdża ku średniej.' });
};

const steps: Array<Step<State>> = [
  {
    id: 'ranking', title: 'Ranking surowy',
    what: ({ w }) => {
      const order = orderOf(w), win = order[0], raw = rawOf(w), small = order.slice(0, TOP).filter((i) => w.n[i] < SMALL).length, placeA = order.indexOf(0) + 1;
      return `Sortujemy ${fmtCount(G, 'wyzwanie', 'wyzwania', 'wyzwań')} po odsetku porażek (porażki / podejścia). ${fmtInt(TOP)} pierwszych świeci na pomarańczowo, ich liczby są w tabeli. `
        + `Na szczycie w tym losowaniu: **${w.names[win]}** — ${porazek(w.k[win])} na ${podejsc(w.n[win])}, odsetek ${fr(raw[win])}${hasTie(raw, order) ? ' (remis odsetków: wyżej stawiamy wyzwanie z mniejszą liczbą podejść)' : ''}. `
        + (placeA === 1 ? 'To wyzwanie A z raportu. ' : `Wyzwanie A z raportu jest na miejscu ${fmtInt(placeA)}. `)
        + `Spośród ${fmtInt(TOP)} pierwszych ${fmtCount(small, 'wyzwanie ma', 'wyzwania mają', 'wyzwań ma')} mniej niż ${podejsc(SMALL)}.`;
    },
    why: `Tak wygląda raport, który trafia do zespołu: liczy się sam odsetek, liczba podejść znika. W kroku ${stepNo('lejek')} zobaczymy, ile ona zmienia.`,
    formulas: ({ w }) => {
      const win = winner(w), out = [rateFormula('A', TABLE[0].k, TABLE[0].n)];
      if (win !== 0) out.push(rateFormula(w.names[win], w.k[win], w.n[win], `odsetek porażek zwycięzcy (${w.names[win]})`));
      return out;
    },
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'lejek', title: 'Ten sam ranking na wykresie lejkowym',
    what: ({ w }) => {
      const raw = rawOf(w), idx = raw.map((_, i) => i), lo = idx.filter((i) => w.n[i] < TINY), hi = idx.filter((i) => w.n[i] >= BIG);
      const range = (ids: number[]): string => `od ${fr(Math.min(...ids.map((i) => raw[i])))} do ${fr(Math.max(...ids.map((i) => raw[i])))}`;
      const out = idx.filter((i) => outside(raw[i], w.n[i])).length, h = funnelHalf(TABLE[0].n);
      return `Te same kulki przesuwamy: oś pozioma to teraz liczba podejść. Powstaje [[wykres lejkowy]] (funnel plot). Przerywane krzywe to granice, w których leży 95% wyników wyzwań różniących się tylko losowo: średnia ± 1,96 [[błąd standardowy|błędu standardowego]]. `
        + `Przy ${przyPodejsciach(TABLE[0].n)}: ${fm(MEAN)} − ${fr(h)} = ${fr(MEAN - h)} i ${fm(MEAN)} + ${fr(h)} = ${fr(MEAN + h)}; przy ${przyPodejsciach(TABLE[4].n)} tylko ± ${fr(funnelHalf(TABLE[4].n))}. `
        + `Wyzwania poniżej ${podejsc(TINY)} mają odsetki ${range(lo)}, a te od ${podejsc(BIG)} wzwyż — ${range(hi)}. Poza lejkiem ${verbFor(out, 'leży', 'leżą', 'leży')} ${fmtCount(out, 'kulka', 'kulki', 'kulek')} (pomarańczowe). Gdyby wyzwania różniły się tylko losowo, poza lejkiem byłoby ok. ${fmtNum(G * 0.05)} z ${fmtInt(G)}; reszta to prawdziwe różnice trudności, najlepiej widoczne przy dużych wyzwaniach, gdzie lejek jest wąski.`;
    },
    why: 'Skrajne wyniki mieszkają w szerokim końcu lejka, przy małej liczbie podejść — tam los ma najwięcej miejsca. Lejek zwęża się jak 1 / pierwiastek z liczby podejść.',
    formulas: () => [halfFormula(TABLE[0].n)],
    apply: (s) => ({ ...s, phase: 2 }),
    animate: { duration: 1.6, lead: 'Kulki przesuwają się na swoją liczbę podejść.', frame: step2Frame },
  },
  {
    id: 'wiecej', title: `Zgadnij: ${fmtInt(MORE)} razy więcej danych`, predict: predictMore,
    what: ({ w }) => {
      const win = winner(w), r10 = rates10(w), place = placeOf(win, r10);
      return `Zbieramy ${fmtInt(MORE)} razy więcej podejść w każdym wyzwaniu: nowe podejścia losujemy z prawdziwego odsetka wyzwania. Kulki jadą w prawo (więcej podejść) i ku średniej. `
        + `Dotychczasowy zwycięzca, **${w.names[win]}**, miał ${fr(rawOf(w)[win])}; teraz ma ${fr(r10[win])} i ${place === 1 ? 'nadal jest pierwszy' : `jest na miejscu ${fmtInt(place)} z ${fmtInt(G)}`}.`;
    },
    why: `To [[regresja do średniej]] w wersji rankingowej. Na szczyt trafia ten, komu los dołożył porażek, a nowe podejścia losują od nowa. W wielu takich losowaniach (symulacja) zwycięzca miał typowo (mediana) ${podejsc(ANCHOR.winnerMedianN)}, mniej niż ${podejsc(SMALL)} w ${fmtPct(ANCHOR.winnerSmallShare)} przypadków (choć takich wyzwań generator losuje tylko ${fmtPct(Math.log(SMALL / N_MIN) / Math.log(N_MAX / N_MIN))}) i zostawał na szczycie tylko w ${fmtPct(ANCHOR.staysFirst)}.`,
    formulas: ({ w }) => {
      const win = winner(w);
      return [{ result: term(`odsetek ${w.names[win]} po ${fmtInt(MORE)}× danych`, rates10(w)[win], fr(rates10(w)[win])), expr: [term('porażki', w.k10[win], fmtInt(w.k10[win])), '/', term('podejścia', MORE * w.n[win], fmtInt(MORE * w.n[win]))] }];
    },
    apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 1.8, lead: 'Dokładamy każdemu wyzwaniu nowe podejścia.', frame: step3Frame },
  },
  {
    id: 'rozrzut', title: 'Rozrzut widoczny = prawdziwy + losowy',
    what: ({ w }) => {
      const sp = spreadOf(w), rest = G - SIX;
      const head = `Wracamy do pierwszych danych. Bierzemy ${fmtCount(rest, 'wyzwanie', 'wyzwania', 'wyzwań')} spoza raportu (sześć z raportu trafiło tam, bo się wyróżniały, więc zawyżałyby rozrzut) i dzielimy rozrzut ich odsetków na dwie części. Rozrzut widoczny ([[wariancja]] odsetków, liczona przez (liczba wyzwań − 1)) to ${fv(sp.visible)}. `
        + `Sam los dokłada przy każdym wyzwaniu ${fm(MEAN)} × ${fm(1 - MEAN)} / podejścia; średnio po wszystkich wyzwaniach ${fv(sp.noise)}. Reszta to rozrzut prawdziwy: ${fv(sp.visible)} − ${fv(sp.noise)} = ${fv(sp.tau2)}`;
      return sp.tau2 > 0
        ? `${head}, czyli odchylenie prawdziwych odsetków ${fr(sp.sd)} (w tym losowaniu; generator Stacji ma ${fr(TRUE_SD)}).`
        : `${head}. W tym losowaniu różnice między wyzwaniami nie przekraczają tego, co robi sam los, choć generator Stacji ma prawdziwe odchylenie ${fr(TRUE_SD)}.`;
    },
    why: `Część różnic między wyzwaniami to prawdziwa trudność, część to los — i da się policzyć, ile jest czego. Rozrzut prawdziwy powie w kroku ${stepNo('przekonanie')}, jak bardzo wierzyć pojedynczemu wyzwaniu.`,
    formulas: ({ w }) => spreadFormulas(w),
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'przekonanie', title: 'Przekonanie wstępne z samych danych',
    what: ({ w }) => {
      const sp = spreadOf(w);
      const est = sp.tau2 > 0
        ? `Siła przekonania = ${fm(MEAN)} × ${fm(1 - MEAN)} / rozrzut prawdziwy − 1 = ${fm(MEAN)} × ${fm(1 - MEAN)} / ${fv(sp.tau2)} − 1 = ${fmtInt(Math.round(sp.strength))} „wirtualnych podejść”. Szacunek z ${fmtCount(G - SIX, 'wyzwania', 'wyzwań', 'wyzwań')} sam jest niepewny: w różnych losowaniach wychodzi zwykle od ${fmtInt(ANCHOR.strengthLo)} do ${fmtInt(ANCHOR.strengthHi)}. `
        : 'Rozrzut prawdziwy wyszedł niedodatni, więc siła przekonania byłaby nieskończona: wszystkie wyzwania ściągnęlibyśmy do samej średniej. Tak dane mówią „wyzwania nie różnią się ponad los”. ';
      return `Średnią i rozrzut prawdziwy zamieniamy na [[przekonanie wstępne]] w postaci [[rozkład beta|rozkładu beta]]. ${est}`
        + `Generator Stacji naprawdę losuje trudność z beta(${fmtInt(PRIOR_FAIL)}, ${fmtInt(PRIOR_OK)}): ${porazek(PRIOR_FAIL)} i ${fmtInt(PRIOR_OK)} sukcesów wirtualnych, razem siła ${fmtInt(PRIOR_STRENGTH)}. `
        + `Dalej liczymy z tym okrągłym przekonaniem: „zanim zobaczę wyzwanie, zakładam ${fmtPct(MEAN)} porażek z siłą ${podejsc(PRIOR_STRENGTH)}”. Przekonanie odczytane z wyników wszystkich grup to [[empiryczny Bayes]] (empirical Bayes).`;
    },
    why: `W lekcji 6.12 przekonanie wstępne trzeba było wymyślić. Tu dają je pozostałe wyzwania Stacji: ich wyniki mówią, jak bardzo wyzwania w Stacji zwykle się różnią.`,
    formulas: ({ w }) => {
      const sp = spreadOf(w);
      return sp.tau2 > 0 ? [{ result: term('siła przekonania', sp.strength, fmtInt(Math.round(sp.strength))), expr: [term('średnia', MEAN, fm(MEAN)), '×', term('(1 − średnia)', 1 - MEAN, fm(1 - MEAN)), '/', term('rozrzut prawdziwy', sp.tau2, fv(sp.tau2)), '−', '1'] }] : [];
    },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'sciagniety', title: 'Wynik ściągnięty dla A', controls: [PARAM_S],
    what: (_s, env) => {
      const s = Number(env.params[PARAM_S]), a = TABLE[0], fail = MEAN * s, sh = shrunk(a.k, a.n, s), w3 = round(weight(a.n, s), 3), mix = w3 * (a.k / a.n) + (1 - w3) * MEAN;
      return `Dla A dodajemy porażki i podejścia wirtualne: wynik ściągnięty = (porażki + ${fm(MEAN)} × siła) / (podejścia + siła) = (${fmtInt(a.k)} + ${fmtNum(fail)}) / (${fmtInt(a.n)} + ${fmtInt(s)}) = ${fmtNum(a.k + fail)} / ${fmtInt(a.n + s)} = ${fr(sh)}. `
        + `To samo jako [[średnia ważona]]: waga = ${fmtInt(a.n)} / (${fmtInt(a.n)} + ${fmtInt(s)}) = ${fw(w3)}, a wynik = ${fw(w3)} × ${fr(a.k / a.n)} + ${fw(1 - w3)} × ${fm(MEAN)} = ${fr(mix)}. `
        + `Takie przesunięcie wyniku grupy w stronę średniej wszystkich to [[ściąganie do średniej]] (shrinkage). Suwak „siła przekonania” zmienia siłę (${fmtInt(PRIOR_STRENGTH)} z kroku ${stepNo('przekonanie')} jest domyślna).`;
    },
    why: 'Małej grupie wierzymy tylko w części — tyle, ile jest warta jej liczba podejść. Siła przekonania działa jak liczba podejść, którą ma za sobą średnia wszystkich.',
    formulas: (_s, env) => shrinkFormulas(Number(env.params[PARAM_S])),
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'wagi', title: 'Waga rośnie z liczbą podejść', controls: [PARAM_S],
    what: ({ w }, env) => {
      const s = Number(env.params[PARAM_S]);
      const ws = [0, 1, 2, 4].map((i) => `${fmtInt(TABLE[i].n)} → ${fw(weight(TABLE[i].n, s))}`).join('; ');
      if (s === 0) return `Przy sile 0 waga każdego wyzwania wynosi 1 (${ws}), więc żadna kulka się nie rusza. Przesuń suwak, żeby zobaczyć ściąganie.`;
      const moves = w.k.map((k, i) => Math.abs(shrunk(k, w.n[i], s) - k / w.n[i]));
      const mMax = Math.max(...moves), nMax = Math.max(...w.n), idx = moves.map((_, i) => i);
      const far = idx.filter((i) => moves[i] === mMax), big = idx.filter((i) => w.n[i] === nMax);
      const names = (ids: number[]): string => fmtList(ids.map((i) => w.names[i]));
      return `Ściągamy wszystkie ${fmtCount(G, 'wyzwanie', 'wyzwania', 'wyzwań')} tą samą siłą (${fmtInt(s)}). Każda kulka zostawia szary ślad na starej wysokości i zjeżdża do wyniku ściągniętego. Wagi (podejścia → waga): ${ws}. `
        + `Najdalej ${far.length > 1 ? 'jadą' : 'jedzie'} ${names(far)} (${podejsc(w.n[far[0]])}, o ${fr(mMax)}), a ${big.length > 1 ? 'największe wyzwania' : 'największe wyzwanie'}, ${names(big)} (${podejsc(nMax)}), ${big.length > 1 ? 'przesuwają' : 'przesuwa'} się o ${fmtList(big.map((i) => (moves[i] < 0.0005 ? 'mniej niż 0,001' : fr(moves[i]))))}.`;
    },
    why: 'Ściąganie nie rusza tego, co jest dobrze zmierzone: przy tysiącach podejść waga jest bliska 1. Mocno przesuwa tylko małe grupy, których wynik i tak był niepewny.',
    formulas: (_s, env) => {
      const s = Number(env.params[PARAM_S]);
      return [0, 1, 2, 4].map((i) => ({ result: term(`waga ${TABLE[i].key}`, weight(TABLE[i].n, s), fw(weight(TABLE[i].n, s)), 'waga'), expr: [term('podejścia', TABLE[i].n, fmtInt(TABLE[i].n)), '/', '(', term('podejścia', TABLE[i].n, fmtInt(TABLE[i].n)), '+', term('siła przekonania', s, fmtInt(s)), ')'] }));
    },
    apply: (s) => ({ ...s, phase: 7 }),
    animate: { duration: 1.8, lead: 'Każda kulka zjeżdża ku średniej o tyle, ile każe jej waga.', frame: step7Frame },
  },
  {
    id: 'nowy-ranking', title: 'Nowy ranking', predict: predictPlace,
    what: (_s, env) => {
      const sorted = sixSorted(PRIOR_STRENGTH), a = tableRows(PRIOR_STRENGTH)[0];
      const back = Number(env.params[PARAM_S]) === PRIOR_STRENGTH ? '' : ` (wracamy do siły ${fmtInt(PRIOR_STRENGTH)}, suwak działa tylko w krokach ${stepNo('sciagniety')}–${stepNo('wagi')})`;
      return `Układamy ranking sześciu wyzwań z tabeli od nowa, po wyniku ściągniętym przy sile ${fmtInt(PRIOR_STRENGTH)}${back}: ${sorted.map((r) => `${r.key} ${fr(r.sh)}`).join(' → ')}. A spada z miejsca ${fmtInt(a.placeRaw)} na miejsce ${fmtInt(a.placeSh)}.`;
    },
    why: 'Ranking po ściągnięciu mówi, które wyzwanie jest naprawdę trudne, a nie któremu los dołożył porażek.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: ({ w }) => {
      const rows = tableRows(PRIOR_STRENGTH), best = sixSorted(PRIOR_STRENGTH)[0], bi = TABLE.findIndex((t) => t.key === best.key), ch = topChances();
      const small = TABLE.map((_t, i) => i).filter((i) => TABLE[i].n < TINY), a = TABLE[0], maxN = Math.max(...TABLE.map((t) => t.n)), e = TABLE.findIndex((t) => t.n === maxN);
      const shRates = w.k.map((k, i) => shrunk(k, w.n[i], PRIOR_STRENGTH));
      return `Najtrudniejsze jest najpewniej **${best.key}**: wynik ściągnięty ${fr(best.sh)}, [[przedział wiarygodności]] 95% od ${fr(TABLE_CI[bi].lower)} do ${fr(TABLE_CI[bi].upper)}. `
        + `Po ${fmtInt(MORE)} razy większej liczbie podejść to ono najczęściej będzie na szczycie: szansa ok. ${fmtPct(ch[bi])} (symulacja z [[przekonanie zaktualizowane|przekonań zaktualizowanych]]). `
        + `A po ${przyPodejsciach(MORE * a.n)} będzie miało oczekiwany odsetek (${fmtInt(a.k)} + ${fmtInt((MORE - 1) * a.n)} × ${fr(rows[0].sh)}) / ${fmtInt(MORE * a.n)} = ${fr((a.k + (MORE - 1) * a.n * round(rows[0].sh, 3)) / (MORE * a.n))}, a nie ${fr(rows[0].raw)}. `
        + `Pewności nie ma: ${fmtList(small.map((i) => TABLE[i].key))} mają mało podejść (szanse szczytu: ${fmtList(small.map((i) => `${TABLE[i].key} ${fmtPct(ch[i])}`))}). ${TABLE[e].key} jest zmierzone dokładnie (${fr(TABLE_CI[e].lower)}–${fr(TABLE_CI[e].upper)}), ale nisko. `
        + `Uczciwy raport podaje ranking ściągnięty z przedziałami i liczbą podejść. W tym losowaniu ${fmtCount(G, 'wyzwania', 'wyzwań', 'wyzwań')} średni błąd szacunku względem prawdy (pierwiastek ze średniego kwadratu różnicy) wynosi: surowo ${fr(rmse(rawOf(w), w.truth))}, po ściągnięciu ${fr(rmse(shRates, w.truth))}.`;
    },
    why: `Ranking ma przewidywać przyszłość, a surowy odsetek małej grupy przewiduje ją gorzej niż wynik ściągnięty: w wielu losowaniach średni błąd wynosi ${fr(ANCHOR.rmseRaw)} kontra ${fr(ANCHOR.rmseShrunk)}.`,
    formulas: () => [0, 2].map((i) => {
      const t = TABLE[i], sh3 = round(shrunk(t.k, t.n, PRIOR_STRENGTH), 3), v = (t.k + (MORE - 1) * t.n * sh3) / (MORE * t.n);
      return { result: term(`oczekiwany odsetek ${t.key} po ${fmtInt(MORE)}× danych`, v, fr(v)), expr: ['(', term('porażki', t.k, fmtInt(t.k)), '+', term('nowe podejścia', (MORE - 1) * t.n, fmtInt((MORE - 1) * t.n)), '×', term('wynik ściągnięty', sh3, fr(sh3), 'sciagniety'), ')', '/', term('wszystkie podejścia', MORE * t.n, fmtInt(MORE * t.n))] };
    }),
    apply: (s) => ({ ...s, phase: 9 }),
  },
];

const lesson: Lesson<State> = {
  id: '14.9',
  title: `Najtrudniejszy poziom ma ${fmtPct(TABLE[0].k / TABLE[0].n)} porażek — z ${podejsc(TABLE[0].n)}. Czy to naprawdę najtrudniejszy poziom?`,
  part: 14, level: 'rdzeń', requires: ['9.7', '6.12'], defaultSeed: DEFAULT_SEED_X,
  question: `W Stacji jest ${fmtCount(G, 'wyzwanie', 'wyzwania', 'wyzwań')} (poziomów rozsianych po strefach). Zespół dostał ranking „najtrudniejszych” według odsetka porażek. W raporcie: wyzwanie **A w Tunelu — ${porazek(TABLE[0].k)} na ${podejsc(TABLE[0].n)} (${fmtPct(TABLE[0].k / TABLE[0].n)})**, `
    + `**C w Warsztacie — ${fmtInt(TABLE[2].k)} na ${fmtInt(TABLE[2].n)} (${fmtPct(TABLE[2].k / TABLE[2].n)})**, a **E w Holu — ${fmtInt(TABLE[4].k)} na ${fmtInt(TABLE[4].n)} (${fmtPct(TABLE[4].k / TABLE[4].n)})**. Średnio w Stacji pada ${fmtPct(MEAN)} podejść. `
    + `Które wyzwanie naprawdę jest najtrudniejsze — i które będzie na szczycie rankingu, gdy zbierzemy ${fmtInt(MORE)} razy więcej danych?`,
  params: [{ id: PARAM_S, label: 'siła przekonania', help: 'Ile „wirtualnych podejść” ma za sobą średnia wszystkich.', kind: 'slider', default: PRIOR_STRENGTH, min: 0, max: 1000, step: 10, format: (v) => fmtInt(v) }],
  setup: (env) => ({ phase: 0, w: drawWorld(env) }),
  steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
