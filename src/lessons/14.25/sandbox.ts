/**
 * Piaskownica 14.25: archiwum testów z suwaków (liczba testów, prawdziwy średni efekt, τ, zakres graczy, szansa raportu testu
 * nieistotnego). Dwa widoki: wykres lasu i wykres lejkowy. Akcje: nowe archiwum i „szuflada” 1 000 razy.
 * Domyślne ustawienia to świat z kroków (sześć testów, efekt 0,8, τ = 0,4), ale wyniki są wylosowane, więc liczby różnią się od stałej tabeli.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import {
  Z95, EMPTY_DRAWER_ACC, REPS_DRAWER, S_SAND, S_SAND_NEW, S_SAND_PUB, S_SAND_REPEAT, SD_METRIC, K, WORLD_MAX_N, WORLD_MEAN, WORLD_MIN_N, WORLD_TAU,
  analyze, drawArchive, drawerChunk, eggerIntercept, publishFlags, type Analysis, type Archive, type DrawerAcc,
} from './model';
import {
  F_SAND, FN_BIG, f2, fI2, forestScene, funnelScene, fe, fw, pQ, range2, rowLayout,
  type FBar, type FDiamond, type FRow, type FunnelPoint,
} from './scene';

export const N_VALUES = [100, 200, 300, 500, 1000, 2000, 3000], N_MAX_VALUES = [300, 500, 1000, 2000, 3000, 5000, 10_000];
const CHUNK = 50, MAX_TESTS = 30;

export interface Settings { tests: number; mu: number; tau: number; nMin: number; nMax: number; chance: number }
export interface SandboxState { gen: number; settings: Settings; arch: Archive; pub: boolean[]; acc: DrawerAcc }

export function settingsOf(env: Env): Settings {
  const p = env.params, nMin = Number(p.nmin);
  return { tests: Number(p.testy), mu: Number(p.efekt), tau: Number(p.tau), nMin, nMax: Math.max(Number(p.nmax), nMin), chance: Number(p.szansa) };
}
/** Archiwum numer `gen` (0 = pierwsze, kolejne z akcji „Nowe archiwum”) i decyzje o publikacji. */
export function worldOf(env: Env, gen: number, s: Settings, acc: DrawerAcc = EMPTY_DRAWER_ACC): SandboxState {
  const rng = env.rng(gen === 0 ? S_SAND : S_SAND_NEW + gen);
  const arch = drawArchive({ tests: s.tests, meanEffect: s.mu, tau: s.tau, sd: SD_METRIC, minPerGroup: s.nMin, maxPerGroup: s.nMax }, rng);
  const pub = publishFlags(arch.effects, arch.ses, s.chance, env.rng(gen === 0 ? S_SAND_PUB : S_SAND_PUB * 1000 + gen));
  return { gen, settings: s, arch, pub, acc };
}

const picked = <T,>(xs: readonly T[], flags: readonly boolean[]): T[] => xs.filter((_, i) => flags[i]);
const analysisOf = (d: SandboxState): Analysis | null => (d.pub.some(Boolean) ? analyze(picked(d.arch.effects, d.pub), picked(d.arch.ses, d.pub)) : null);
const modelOf = (env: Env): 'stały' | 'losowe' => (env.params.model === 'stały' ? 'stały' : 'losowe');

function forestView(d: SandboxState, env: Env): SceneSpec {
  const a = analysisOf(d), n = d.arch.effects.length, model = modelOf(env), truth = Boolean(env.params.prawda), lay = rowLayout(F_SAND, n);
  const pubIdx = d.pub.map((p, i) => (p ? i : -1)).filter((i) => i >= 0), weights = a ? (model === 'stały' ? a.weights : a.reWeights) : [];
  const wmax = weights.length ? Math.max(...weights) : 1, cap = Math.min(0.7, lay.pitch * 0.8);
  const rows: FRow[] = d.arch.effects.map((e, i) => {
    const se = d.arch.ses[i], lo = e - Z95 * se, hi = e + Z95 * se, on = d.pub[i], j = pubIdx.indexOf(i);
    return {
      key: `t${i}`, slot: i, label: `build 1.${i + 1} · ${fmtInt(d.arch.ns[i])}`, effect: e, lo, hi, color: on ? 'blue' : 'muted', opacity: on ? 1 : 0.55,
      size: on && a ? Math.max(0.14, cap * Math.sqrt(weights[j] / wmax)) : Math.min(0.25, cap), truth: truth ? d.arch.truths[i] : undefined, showLabel: i % lay.labelEvery === 0,
      info: `build 1.${i + 1}: ${fe(e)} min (przedział ${range2(lo, hi)})${on ? '' : ', nie trafił do raportu'}`,
    };
  });
  const diamonds: FDiamond[] = [];
  let bar: FBar | undefined;
  if (a) {
    diamonds.push(
      { key: 'fixed', slot: n, y: lay.extraY[0], label: 'efekt stały', est: a.fixed.est, lo: a.fixed.lower, hi: a.fixed.upper, color: model === 'stały' ? 'orange' : 'orangeSoft', tag: 'efekt-staly', valueText: f2(a.fixed.est), info: `efekt stały: ${f2(a.fixed.est)} min` },
      { key: 'random', slot: n, y: lay.extraY[1], label: 'efekty losowe', est: a.random.est, lo: a.random.lower, hi: a.random.upper, color: model === 'losowe' ? 'orange' : 'orangeSoft', tag: 'efekt-losowy', valueText: f2(a.random.est), info: `efekty losowe: ${f2(a.random.est)} min` },
    );
    if (Number.isFinite(a.predLower)) bar = { slot: n, y: lay.extraY[2], label: 'następny build', est: a.random.est, lo: a.predLower, hi: a.predUpper, valueText: range2(a.predLower, a.predUpper), info: `przedział dla następnego testu: ${range2(a.predLower, a.predUpper)} min` };
  }
  const hidden = n - pubIdx.length;
  return forestScene({
    frame: F_SAND, pitch: lay.pitch, rows, diamonds, bar, trueMean: truth ? { value: d.settings.mu, label: `prawdziwa średnia ${f2(d.settings.mu)}` } : undefined,
    caption: a ? `Niebieskie kwadraty: testy w raporcie (wielkość = waga w modelu „${model === 'stały' ? 'efekt stały' : 'efekty losowe'}”)${hidden > 0 ? `; szare: ${fmtCount(hidden, 'test pominięty', 'testy pominięte', 'testów pominiętych')}` : ''}.` : 'Żaden test nie trafił do raportu, więc nie ma czego łączyć. Zwiększ szansę raportu testu nieistotnego albo wylosuj nowe archiwum.',
  });
}

function funnelView(d: SandboxState, env: Env): SceneSpec {
  const a = analysisOf(d), truth = Boolean(env.params.prawda), center = analyze(d.arch.effects, d.arch.ses).fixed.est;
  const points: FunnelPoint[] = d.arch.effects.map((e, i) => ({
    key: `t${i}`, effect: e, se: d.arch.ses[i], color: d.pub[i] ? 'blue' : 'muted', opacity: d.pub[i] ? 1 : 0.55,
    info: `build 1.${i + 1}: ${fe(e)} min, błąd ${f2(d.arch.ses[i])}${d.pub[i] ? '' : ', nie trafił do raportu'}`,
  }));
  const marks = [
    ...(a ? [{ key: 'wynik', value: a.fixed.est, color: 'orange' as const, text: `efekt stały z testów w raporcie ${f2(a.fixed.est)}`, tag: 'efekt-staly' }] : []),
    ...(truth ? [{ key: 'prawda', value: d.settings.mu, color: 'accent' as const, dashed: true, text: `prawdziwa średnia ${f2(d.settings.mu)}`, tag: 'prawda' }] : []),
  ];
  return funnelScene({
    frame: FN_BIG, points, center, marks,
    caption: 'Każda kropka to test: efekt w poziomie, błąd w pionie (małe testy na dole). Przerywane linie: tak szeroko rozrzuciłby testy sam szum wokół efektu stałego ze wszystkich testów. Szare kropki: testy pominięte w raporcie.',
  });
}

const view = (d: SandboxState, env: Env): SceneSpec => (env.params.widok === 'lejek' ? funnelView(d, env) : forestView(d, env));

function readouts(d: SandboxState, env: Env): Readout[] {
  const a = analysisOf(d), s = d.settings, n = d.arch.effects.length, k = a?.k ?? 0, model = modelOf(env);
  const out: Readout[] = [{ label: 'liczba graczy w grupie', text: s.nMin === s.nMax ? fmtInt(s.nMin) : `od ${fmtInt(s.nMin)} do ${fmtInt(s.nMax)}`, value: s.nMin }];
  if (!a) return [...out, { label: 'testy w raporcie', text: `0 z ${fmtInt(n)}: nic nie ma do połączenia` }];
  const w = model === 'stały' ? a.weightPct : a.rePct, many = k > 8;
  out.push(
    { label: `testy w raporcie (z ${fmtInt(n)})`, text: fmtInt(k), value: k },
    { label: 'efekt stały', text: `${f2(a.fixed.est)} min (przedział ${range2(a.fixed.lower, a.fixed.upper)})`, value: a.fixed.est, tag: 'efekt-staly', strong: model === 'stały' },
    { label: 'efekty losowe', text: `${f2(a.random.est)} min (przedział ${range2(a.random.lower, a.random.upper)})`, value: a.random.est, tag: 'efekt-losowy', strong: model === 'losowe' },
  );
  if (k < 2) out.push({ label: 'Q, I² i τ', text: 'wymagają co najmniej dwóch testów' });
  else out.push(
    { label: `Q (oczekiwane ${fmtInt(a.df)})`, text: `${f2(a.q)}, p = ${pQ(a.pQ)}` },
    { label: 'I²', text: fI2(a.iSq), value: a.iSq },
    { label: 'τ (rozrzut prawdziwych efektów)', text: `${f2(a.tau)} min`, value: a.tau },
  );
  out.push({ label: 'przedział dla następnego testu', text: Number.isFinite(a.predLower) ? `${range2(a.predLower, a.predUpper)} min` : 'wymaga co najmniej trzech testów' });
  out.push({ label: `wagi testów (${model === 'stały' ? 'efekt stały' : 'efekty losowe'})`, text: many ? `od ${fw(Math.min(...w))} do ${fw(Math.max(...w))}` : w.map(fw).join('; ') });
  if (env.params.prawda) out.push({ label: 'prawdziwy średni efekt i rozrzut', text: `${f2(s.mu)} min, τ = ${f2(s.tau)} min` });
  if (env.params.widok === 'lejek') {
    const e = eggerIntercept(picked(d.arch.effects, d.pub), picked(d.arch.ses, d.pub));
    out.push({ label: 'asymetria lejka', text: e ? `${f2(e.intercept)} (p = ${fmtP(e.p)})` : 'wymaga co najmniej trzech testów o różnych błędach', value: e?.intercept });
  }
  if (d.acc.done > 0) {
    const acc = d.acc, reps = fmtCount(acc.done, 'powtórzenia', 'powtórzeń', 'powtórzeń');
    out.push(
      { label: `szuflada: łączny efekt ze wszystkich testów (średnia z ${reps})`, text: `${f2(acc.sumAll / acc.done)} min`, value: acc.sumAll / acc.done, strong: true },
      { label: 'szuflada: efekt z testów w raporcie', text: acc.withPub > 0 ? `${f2(acc.sumPub / acc.withPub)} min` : 'żaden test nie trafił do raportu', value: acc.withPub > 0 ? acc.sumPub / acc.withPub : undefined, strong: true },
      { label: 'szuflada: prawdziwy efekt', text: `${f2(s.mu)} min` },
      { label: 'szuflada: testów w raporcie średnio', text: `${fmtFixed(acc.sumCount / acc.done, 1)} z ${fmtInt(s.tests)}` },
    );
  } else out.push({ label: 'szuflada', text: `przycisk „Szuflada: powtórz ${fmtInt(REPS_DRAWER)} razy” policzy średnie z całych archiwów` });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'widok', label: 'Widok', help: 'Wykres lasu albo wykres lejkowy (efekt × błąd każdego testu).', kind: 'choice', default: 'las', options: [{ value: 'las', label: 'wykres lasu' }, { value: 'lejek', label: 'wykres lejkowy' }] },
    { id: 'testy', label: 'Liczba testów', kind: 'slider', default: K, min: 2, max: MAX_TESTS, step: 1, format: (v) => fmtInt(v) },
    { id: 'efekt', label: 'Prawdziwy średni efekt', help: 'Średnia prawdziwych efektów wszystkich buildów (dodatkowe minuty gry na gracza w tygodniu).', kind: 'slider', default: WORLD_MEAN, min: -1, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'tau', label: 'τ: rozrzut prawdziwych efektów', help: '0: wszystkie buildy mają ten sam prawdziwy efekt.', kind: 'slider', default: WORLD_TAU, min: 0, max: 1.5, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'nmin', label: 'Graczy w grupie: najmniej', kind: 'slider', default: WORLD_MIN_N, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], values: N_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'nmax', label: 'Graczy w grupie: najwięcej', help: 'Gdy jest mniejsza niż „najmniej”, bierzemy „najmniej”.', kind: 'slider', default: WORLD_MAX_N, min: N_MAX_VALUES[0], max: N_MAX_VALUES[N_MAX_VALUES.length - 1], values: N_MAX_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'szansa', label: 'Szansa raportu testu nieistotnego', help: '1: do raportu trafia każdy test (brak szuflady). Test istotny z efektem dodatnim trafia zawsze.', kind: 'slider', default: 1, min: 0, max: 1, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'model', label: 'Model', kind: 'choice', default: 'losowe', options: [{ value: 'stały', label: 'efekt stały' }, { value: 'losowe', label: 'efekty losowe' }] },
    { id: 'prawda', label: 'Pokaż prawdę', help: 'Krótka kreska w każdym wierszu: prawdziwy efekt tego buildu; linia: prawdziwa średnia.', kind: 'toggle', default: false },
  ],
  init: (env) => worldOf(env, 0, settingsOf(env)),
  view, readouts,
  actions: [
    { id: 'nowe', label: 'Nowe archiwum', *run(d, env) { return worldOf(env, d.gen + 1, settingsOf(env)); } },
    {
      id: 'szuflada', label: `Szuflada: powtórz ${fmtInt(REPS_DRAWER)} razy`, progress: (d) => Math.min(1, d.acc.done / REPS_DRAWER),
      *run(d, env) {
        const s = d.settings, rng = env.rng(S_SAND_REPEAT * 100_000 + d.gen * 1000 + Math.floor(d.acc.done / REPS_DRAWER));
        const config = { studies: s.tests, trueEffect: s.mu, sd: SD_METRIC, minPerGroup: s.nMin, maxPerGroup: s.nMax, publishNonSignificant: s.chance };
        let acc = EMPTY_DRAWER_ACC;
        for (let i = 0; i < REPS_DRAWER / CHUNK; i++) {
          acc = drawerChunk(acc, CHUNK, rng, config);
          yield { ...d, acc };
        }
        return { ...d, acc };
      },
    },
  ],
  intro: `Domyślnie to świat z kroków: ${fmtInt(K)} testów, prawdziwy średni efekt ${fmtNum(WORLD_MEAN)}, τ = ${fmtNum(WORLD_TAU)}, ${fmtInt(WORLD_MIN_N)}–${fmtInt(WORLD_MAX_N)} graczy w grupie; wylosowane liczby różnią się od stałej tabeli z kroków. `
    + `Ustaw τ na 0 i porównaj efekt stały z efektami losowymi: zwykle się zbliżają. Zwiększ τ do 1,5: Q rośnie, a przedział dla następnego testu szerzy się szybciej niż przedział efektu. Włącz „Pokaż prawdę”. `
    + `Żeby zobaczyć szufladę, ustaw liczbę testów na ${fmtInt(MAX_TESTS)}, prawdziwy efekt na ${fmtNum(0.1)}, szansę raportu testu nieistotnego na ${fmtNum(0.1)} i naciśnij „Szuflada: powtórz ${fmtInt(REPS_DRAWER)} razy” (symulacja zakłada τ = 0). `
    + `W widoku lejkowym niebieskie kropki (testy w raporcie) leżą wtedy głównie po prawej stronie, a szare (pominięte) to testy bez wyraźnego dodatniego efektu: małe testy o efekcie bliskim zera albo ujemnym nie trafiły do raportu. Pole „Ziarno” pod sceną i „Nowe archiwum” losują wyniki od nowa. `
    + `Zakres przedziału dla następnego testu pojawia się od trzech testów.`,
};
