/**
 * Lekcja 13.S3 — studium: „Ruch przeniósł się z Galerii na Taras?”. Etapy: mapa minut → ruch testowy → udział czasu gry
 * → tasowanie sesji (Holm) → bilans stref → przepływy z Holu → pobyt na Tarasie (Kaplan–Meier) → odpowiedź.
 * Dane: dwa okresy po 400 sesji z `drawPlayerWorld` i jedna sesja testera w danych „po”. Stan to tylko etap i ziarno; dane, liczby i tasowanie
 * bierzemy z pamięci podręcznej modelu (drawData, factsOf, permOf), bo pełne dane (22 000 wizyt) w stanie spowalniają krok wstecz.
 */
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtSigned, krotnie } from '../../engine/format';
import type { ActorSpec, Dyn, Env, FormulaTerm, FormulaToken, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARE, DEFAULT_SEED_S3, GAL, HOL, N_PERIOD, SHUFFLES, TAR, TESTER_MIN, TUN, WAR, Z, clean, drawData, factsOf, permOf, stepNo,
  type Data, type Facts, type PermResult,
} from './model';
import { CAM, NAMES, forestActors, kmActors, legend, pct1, planActors, pts, scene, sec1, stageBar, table, waterfallActors, type PlanLook } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; seed: number }
/** Etap z danymi: to, czego używają obrazy i teksty. */
interface Full { phase: number; data: Data; perm: PermResult | null }
const full = (s: State, env: Env): Full => { const data = drawData(env); return { phase: s.phase, data, perm: s.phase >= 4 ? permOf(data, env) : null }; };
const setup = (env: Env): State => ({ phase: 0, seed: env.seed });
const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });
/** Składnik w procentach: wartość jako ułamek, napis jak na ekranie. */
const pterm = (label: string, pct: number, tag?: string): FormulaTerm => term(label, pct / 100, pct1(pct), tag);
const arrowTxt = (a: string, b: string): string => `${a} → ${b}`;
const maxOf = (xs: number[]): number => Math.max(...xs, 1e-9);
const OTHERS = [GAL, WAR, ARE, TUN, HOL];

// ───────────── obraz etapu ─────────────
function planOf(s: Full, f: Facts): PlanLook {
  const p = s.phase;
  if (p === 0) return { mode: 'pusty', values: [], texts: [], scaleMax: 1 };
  if (p <= 2) {
    const after = p === 1 ? f.minRaw : f.minA;
    return { mode: 'minuty', values: after.zone, texts: Z.map((_, z) => arrowTxt(fmtInt(f.minB.zone[z]), fmtInt(after.zone[z]))), scaleMax: maxOf([...f.minB.zone, ...f.minRaw.zone]),
      tester: p === 2 ? `tester: ${fmtInt(TESTER_MIN)} min, odrzucony` : null };
  }
  if (p === 3) return { mode: 'udzial', values: f.sA, texts: Z.map((_, z) => arrowTxt(pct1(f.sB[z]), pct1(f.sA[z]))), scaleMax: maxOf([...f.sB, ...f.sA]) };
  return { mode: 'roznica', values: f.d, texts: f.d.map((v) => pts(v)), scaleMax: maxOf(f.d.map(Math.abs)), sig: s.perm?.rejected ?? null,
    flows: p >= 6 ? { before: f.fB, after: f.fA } : null, accent: p === 8 ? [HOL, TAR] : [] };
}
const DIFF_LEGEND = ['Liczby: zmiana udziału w punktach procentowych.', 'Pomarańczowy: więcej po, niebieski: mniej, szary: nieistotne.'];
const LEGENDS: string[][] = [
  ['Prostokąty: strefy Stacji widziane z góry.'],
  ['Jasność: minuty po wdrożeniu (z sesją testera).', 'Liczby: minuty przed → po.'],
  ['Jasność: minuty po wdrożeniu, bez sesji testera.', 'Liczby: minuty przed → po.'],
  ['Jasność: udział czasu gry po wdrożeniu.', 'Liczby: udział przed → po; w tabeli * = średnia sesji.'],
  DIFF_LEGEND, DIFF_LEGEND,
  ['Strzałki: grubość = przejścia na godzinę gry po wdrożeniu,', 'kolor = zmiana (pomarańczowy: więcej, niebieski: mniej).'],
  DIFF_LEGEND,
  ['Obramowanie: Hol (decyzja) i Taras (dłuższe pobyty).', DIFF_LEGEND[0]],
];
const legends = (phase: number): ActorSpec[] => LEGENDS[phase].map((t, i) => ({ ...legend(t, -5.3 - 0.75 * i), id: `legenda-${i + 1}` }));
const CAPTIONS = [
  'Plan Stacji: Taras ma wyjście tylko do Holu, Galeria — do Holu i Warsztatu.',
  `Mapa minut z dwóch tygodni po wdrożeniu (${fmtCount(N_PERIOD, 'sesja', 'sesje', 'sesji')}) obok dwóch tygodni przed.`,
  `Jedna sesja testera: ${fmtCount(TESTER_MIN / 60, 'godzina', 'godziny', 'godzin')} bezczynności na Tarasie. Odrzucamy ją.`,
  'Udział czasu gry: minuty w strefie podzielone przez minuty wszystkich sesji.',
  'Słupek: zmiana udziału. Szary pas: zasięg szumu z tasowania sesji. Kreska: zmiana ± zasięg szumu.',
  'Bilans: przyrost Tarasu równa się sumie zmian pozostałych stref z przeciwnym znakiem.',
  'Strzałki przez drzwi: z Holu częściej na Taras, rzadziej do Galerii; Galeria i Taras nie mają wspólnych drzwi.',
  'Krzywe Kaplana–Meiera: jaka część wizyt na Tarasie trwa dłużej niż dany czas.',
  'Odpowiedź: decyzja w Holu i dłuższe pobyty, a nie przejście z Galerii.',
];

function tableOf(s: Full, f: Facts) {
  const p = s.phase;
  if (p === 1 || p === 2) {
    const after = p === 1 ? f.minRaw : f.minA;
    return [table('minuty', p === 1 ? 'minuty w strefach' : 'minuty bez testera', ['przed', 'po'],
      [...Z.map((_, z) => [NAMES[z], fmtInt(f.minB.zone[z]), fmtInt(after.zone[z])] as [string, string, string]), ['razem', fmtInt(f.minB.total), fmtInt(after.total)]], [TAR])];
  }
  if (p === 3) return [table('udzialy', 'udział czasu gry', ['przed', 'po', 'przed*', 'po*'], Z.map((_, z) => [NAMES[z], pct1(f.sB[z]), pct1(f.sA[z]), pct1(f.smB[z]), pct1(f.smA[z])] as [string, ...string[]]), [TAR, GAL])];
  if (p === 6) {
    const r = (z: number): [string, string, string] => [`Hol → ${NAMES[z]}`, pct1(f.fB.prop[HOL][z]), pct1(f.fA.prop[HOL][z])];
    return [table('przejscia', 'odsetek wyjść', ['przed', 'po'], [r(GAL), r(TAR), r(TUN), ['Galeria → Taras', 'brak drzwi', 'brak drzwi']], [1])];
  }
  if (p === 8) return [table('wniosek', 'w skrócie', ['przed', 'po'], [
    ['udział Tarasu', pct1(f.sB[TAR]), pct1(f.sA[TAR])], ['udział Galerii', pct1(f.sB[GAL]), pct1(f.sA[GAL])],
    ['Hol → Taras', pct1(f.fB.prop[HOL][TAR]), pct1(f.fA.prop[HOL][TAR])], ['mediana pobytu', sec1(f.wB.km), sec1(f.wA.km)]], [0])];
  return [];
}
function panelOf(s: Full, f: Facts) {
  if (s.phase === 4 && s.perm) return forestActors({ d: f.d, diffs: s.perm.diffs, k: s.perm.k, showCi: 1, sig: s.perm.rejected, counter: `${fmtInt(s.perm.k)} tasowań sesji`, title: 'zmiana udziału i zasięg szumu' });
  if (s.phase === 5) return waterfallActors(f.d);
  if (s.phase === 7) return kmActors(f.wB, f.wA);
  return [];
}
const viewFull = (s: Full): SceneSpec => {
  const f = factsOf(s.data);
  return scene([...stageBar(s.phase), ...planActors(planOf(s, f)), ...panelOf(s, f), ...legends(s.phase)], CAPTIONS[s.phase], tableOf(s, f), CAM);
};
/** Klatka tasowania: plan jak w etapie 3, panel z zasięgiem szumu z pierwszych k tasowań. */
function shuffleFrame(prev: Full, next: Full, t: number): SceneSpec {
  if (t <= 0) return viewFull(prev);
  if (t >= 1 || !next.perm) return viewFull(next);
  const f = factsOf(next.data), k = Math.max(1, Math.round(t * next.perm.k));
  return scene([...stageBar(next.phase), ...planActors(planOf(prev, f)),
    ...forestActors({ d: f.d, diffs: next.perm.diffs, k, showCi: 0, sig: null, counter: `${fmtInt(k)} tasowań sesji`, title: 'zmiana udziału i zasięg szumu' }), ...legends(4)], CAPTIONS[4], [], CAM);
}

// ───────────── liczby do tekstów ─────────────
const F = (s: Full): Facts => factsOf(s.data);
const nClean = (s: Full): number => clean(s.data.afterRaw).n;
const sig = (s: Full): number[] => (s.perm ? Z.map((_, z) => z).filter((z) => s.perm!.rejected[z]) : []);
const half = (s: Full, z: number): string => fmtFixed(s.perm!.half[z], 1);
const holmP = (v: number): string => (v < 0.001 ? '< 0,001' : fmtFixed(v, 3));
function zoneChange(f: Facts, z: number): string { return `${NAMES[z]} ${pct1(f.sB[z])} → ${pct1(f.sA[z])}`; }
/**
 * Wkłady do bilansu z dokładnych zmian udziałów (z sekund, nie z zaokrąglonych minut), w setnych punktu: strata strefy = dodatni wkład.
 * Zaokrąglenie do setnych metodą największych reszt, żeby pokazane wkłady sumowały się dokładnie do pokazanego przyrostu Tarasu
 * (każdy wkład różni się od dokładnej wartości o mniej niż 0,01).
 */
export function balanceOf(obs: readonly number[]): { tar: number; parts: Array<[number, number]> } {
  const target = Math.round(100 * obs[TAR]), exact = OTHERS.map((z) => -100 * obs[z]), cents = exact.map((v) => Math.round(v));
  let gap = target - cents.reduce((a, b) => a + b, 0);
  while (gap !== 0) {
    const dir = Math.sign(gap);
    let best = 0;
    cents.forEach((c, i) => { if ((exact[i] - c) * dir > (exact[best] - cents[best]) * dir) best = i; });
    cents[best] += dir; gap -= dir;
  }
  return { tar: target / 100, parts: OTHERS.map((z, i) => [z, cents[i] / 100] as [number, number]) };
}
const ZONE_GEN = ['Holu', 'Galerii', 'Warsztatu', 'Tarasu', 'Tunelu', 'Areny'];
/** Zdanie odpowiedzi o strefie (Galeria/Warsztat) zależne od wyniku testu z poprawką Holma. */
function zoneVerdict(s: Full, f: Facts, z: number): string {
  const v = `${pts(f.d[z])} punktu procentowego`, name = NAMES[z];
  if (!s.perm!.rejected[z]) {
    if (z === GAL) return `Zmiana Galerii (${v}) mieści się w szumie, więc o jej zmianie nie wnioskujemy${f.fA.prop[HOL][GAL] < f.fB.prop[HOL][GAL] ? '; przejścia z Holu i tak pokazują, że rzadziej się ją wybiera' : ''}.`;
    return `Zmiana ${ZONE_GEN[z]} (${v}) mieści się w szumie, więc o niej nie wnioskujemy.`;
  }
  if (f.d[z] > 0) return `${name} zyskał${z === GAL ? 'a' : ''} istotnie (${v}).`;
  return z === GAL ? `Galeria traci istotnie (${v}) przez mniejszy dopływ z Holu.` : `${name} traci istotnie (${v}) przez mniejszy dopływ z Galerii.`;
}

// ───────────── predykcje ─────────────
export const PREDICT_FIRST = '13s3-p-najpierw', PREDICT_ARENA = '13s3-p-arena';
const predictFirst: PredictTask = {
  kind: 'predykcja', id: PREDICT_FIRST, title: 'co sprawdzić najpierw', revealAt: 'tester',
  prompt: 'Mapa minut „po” pokazuje Taras dużo jaśniejszy niż „przed”. **Co sprawdzić najpierw?**',
  input: { type: 'choice', options: [
    { id: 'jednostki', text: 'czy mapa liczy minuty, czy udział czasu gry' },
    { id: 'nietypowe', text: 'czy w danych nie ma nietypowych sesji' },
    { id: 'test', text: 'czy różnica jest istotna (test)' },
  ] },
  hints: [
    'Każdy następny etap liczy na tych samych wierszach tabeli.',
    'Jeśli w tabeli siedzi coś, co nie jest graczem, zepsuje i normalizację, i test.',
    'Najpierw jakość danych (co jest wierszem, skąd przyszedł), potem jednostki, a test na końcu.',
  ],
  explanation: 'Najpierw nietypowe sesje: jedna sesja testera zmienia minuty, udziały i test. Jednostki mapy to blisko drugie miejsce, test ma sens dopiero na czystych danych.',
  reveal: (answer, state, env) => {
    const f = F(full(state as State, env));
    const share = `udział Tarasu z nią ${pct1(f.testerShare)}, bez niej ${pct1(f.sA[TAR])}`;
    if (answer === 'nietypowe') return { truthText: 'nietypowe sesje', verdict: 'trafione', comment: `Dobrze. W danych „po” siedzi sesja testera: ${fmtInt(TESTER_MIN)} min na Tarasie; ${share}.` };
    if (answer === 'jednostki') return { truthText: 'nietypowe sesje', verdict: 'blisko', comment: `Rozsądnie, to drugi krok. Ale normalizacja nie usunie testera: ${share}. Najpierw wiersze, potem jednostki.` };
    return { truthText: 'nietypowe sesje', verdict: 'daleko', comment: `Test na brudnych danych odpowie na złe pytanie: sesja testera dokłada ${fmtInt(TESTER_MIN)} min do Tarasu; ${share}.` };
  },
  samples: { correct: 'nietypowe', wrong: 'test' },
};
const predictArena: PredictTask = {
  kind: 'predykcja', id: PREDICT_ARENA, title: 'czy zmiana Areny jest istotna',
  prompt: 'Spójrz na zmianę udziału Areny w tabeli. **Czy po tasowaniu sesji (z poprawką na sześć stref) okaże się istotna?**',
  input: { type: 'choice', options: [{ id: 'tak', text: 'tak, istotna' }, { id: 'nie', text: 'nie, mieści się w szumie' }] },
  hints: [
    'Pomyśl, jak bardzo różnią się sesje z Areną i bez niej.',
    'Część graczy w ogóle nie chodzi do Areny, a ci, którzy chodzą, spędzają tam długie minuty: udział Areny skacze między sesjami.',
    'Duży rozrzut między sesjami = szeroki zasięg szumu; mała zmiana w środku takiego zasięgu nie jest istotna.',
  ],
  explanation: 'Arena ma najszerszy zasięg szumu ze wszystkich stref, bo sesje z Areną i bez niej bardzo się różnią; zmiana, która mieści się w tym zasięgu, nie jest istotna.',
  reveal: (answer, state, env) => {
    const s = full(state as State, env), f = F(s), truth = s.perm!.rejected[ARE] ? 'tak' : 'nie';
    const base = `Arena ${pts(f.d[ARE])} punktu procentowego przy zasięgu szumu ±${half(s, ARE)} (Taras: ±${half(s, TAR)}).`;
    if (answer === truth) return { truthText: truth === 'nie' ? 'nieistotna' : 'istotna (w tym losowaniu)', verdict: 'trafione', comment: truth === 'nie' ? `Dobrze. ${base}` : `${base} W tym losowaniu zmiana wyszła poza szum, choć zwykle Arena w nim zostaje.` };
    return { truthText: truth === 'nie' ? 'nieistotna' : 'istotna (w tym losowaniu)', verdict: 'daleko', comment: truth === 'nie' ? `${base} Sesje z Areną i bez niej bardzo się różnią, więc szum jest szeroki.` : `${base} Typowo Arena mieści się w szumie; to losowanie jest wyjątkiem.` };
  },
  samples: { correct: 'nie', wrong: 'tak' },
};

// ───────────── kroki ─────────────
const go = (phase: number) => (s: Full): Full => ({ ...s, phase });
const stepsFull: Array<Step<Full>> = [
  { id: 'mapa', title: 'Mapa minut', predict: predictFirst,
    what: (s) => {
      const f = F(s), m = f.minB.zone, r = f.minRaw.zone;
      return `Mapa ciepła „minuty w strefach”: Taras ${fmtInt(m[TAR])} min przed i ${fmtInt(r[TAR])} min po, czyli ${krotnie(r[TAR] / m[TAR])} więcej. Galeria ${fmtInt(m[GAL])} → ${fmtInt(r[GAL])} min (${r[GAL] < m[GAL] ? 'ciemniejsza' : 'nie ciemniejsza'}).`;
    },
    why: 'Zanim cokolwiek policzymy, sprawdzamy jakość danych (lekcja 13.4, rodziny A i B): co jest wierszem tabeli i jak dane do niej trafiły.',
    formulas: (s) => {
      const f = F(s), b = f.minB.zone[TAR], a = f.minRaw.zone[TAR];
      return [{ result: term('ile razy więcej minut na Tarasie', a / b, fmtFixed(a / b, 1), 'taras'), expr: [term('minuty na Tarasie po', a, fmtInt(a), 'taras'), '/', term('minuty na Tarasie przed', b, fmtInt(b), 'taras')] }];
    },
    apply: go(1) },
  { id: 'tester', title: 'Ruch testowy',
    what: (s) => {
      const f = F(s), dom = TESTER_MIN / f.minRaw.zone[TAR];
      return `Na liście kont testowych jest jedna sesja z danych „po”: ${fmtInt(TESTER_MIN)} min (6 godzin) bez ruchu na Tarasie. To [[ruch testowy]] (bot and tester traffic): tester nie jest graczem. Sama ta sesja daje ${fmtFixed(100 * dom, 0)}% minut Tarasu — tak wygląda [[dominacja sesji]]. Po jej usunięciu Taras ma ${fmtInt(f.minA.zone[TAR])} min, a udział ${pct1(f.sA[TAR])} zamiast ${pct1(f.testerShare)}.`;
    },
    why: 'Jedna sesja potrafi zrobić z mapy minut mapę jednego testera. Od tej chwili liczymy bez niej.',
    formulas: (s) => {
      const f = F(s), t = f.minA.zone[TAR], tot = f.minA.total;
      const withT: LiveFormula = { result: pterm('udział Tarasu z testerem', f.testerShare, 'tester'),
        expr: ['(', term('minuty Tarasu bez testera', t, fmtInt(t), 'taras'), '+', term('minuty testera', TESTER_MIN, fmtInt(TESTER_MIN), 'tester'), ')', '/', '(', term('minuty wszystkich sesji bez testera', tot, fmtInt(tot)), '+', term('minuty testera', TESTER_MIN, fmtInt(TESTER_MIN), 'tester'), ')'] };
      const without: LiveFormula = { result: pterm('udział Tarasu bez testera', f.sA[TAR], 'taras'), expr: [term('minuty Tarasu', t, fmtInt(t), 'taras'), '/', term('minuty wszystkich sesji', tot, fmtInt(tot))] };
      return [withT, without];
    },
    apply: go(2) },
  { id: 'udzial', title: 'Normalizacja: udział czasu gry',
    what: (s) => {
      const f = F(s);
      return `Liczymy udział czasu gry: minuty w strefie / minuty wszystkich sesji. ${zoneChange(f, TAR)}, ${zoneChange(f, GAL)}. Sprawdzenie odporności: średnia udziałów sesji (każda sesja waży tyle samo) daje Taras ${pct1(f.smB[TAR])} → ${pct1(f.smA[TAR])} i Galerię ${pct1(f.smB[GAL])} → ${pct1(f.smA[GAL])}.`;
    },
    why: 'Minuty rosną z liczbą i długością sesji. Udział odpowiada na pytanie „gdzie gracze spędzają swój czas” i nie zależy od tego, ile było sesji. Oba sposoby liczenia dają ten sam kierunek zmian.',
    formulas: (s) => {
      const f = F(s);
      return ([['przed', f.minB, f.sB], ['po', f.minA, f.sA]] as const).map(([when, m, sh]) => ({
        result: pterm(`udział Tarasu ${when}`, sh[TAR], 'taras'),
        expr: [term(`minuty na Tarasie ${when}`, m.zone[TAR], fmtInt(m.zone[TAR]), 'taras'), '/', term(`minuty wszystkich sesji ${when}`, m.total, fmtInt(m.total))] }));
    },
    apply: go(3) },
  { id: 'test', title: 'Test różnicy: tasowanie sesji', predict: predictArena,
    what: (s) => {
      const f = F(s), sg = sig(s), row = (z: number): string => `${NAMES[z]} ${pts(f.d[z])} ± ${half(s, z)}`;
      return `Tasujemy etykiety „przed” i „po” między ${fmtInt(N_PERIOD + nClean(s))} sesjami ${fmtInt(SHUFFLES)} razy ([[test permutacyjny]]). Jednostką jest sesja, nie wizyta ani próbka — inaczej [[pseudoreplikacja]]. Zmiana ± zasięg szumu (95% tasowań), w punktach procentowych: ${row(TAR)}, ${row(GAL)}, ${row(WAR)}, ${row(ARE)}. Po [[procedura Holma|poprawce Holma]] na sześć stref istotne zostają: ${sg.length ? fmtList(sg.map((z) => NAMES[z])) : 'żadna strefa'}.`;
    },
    why: (s) => `Tylko zmiana większa niż szum sesji mówi o przesunięciu ruchu. Arena ma zasięg szumu ±${half(s, ARE)}, bo sesje z Areną i bez niej bardzo się różnią.`,
    formulas: (s) => {
      const p = s.perm!, ext = Math.round(p.p[TAR] * (p.k + 1)) - 1;
      return [{ result: term('wartość p dla Tarasu', p.p[TAR], fmtFixed(p.p[TAR], 3), 'taras'),
        expr: ['(', term('tasowania co najmniej tak skrajne', ext, fmtInt(ext)), '+', term('jeden', 1, '1'), ')', '/', '(', term('liczba tasowań', p.k, fmtInt(p.k)), '+', term('jeden', 1, '1'), ')'],
        note: `Po poprawce Holma: Taras ${holmP(p.holm[TAR])}, Galeria ${holmP(p.holm[GAL])}, Warsztat ${holmP(p.holm[WAR])}, Arena ${holmP(p.holm[ARE])}.` }];
    },
    apply: go(4),
    animate: { duration: 2.5, lead: `Tasujemy etykiety „przed” i „po” między sesjami, ${fmtInt(SHUFFLES)} razy.`, frame: (prev, next, t) => shuffleFrame(prev, next, t) } },
  { id: 'bilans', title: 'Skąd przyszedł przyrost',
    what: (s) => {
      const b = balanceOf(s.perm!.obs), gal = b.parts.find(([z]) => z === GAL)![1], war = -b.parts.find(([z]) => z === WAR)![1];
      const galText = gal > 0 ? `Strata Galerii pokrywa ${fmtFixed((100 * gal) / b.tar, 0)}% przyrostu Tarasu.` : `Galeria nic nie straciła (zmiana ${fmtSigned(-gal, 2)} punktu procentowego).`;
      return `Udziały zawsze sumują się do 100%, więc przyrost Tarasu (${fmtSigned(b.tar, 2)} punktu procentowego) musi się równać sumie zmian pozostałych stref z przeciwnym znakiem. ${galText} Zmiana Warsztatu to ${fmtSigned(war, 2)} punktu procentowego${war < 0 ? ', choć z Tarasu nie ma do niego żadnego przejścia' : ''}. Zmiany liczymy tu z dokładnych minut, z dokładnością do setnych; w tabeli i na planie są różnice zaokrąglonych udziałów, więc mogą się różnić o 0,1.`;
    },
    why: `Bilans mówi, kto stracił, ale nie mówi, którędy ruch poszedł. W kroku ${stepNo('przeplywy')} sprawdzimy drogi.`,
    formulas: (s) => {
      const { tar, parts } = balanceOf(s.perm!.obs), expr: FormulaToken[] = [];
      parts.forEach(([z, v], i) => {
        if (i > 0) expr.push(v < 0 ? '−' : '+');
        expr.push(term(`${v < 0 ? 'zysk' : 'strata'} ${ZONE_GEN[z]}`, i > 0 ? Math.abs(v) : v, fmtFixed(i > 0 ? Math.abs(v) : v, 2), Z[z]));
      });
      return [{ result: term('przyrost Tarasu', tar, fmtFixed(tar, 2), 'taras'), expr, note: 'Strata strefy wchodzi z plusem, zysk (np. Holu) z minusem. Zmiany z dokładnością do setnych; w tabeli zaokrąglone do 0,1.' }];
    },
    apply: go(5) },
  { id: 'przeplywy', title: 'Przepływy: tabela przejść',
    what: (s) => {
      const f = F(s), gw = (x: Facts['fB']): number => x.counts[GAL][WAR] / x.hours;
      return `Liczymy [[tabela przejść|tabelę przejść]] i rysujemy [[diagram przepływów]]. Z Holu na Taras: ${pct1(f.fB.prop[HOL][TAR])} → ${pct1(f.fA.prop[HOL][TAR])} wyjść; z Holu do Galerii: ${pct1(f.fB.prop[HOL][GAL])} → ${pct1(f.fA.prop[HOL][GAL])}; z Galerii na Taras: ${fmtInt(f.fA.counts[GAL][TAR])} przejść, bo nie ma tam drzwi. Przejścia Galeria → Warsztat: ${fmtFixed(gw(f.fB), 1)} → ${fmtFixed(gw(f.fA), 1)} na godzinę gry.`;
    },
    why: 'Przepływy pokazują mechanizm: zmieniła się decyzja w Holu. Galeria traci, bo mniej graczy wybiera ją w Holu; Warsztat traci, bo dochodzi się do niego głównie przez Galerię.',
    formulas: (s) => {
      const f = F(s), c = f.fA.counts[HOL][TAR], all = f.fA.exits[HOL];
      return [{ result: pterm('odsetek wyjść Hol → Taras po', f.fA.prop[HOL][TAR], 'przejscia'),
        expr: [term('przejścia Hol → Taras', c, fmtInt(c), 'przejscia'), '/', term('wszystkie wyjścia z Holu', all, fmtInt(all))] }];
    },
    apply: go(6) },
  { id: 'pobyt', title: 'Czas pobytu na Tarasie',
    what: (s) => {
      const f = F(s);
      return `Wizyta urwana końcem sesji mówi tylko „co najmniej tyle” — to [[cenzurowanie]]. [[krzywa Kaplana–Meiera|Krzywa Kaplana–Meiera]] uwzględnia takie wizyty. Mediana [[czas przebywania|czasu przebywania]] na Tarasie: ${sec1(f.wB.km)} → ${sec1(f.wA.km)}; z samych zakończonych wizyt ${sec1(f.wB.naive)} → ${sec1(f.wA.naive)}. Urwanych jest mało: ${fmtInt(f.wB.censored)} z ${fmtInt(f.wB.visits)} wizyt przed i ${fmtInt(f.wA.censored)} z ${fmtInt(f.wA.visits)} po.`;
    },
    why: 'Wizyty na Tarasie są krótkie w porównaniu z sesją, więc urwanych jest niewiele i obie mediany są blisko. Przyrost Tarasu ma więc dwa źródła: więcej wejść z Holu i dłuższe pobyty przy punkcie widokowym.',
    formulas: (s) => {
      const w = F(s).wA, r = (100 * w.censored) / w.visits;
      return [{ result: pterm('odsetek urwanych wizyt po', r, 'po'), expr: [term('wizyty urwane', w.censored, fmtInt(w.censored), 'po'), '/', term('wszystkie wizyty na Tarasie', w.visits, fmtInt(w.visits))] }];
    },
    apply: go(7) },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const f = F(s);
      return `Taras zyskał ${fmtFixed(f.d[TAR], 1)} punktu procentowego udziału czasu gry (${pct1(f.sB[TAR])} → ${pct1(f.sA[TAR])}). Nie dlatego, że gracze przechodzą z Galerii na Taras (nie ma tam drzwi), tylko dlatego, że w Holu częściej wybierają Taras (${pct1(f.fB.prop[HOL][TAR])} → ${pct1(f.fA.prop[HOL][TAR])}) i zostają tam dłużej (mediana ${sec1(f.wB.km)} → ${sec1(f.wA.km)}). ${zoneVerdict(s, f, GAL)} ${zoneVerdict(s, f, WAR)}`;
    },
    why: 'Projektant Galerii dostaje odpowiedź z mechanizmem: Galeria traci przez zmienioną decyzję w Holu, a nie przez przejścia Galeria → Taras. Czy tę decyzję zmienił drogowskaz, czy atrakcyjność punktu widokowego, te dane nie rozstrzygają: obie zmiany weszły razem w buildzie 1.7, a porównanie przed/po nie ma grupy kontrolnej (lekcja 11.4). Rozdzielić je może dopiero wariant, w którym jest tylko jedna z nich.',
    formulas: (s) => {
      const f = F(s);
      return [{ result: term('przyrost udziału Tarasu (punkty procentowe)', f.d[TAR], fmtFixed(f.d[TAR], 1), 'taras'),
        expr: [term('udział Tarasu po (%)', f.sA[TAR], fmtFixed(f.sA[TAR], 1), 'taras'), '−', term('udział Tarasu przed (%)', f.sB[TAR], fmtFixed(f.sB[TAR], 1), 'taras')] }];
    },
    apply: go(8) },
];

/** Kroki na małym stanie: teksty, wzory i klatki dostają etap z danymi z pamięci modelu. */
const lift = <T>(d: Dyn<Full, T>): Dyn<State, T> => (typeof d === 'function' ? (s: State, env: Env) => (d as (x: Full, e: Env) => T)(full(s, env), env) : d);
const steps: Array<Step<State>> = stepsFull.map((st, k) => ({
  ...st, what: lift(st.what), why: lift(st.why),
  formulas: st.formulas && ((s: State, env: Env) => st.formulas!(full(s, env), env)),
  apply: (s: State): State => ({ ...s, phase: k + 1 }),
  animate: st.animate && { duration: st.animate.duration, lead: st.animate.lead === undefined ? undefined : lift(st.animate.lead),
    frame: (p: State, n: State, t: number, env: Env) => st.animate!.frame(full(p, env), full(n, env), t, env) },
}));
const view = (s: State, env: Env): SceneSpec => viewFull(full(s, env));

const lesson: Lesson<State> = {
  id: '13.S3', title: 'Ruch przeniósł się z Galerii na Taras?', part: 13, level: 'rdzeń', requires: ['12.4', '12.6'], defaultSeed: DEFAULT_SEED_S3,
  question: (s, env) => {
    const f = F(full(s, env)), g = f.minRaw.zone[GAL] < f.minB.zone[GAL];
    return `**Taras świeci na mapie po buildzie 1.7. Skąd przyszli ci gracze?**\n\nBuild 1.7 dodał na Tarasie punkt widokowy i drogowskaz w Holu. Mapa ciepła „minuty w strefach” z dwóch tygodni po wdrożeniu (${fmtCount(N_PERIOD, 'sesja', 'sesje', 'sesji')}) pokazuje Taras dużo jaśniejszy niż przed (${fmtCount(N_PERIOD, 'sesja', 'sesje', 'sesji')}), a Galerię ${g ? 'ciemniejszą' : 'nie ciemniejszą'}. Projektant Galerii pyta: „czy Taras zabrał nam graczy?”. Ile ruchu naprawdę przybyło na Tarasie, skąd przyszedł i którędy?`;
  },
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
