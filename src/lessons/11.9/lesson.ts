import { ease, lerp } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ARENA_SD, ARENA_TREND, DAYS, DEFAULT_SEED_X, DONORS, GAL, MIX_GAL, MIX_TUN, STREAM_DATA, T0, TUN,
  didTable, drawWorld, expected, fitOf, fitShown, fitWith, meanOf, pathAt, placeboOf, rnd, synthOf, weightPath,
  type DidRow, type DidTable, type Fit, type Placebo, type World,
} from './model';
import { F_STEP, LOOK0, mixLook, sceneOf, type Look, type SceneData } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  w: World;
  /** Sobowtór z wag dobranych z danych (tylko okres przed). */
  fit: Fit;
  /** Sobowtór z wag wpisanych na próbę (krok 2). */
  manual: ReturnType<typeof fitWith>;
  path: number[][] | null;
  pl: Placebo | null;
}
export const STEP_ORDER = ['zadna', 'sobowtor', 'dopasowanie', 'efekt', 'placebo', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
export const PREDICT_EFFECT = '11.9-p-efekt';
export const MANUAL_WEIGHTS = DONORS.map((_, j) => (j === GAL ? MIX_GAL : j === TUN ? MIX_TUN : 0));

// ── zapis liczb ──
const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3), f4 = (x: number): string => fmtFixed(x, 4);
const ms = (x: number): string => `${f2(x)} ms`;
const par = (x: number): string => (x < 0 ? `(${f2(x)})` : f2(x));
const term = (label: string, value: number, text: string): FormulaTerm => ({ label, value, text });
const J = DONORS.length, BEFORE_WEEKS = T0 / 7, AFTER_WEEKS = (DAYS - T0) / 7, MID_GAP = DAYS / 2;
const EXP = expected(), EXP_TABLE = didTable(EXP);
const EXP_EFFECT = rnd(meanOf(EXP.arena, T0, DAYS) - meanOf(EXP.truth, T0, DAYS), 2);
const EXP_NO_CHANGE = rnd(meanOf(EXP.truth, T0, DAYS), 2);
const EXP_REL = rnd((EXP_EFFECT / EXP_NO_CHANGE) * 100, 1);
const rowOf = (t: DidTable, id: string): DidRow => t.rows.find((r) => r.id === id)!;
const dirWord = (x: number): string => (x < 0 ? 'niżej' : 'wyżej');

const setup = (env: Env): State => {
  const w = drawWorld(env.rng(STREAM_DATA));
  return { phase: 0, w, fit: fitOf(w), manual: fitWith(w, MANUAL_WEIGHTS), path: null, pl: null };
};

// ── wygląd faz ──
const CAPTIONS = [
  'Kropki: Arena (przed wdrożeniem niebieskie, po pomarańczowe). Cienkie szare linie: pięć stref bez zmiany. Szare pasy to weekendy.',
  'Tabela pod wykresem: o ile zmieniła się każda strefa i co wychodzi z różnicy w różnicach z każdą z nich osobno.',
  'Linia w kolorze akcentu: sobowtór przed wdrożeniem z wag wpisanych na próbę (słupki wag po lewej). Po prawej luka Arena − sobowtór.',
  'Wagi dobrane z danych z okresu przed. Linia w kolorze akcentu i luka po prawej dotyczą tylko dni przed wdrożeniem.',
  'Przerywana linia w kolorze akcentu: sobowtór po wdrożeniu, czyli świat bez zmiany. Pomarańczowe kropki po prawej: luka w dniach po; pomarańczowa kreska: jej średnia.',
  'Słupki po lewej: stosunek błędu po do błędu przed dla Areny i dla każdego dawcy, który udaje Arenę.',
  'Odpowiedź: mieszanka dawców, błąd dopasowania przed i średnia luka po wdrożeniu.',
];
function lookOf(p: number, s: State, env: Env): Look {
  const truth = env.params.prawda === true ? 1 : 0, cap = (i: number): string => CAPTIONS[i] + (p >= 4 && truth ? ' Przerywana szara: prawda z generatora, tylko w symulacji.' : '');
  if (p <= 1) return { ...LOOK0, overlay: p === 1 ? tableOf(didTable(s.w)) : null, caption: cap(p) };
  if (p <= 3) return { ...LOOK0, synth: 1, caption: cap(p) };
  if (p === 4 || p === 6) return { ...LOOK0, synth: 1, post: 1, truth, caption: cap(p === 4 ? 4 : 6) };
  return { ...LOOK0, synth: 1, post: 1, truth, ratio: 1, ratioCount: J + 1, caption: cap(5) };
}
function dataOf(s: State, p: number): SceneData {
  const f = p === 2 ? s.manual : s.fit;
  return { w: s.w, weights: Array.from(f.weights), synth: Array.from(f.synthetic), gap: Array.from(f.gap), focus: -1, ratios: p >= 5 && s.pl ? s.pl.ratios : null };
}
const sceneFor = (s: State, env: Env, p = s.phase): SceneSpec => sceneOf(F_STEP, dataOf(s, p), lookOf(p, s, env));
const view = (s: State, env: Env): SceneSpec => sceneFor(s, env);

function tableOf(t: DidTable): OverlaySpec {
  return {
    kind: 'table', id: 'tabela', placement: 'bottom', title: 'Każdy dawca osobno [ms]', columns: ['zmiana (po − przed)', 'różnica w różnicach'],
    rows: [
      { header: 'Arena', cells: [{ text: f2(t.arenaChange) }, { text: '—' }] },
      ...t.rows.map((r, j) => ({ header: r.name, cells: [{ text: f2(r.change) }, { text: f2(r.did), strong: j === t.lowest || j === t.highest }] })),
    ],
  };
}

// ── wzory ──
const didF = (t: DidTable, r: DidRow): LiveFormula => ({
  result: term(`różnica w różnicach z ${r.ins}`, r.did, f2(r.did)),
  expr: [term('zmiana Areny', t.arenaChange, f2(t.arenaChange)), '−', term(`zmiana ${r.gen}`, r.change, par(r.change))],
});
const day0F = (s: State): LiveFormula => {
  const g = rnd(s.w.donors[GAL][0], 2), t = rnd(s.w.donors[TUN][0], 2);
  return {
    result: term('sobowtór w dniu 0 (poniedziałek)', rnd(MIX_GAL * g + MIX_TUN * t, 2), f2(rnd(MIX_GAL * g + MIX_TUN * t, 2))),
    expr: [term('waga Galerii', MIX_GAL, fmtNum(MIX_GAL, 1)), '×', term('Galeria w dniu 0', g, f2(g)), '+', term('waga Tunelu', MIX_TUN, fmtNum(MIX_TUN, 1)), '×', term('Tunel w dniu 0', t, f2(t))],
  };
};
const rateF = (): LiveFormula => {
  const g = DONORS[GAL].trend, t = -DONORS[TUN].trend, r = rnd(MIX_GAL * g - MIX_TUN * t, 3);
  return {
    result: term('tempo zmian sobowtóra (ms na dzień)', r, f3(r)),
    expr: [term('waga Galerii', MIX_GAL, fmtNum(MIX_GAL, 1)), '×', term('tempo Galerii (ms na dzień)', g, f2(g)), '−', term('waga Tunelu', MIX_TUN, fmtNum(MIX_TUN, 1)), '×', term('tempo spadku Tunelu (ms na dzień)', t, f2(t))],
  };
};
const msqF = (s: State): LiveFormula => {
  const r = fitShown(s.fit, s.w.t0).pre;
  return { result: term('średni kwadrat luki przed', r.msq, f4(r.msq)), expr: [term('suma kwadratów luki przed', r.ssq, f2(r.ssq)), '/', term('liczba dni przed', s.w.t0, fmtInt(s.w.t0))] };
};
const errF = (s: State): LiveFormula => {
  const r = fitShown(s.fit, s.w.t0).pre;
  return { result: term('błąd dopasowania przed', r.err, f2(r.err)), expr: ['√', term('średni kwadrat luki przed', r.msq, f4(r.msq))] };
};
const effectF = (s: State): LiveFormula => {
  const p = fitShown(s.fit, s.w.t0).p;
  return { result: term('efekt (średnia luka po)', p.effect, f2(p.effect)), expr: [term('suma luk po', p.total, f2(p.total)), '/', term('liczba dni po', p.days, fmtInt(p.days))] };
};
const relF = (s: State): LiveFormula => {
  const p = fitShown(s.fit, s.w.t0).p;
  return { result: term('efekt względny', p.relPct / 100, `${fmtFixed(p.relPct, 1)}%`), expr: [term('suma efektów', p.total, f2(p.total)), '/', term('suma sobowtóra po', p.synthTotal, f2(p.synthTotal))] };
};
const ratioF = (s: State): LiveFormula => {
  const sh = fitShown(s.fit, s.w.t0);
  return { result: term('stosunek błędów Areny', sh.ratio, f2(sh.ratio)), expr: [term('błąd po', sh.post.err, f2(sh.post.err)), '/', term('błąd przed', sh.pre.err, f2(sh.pre.err))] };
};
const pF = (s: State): LiveFormula => {
  const pl = s.pl!, k = 1 + pl.extreme, m = 1 + s.w.donors.length;
  return {
    result: term('p placebo', pl.pValue, f2(pl.pValue)),
    expr: ['(1 +', term('liczba dawców ze stosunkiem nie mniejszym niż Arena', pl.extreme, fmtInt(pl.extreme)), ') / (1 +', term('liczba dawców', s.w.donors.length, fmtInt(s.w.donors.length)), ')'],
    note: `(1 + ${fmtInt(pl.extreme)}) / (1 + ${fmtInt(s.w.donors.length)}) = ${fmtInt(k)} / ${fmtInt(m)}`,
  };
};

// ── predykcja ──
export function effectVerdict(g: number, truth: number, naive: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.min(Math.abs(g - truth), Math.abs(g - EXP_EFFECT));   // typ zgodny z rachunkiem bez szumu też jest trafiony
  if (Math.abs(g - naive) < d) return 'daleko';   // naiwne przed/po — nazwana pomyłka, nigdy „blisko”
  if (d <= 0.15) return 'trafione';
  return d <= 0.4 ? 'blisko' : 'daleko';
}
const SAMPLE = ((): { effect: number; naive: number } => {
  const s = setup(makeEnv(DEFAULT_SEED_X, {}));
  return { effect: fitShown(s.fit, s.w.t0).p.effect, naive: didTable(s.w).arenaChange };
})();
const predictEffect: PredictTask = {
  kind: 'predykcja', id: PREDICT_EFFECT, title: 'Efekt z luki po wdrożeniu',
  prompt: 'Sobowtór jest dobrany. **Jaki średni efekt pokaże luka Arena − sobowtór w dniach po wdrożeniu?** Ustaw suwak (ms; minus znaczy, że Arena jest niżej niż jej sobowtór).',
  input: { type: 'slider', min: -2.5, max: 1, step: 0.05, format: (v) => `${fmtSigned(v, 2)} ms` },
  hints: [
    'Sobowtór ma opisywać Arenę bez zmiany. Czy świat bez zmiany po wdrożeniu leży na tej samej wysokości co przed?',
    `Mieszanka dawców rośnie w tempie ${f3(rnd(ARENA_TREND, 3))} ms na dzień, a środki okresów przed i po dzieli ${fmtInt(MID_GAP)} dni. O tyle sam wzrost podnosi świat bez zmiany.`,
    `wzrost świata bez zmiany = ${f3(rnd(ARENA_TREND, 3))} × ${fmtInt(MID_GAP)} = ${f2(rnd(ARENA_TREND * MID_GAP, 2))} ms. W generatorze bez szumu zmiana Areny to ${f2(EXP_TABLE.arenaChange)} ms, więc efekt = zmiana Areny − wzrost świata bez zmiany = ${f2(EXP_TABLE.arenaChange)} − ${f2(rnd(ARENA_TREND * MID_GAP, 2))} = ${f2(rnd(EXP_TABLE.arenaChange - rnd(ARENA_TREND * MID_GAP, 2), 2))} ms; z danych wyjdzie w pobliżu tej liczby.`,
  ],
  explanation: `Efekt to średnia luki Arena − sobowtór po wdrożeniu. Sobowtór przedłuża tempo zmian dawców, więc po wdrożeniu leży wyżej niż przed, a naiwne przed/po (${ms(EXP_TABLE.arenaChange)} w generatorze) tego wzrostu nie odejmuje.`,
  reveal: (answer, state) => {
    const s = state as State, e = fitShown(s.fit, s.w.t0).p.effect, nai = didTable(s.w).arenaChange, g = Number(answer), v = effectVerdict(g, e, nai);
    const comment = v === 'trafione'
      ? `Dobrze. Bez zmiany Arena wzrosłaby razem z sobowtórem o ok. ${fmtNum(rnd(ARENA_TREND * MID_GAP, 1), 1)} ms, więc efekt jest silniejszy (bardziej ujemny) niż naiwne przed/po.${Math.abs(g - e) > 0.15 ? ` W tym losowaniu wyszło ${ms(e)}, bo szum dawców i Areny przesuwa wynik; rachunek bez szumu daje ${ms(EXP_EFFECT)}.` : ''}`
      : Math.abs(g - nai) < Math.abs(g - e) ? `To prawie naiwne przed/po (${ms(nai)}). Ono porównuje Arenę po wdrożeniu z jej poziomem sprzed. Sobowtór pokazuje, że bez zmiany Arena stałaby wyżej niż przed.`
        : 'Kierunek dobry, ale policz średnią z całego okresu po: luka zmienia się z dnia na dzień i liczy się jej średnia.';
    return { truthText: `${ms(e)} (w generatorze, bez szumu: ${ms(EXP_EFFECT)})`, verdict: v, comment };
  },
  samples: { correct: Math.round(SAMPLE.effect * 20) / 20, wrong: SAMPLE.naive },
};

// ── kroki ──
const animated = (frame: (prev: State, next: State, t: number, env: Env) => SceneSpec) => (prev: State, next: State, t: number, env: Env): SceneSpec =>
  (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : frame(prev, next, t, env));
const fmtW = (x: number): string => fmtFixed(x, 2);

const steps: Array<Step<State>> = [
  {
    id: 'zadna', title: 'Żadna strefa nie pasuje',
    what: (s) => {
      const t = didTable(s.w), lo = t.rows[t.lowest], hi = t.rows[t.highest];
      return `Liczymy [[różnica w różnicach|różnicę w różnicach]] z każdą strefą bez zmiany osobno: zmiana Areny (średnia po − średnia przed) minus zmiana strefy. Zmiana Areny wynosi ${ms(t.arenaChange)}. Wyniki idą od ${f2(lo.did)} (${lo.name}) do ${fmtSigned(hi.did, 2)} (${hi.name}) ms. Oczekiwane z generatora: ${rowOf(EXP_TABLE, 'galeria').name} ${f2(rowOf(EXP_TABLE, 'galeria').did)}, ${rowOf(EXP_TABLE, 'tunel').name} ${fmtSigned(rowOf(EXP_TABLE, 'tunel').did, 2)} ms.`;
    },
    why: `[[założenie równoległych trendów|Założenie równoległych trendów]] z lekcji 11.8 pęka dla każdej strefy z osobna: Galeria zwalnia, Tunel przyspiesza, Hol stoi w miejscu. Każdy wybór daje inną odpowiedź, więc zamiast szukać jednej strefy podobnej do Areny złożymy ją z kilku (krok ${stepNo('sobowtor')}).`,
    formulas: (s) => { const t = didTable(s.w); return [didF(t, t.rows[t.lowest]), didF(t, t.rows[t.highest])]; },
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'sobowtor', title: 'Sobowtór jako mieszanka',
    what: (s) => `Składamy [[syntetyczna grupa kontrolna|syntetyczną grupę kontrolną]] (synthetic control), w skrócie „sobowtóra” Areny. [[dawca|Dawca]] (donor) to strefa, która zmiany nie dostała i może wejść do mieszanki. Wartość sobowtóra w każdym dniu to [[średnia ważona]] dawców: sobowtór dnia = suma (waga dawcy × wartość dawcy tego dnia), wagi są nieujemne i sumują się do 1. Na próbę wpisujemy wagę ${fmtNum(MIX_GAL, 1)} Galerii i ${fmtNum(MIX_TUN, 1)} Tunelu. Dzień 0 (poniedziałek) w tym losowaniu: ${fmtNum(MIX_GAL, 1)} × ${f2(rnd(s.w.donors[GAL][0], 2))} + ${fmtNum(MIX_TUN, 1)} × ${f2(rnd(s.w.donors[TUN][0], 2))} = ${f2(day0F(s).result.value)} ms. Bez szumu: ${fmtNum(MIX_GAL, 1)} × ${fmtNum(EXP.donors[GAL][0], 1)} = ${f2(rnd(MIX_GAL * EXP.donors[GAL][0], 2))} i ${fmtNum(MIX_TUN, 1)} × ${fmtNum(EXP.donors[TUN][0], 1)} = ${f2(rnd(MIX_TUN * EXP.donors[TUN][0], 2))}, razem ${f2(rnd(MIX_GAL * EXP.donors[GAL][0], 2))} + ${f2(rnd(MIX_TUN * EXP.donors[TUN][0], 2))} = ${f2(rnd(MIX_GAL * EXP.donors[GAL][0] + MIX_TUN * EXP.donors[TUN][0], 2))} ms.`,
    why: `Tempa zmian dawców częściowo się znoszą: ${fmtNum(MIX_GAL, 1)} × ${f2(DONORS[GAL].trend)} − ${fmtNum(MIX_TUN, 1)} × ${f2(-DONORS[TUN].trend)} = ${f3(rnd(ARENA_TREND, 3))} ms na dzień, a tak właśnie rośnie Arena przed wdrożeniem (w symulacji). Żadna strefa z osobna tego nie potrafi, mieszanka tak. Wagi trzeba jeszcze dobrać z danych (krok ${stepNo('dopasowanie')}).`,
    formulas: (s) => [day0F(s), rateF()],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'dopasowanie', title: 'Dopasowanie tylko przed',
    what: (s) => {
      const sh = fitShown(s.fit, s.w.t0), rest = Math.max(0, rnd(1 - sh.weights[GAL] - sh.weights[TUN], 2));
      return `Wagi szukamy krok po kroku. 1. Zaczynamy od wag równych: każdy dawca po ${fmtNum(1 / J, 1)}. 2. Liczymy [[błąd dopasowania]] (pre-period fit error): pierwiastek ze średniej (Arena − sobowtór)² w dniach przed wdrożeniem. 3. Przesuwamy wagi w stronę mniejszego błędu. 4. Obcinamy wagi ujemne do zera i korygujemy resztę tak, by suma znów wynosiła 1. 5. Powtarzamy, aż wagi przestaną się zmieniać. Wynik w tym losowaniu: Galeria ${fmtW(sh.weights[GAL])}, Tunel ${fmtW(sh.weights[TUN])}, pozostali dawcy razem ${fmtW(rest)}; błąd dopasowania ${ms(sh.pre.err)}. Własny szum Areny ma rozrzut ${fmtNum(ARENA_SD, 1)} ms i żaden sobowtór go nie odtworzy, więc błąd bliski tej wartości to bardzo dobre dopasowanie.`;
    },
    why: 'Wagi ustala okres, w którym zmiany nie było. Okresu po nie wolno oglądać przy doborze: sobowtór dopasowany także do niego uczyłby się naśladować sam efekt, a zmierzony efekt wyszedłby zaniżony.',
    formulas: (s) => [msqF(s), errF(s)],
    apply: (s) => ({ ...s, phase: 3, path: s.path ?? weightPath(s.w, Array.from(s.fit.weights)) }),
    animate: {
      duration: 5, lead: 'Wagi startują od równych i krok po kroku przesuwają się w stronę mniejszego błędu przed wdrożeniem.',
      frame: animated((prev, next, t, env) => {
        const manual = Array.from(prev.manual.weights), start = manual.map(() => 1 / manual.length), a = 0.12;
        const w = t < a ? manual.map((x, j) => lerp(x, start[j], ease(t / a))) : pathAt(next.path!, ease((t - a) / (1 - a)));
        const { synth, gap } = synthOf(next.w, w);
        return sceneOf(F_STEP, { w: next.w, weights: w, synth, gap, focus: -1, ratios: null }, lookOf(3, next, env));
      }),
    },
  },
  {
    id: 'efekt', title: 'Efekt jako luka po', predict: predictEffect, controls: ['prawda'],
    what: (s) => {
      const p = fitShown(s.fit, s.w.t0).p;
      return `Te same wagi przedłużamy na dni po wdrożeniu: sobowtór gra [[świat bez zmiany]] Areny. Luka Arena − sobowtór w każdym dniu to efekt tego dnia. Efekt = średnia (Arena − sobowtór) w dniach po = suma luk / liczba dni = ${f2(p.total)} / ${fmtInt(p.days)} = ${ms(p.effect)}. Względnie: ${f2(p.total)} / ${f2(p.synthTotal)} = ${fmtFixed(p.relPct, 1)}%. Bez szumu generator daje ${ms(EXP_EFFECT)} i ${fmtFixed(EXP_EFFECT, 1)} / ${f2(EXP_NO_CHANGE)} = ${fmtFixed(EXP_REL, 1)}%. Tak samo liczy podejście CausalImpact: efekt każdego dnia, średni i względny, a do tego pas niepewności z modelu (tu go nie rysujemy).`;
    },
    why: 'To zastępstwo nr 5 z mapy z lekcji 11.2: świat bez zmiany jako mieszanka innych szeregów. Sobowtór nie jest idealny, więc w kroku następnym zapytamy, jak duże luki powstają bez żadnego wdrożenia.',
    formulas: (s) => [effectF(s), relF(s)],
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 2.5, lead: 'Sobowtór przedłuża się na dni po wdrożeniu, a luka po wdrożeniu się odsłania.',
      frame: animated((prev, next, t, env) => sceneOf(F_STEP, dataOf(next, 4), mixLook(lookOf(3, prev, env), lookOf(4, next, env), ease(t)))),
    },
  },
  {
    id: 'placebo', title: 'Czy luka po się wyróżnia',
    what: (s) => {
      const pl = s.pl!, sh = fitShown(s.fit, s.w.t0), list = pl.runs.map((r, j) => `${s.w.names[j]} ${f2(r.ratio)}`);
      const verdict = pl.extreme === 0
        ? `Arena ma największy stosunek z ${fmtInt(1 + pl.runs.length)}, więc p = ${fmtInt(1 + pl.extreme)} / ${fmtInt(1 + pl.runs.length)} = ${f2(pl.pValue)}: mniej się przy ${fmtCountCase(pl.runs.length, 'dawcy', 'dawcach')} nie da.`
        : `Stosunek nie mniejszy niż Arena ma ${fmtInt(pl.extreme)} z ${fmtInt(pl.runs.length)} dawców, więc p = ${fmtInt(1 + pl.extreme)} / ${fmtInt(1 + pl.runs.length)} = ${f2(pl.pValue)}.`;
      return `[[placebo w przestrzeni]] (in-space placebo): każdy dawca po kolei udaje Arenę, a jego sobowtór składamy z pozostałych. Dla każdej jednostki liczymy stosunek = błąd po / błąd przed. Arena: ${f2(sh.post.err)} / ${f2(sh.pre.err)} = ${f2(sh.ratio)}. Dawcy: ${list.join(', ')}. ${verdict}`;
    },
    why: `Sobowtór też się myli, nawet gdy nic się nie zmieniło. Dawcy pokazują, jak duże luki powstają bez żadnego wdrożenia. Przy ${fmtCountCase(J, 'dawcy', 'dawcach')} p nigdy nie spadnie poniżej ${f2(1 / (J + 1))}, więc pięć stref mówi niewiele.`,
    formulas: (s) => [ratioF(s), pF(s)],
    controls: ['prawda'],
    apply: (s) => ({ ...s, phase: 5, pl: placeboOf(s.w, s.fit) }),
    animate: {
      duration: 7, lead: 'Arena i po kolei każdy dawca: luka po wdrożeniu podzielona przez lukę przed.',
      frame: animated((_prev, next, t, env) => {
        const pl = next.pl!, segs = J + 2, u = t * segs, k = Math.min(segs - 1, Math.floor(u)), f = u - k, base = dataOf(next, 5), look = lookOf(5, next, env);
        if (k >= 1 && k <= J) {
          const run = pl.runs[k - 1];
          return sceneOf(F_STEP, { ...base, synth: run.synth, gap: run.gap, focus: k - 1 }, { ...look, ratioCount: k + ease(f) });
        }
        return sceneOf(F_STEP, base, { ...look, ratioCount: k === 0 ? ease(f) : J + 1 });
      }),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['prawda'],
    what: (s) => {
      const sh = fitShown(s.fit, s.w.t0), p = sh.p, pl = s.pl!;
      return `Sobowtór z ${fmtPct(sh.weights[GAL])} Galerii i ${fmtPct(sh.weights[TUN])} Tunelu odtwarza Arenę przed wdrożeniem z błędem ${ms(sh.pre.err)}. Po wdrożeniu Arena jest od niego ${dirWord(p.effect)} średnio o ${ms(Math.abs(p.effect))} (${fmtFixed(p.relPct, 1)}%). Generator bez szumu składa świat bez zmiany z ${fmtPct(MIX_GAL)} Galerii i ${fmtPct(MIX_TUN)} Tunelu i daje ${ms(EXP_EFFECT)}. Placebo w przestrzeni: p = ${f2(pl.pValue)}, ${pl.extreme === 0
        ? `a przy ${fmtCountCase(J, 'dawcy', 'dawcach')} mniejsze być nie może.`
        : `a najmniejsze możliwe przy ${fmtCountCase(J, 'dawcy', 'dawcach')} to ${f2(1 / (J + 1))}. Tu ${fmtCount(pl.extreme, 'dawca', 'dawcy', 'dawców')} ${verbFor(pl.extreme, 'ma', 'mają', 'ma')} stosunek co najmniej taki jak Arena, więc luka Areny nie wyróżnia się wśród dawców.`}`;
    },
    why: 'Liczba stoi na dwóch założeniach: ta sama mieszanka opisywałaby Arenę także po wdrożeniu, a żaden dawca nie przeżył w tym czasie własnej zmiany (pułapka 1). Każda metoda z części 11 kończy się takim zdaniem.',
    formulas: (s) => [effectF(s)],
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const lesson: Lesson<State> = {
  id: '11.9', title: 'Żadna strefa nie przypomina Areny — a mieszanka kilku?', part: 11, level: 'pogłębienie', requires: ['11.7'], defaultSeed: DEFAULT_SEED_X,
  question: `Nowy system cząsteczek włączono w Arenie w poniedziałek, po ${fmtCountCase(BEFORE_WEEKS, 'tygodniu', 'tygodniach')} obserwacji; ${verbFor(AFTER_WEEKS, 'minął', 'minęły', 'minęło')} ${fmtCount(AFTER_WEEKS, 'tydzień', 'tygodnie', 'tygodni')}. Żadna inna strefa nie biegła równolegle do Areny: Galeria wyraźnie zwalniała (${fmtSigned(DONORS[GAL].trend, 2)} ms dziennie), Tunel przyspieszał (${fmtSigned(DONORS[TUN].trend, 2)}), Hol stał w miejscu. Różnica w różnicach z każdą strefą osobno daje wyniki od ${fmtNum(EXP_TABLE.rows[EXP_TABLE.lowest].did, 1)} do ${fmtSigned(EXP_TABLE.rows[EXP_TABLE.highest].did, 1)} ms. Czy da się złożyć z kilku stref „sobowtóra” Areny — i ile wtedy dały cząsteczki?`,
  params: [{ id: 'prawda', label: 'Prawda z generatora', help: 'Świat bez zmiany Areny z symulacji (w prawdziwych danych go nie ma).', kind: 'toggle', default: false }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
