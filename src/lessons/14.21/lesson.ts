import { ease } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { NO_VALUE, fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  DEFAULT_SEED_BANDIT, EPSILON, HAND_CLICKS_A, HAND_CLICKS_B, HAND_N, HORIZON, RATES, RATE_A, RATE_B, REF, REPS, STREAM_DRAWS, STREAM_RUN, Z95, STEP_ORDER,
  type Beta, type Inference, type RunSummary, equalSplitLoss, equalSplitWidth, inference, lossOf, posterior, probBBest, runStrategy, stepNo, thompsonDraws, credible95,
} from './model';
import { type SceneIn, TY_STEPS, mixScene, sceneOf } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: 0 | 1 | 2 | 3 | 4 | 5;
  /** Losowanie Thompsona z kroku 2: wylosowane odsetki i wariant, który wygrał. */
  draws: { values: [number, number]; arm: 0 | 1 } | null;
  /** Jeden przebieg Thompsona na całym horyzoncie (krok 3). */
  run: RunSummary | null;
}
const setup = (_env: Env): State => ({ phase: 0, draws: null, run: null });

// ───────────── liczby i napisy ─────────────
const HALF = HORIZON / 2, DIFF = Math.abs(RATE_B - RATE_A), EQ_LOSS = equalSplitLoss(HORIZON, RATES), HAND_PLAYERS = 2 * HAND_N;
const HAND: [Beta, Beta] = [posterior(HAND_CLICKS_A, HAND_N), posterior(HAND_CLICKS_B, HAND_N)];
const pct1 = (x: number): string => fmtPct(x, 1);
const pp = (x: number, d = 1): string => fmtFixed(x * 100, d);
const CLICKS = (n: number): string => fmtCount(n, 'kliknięcie', 'kliknięcia', 'kliknięć');
/** Kliknięcia z ułamkiem: „18,3 kliknięcia”, ale „24 kliknięcia” i „100 kliknięć” (forma według liczby pokazanej). */
const clicksF = (x: number, d = 1): string => `${fmtNum(x, d)} ${plural(Math.round(x * 10 ** d) / 10 ** d, 'kliknięcie', 'kliknięcia', 'kliknięć', 'kliknięcia')}`;
const PP = 'punktu procentowego';
const r1 = (x: number): number => Math.round(x * 10) / 10;
const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
/** Odsetki pokazane we wzorze błędu (trzy miejsca). */
const r3 = (x: number): number => Math.round(x * 1000) / 1000;
/** Błąd różnicy w punktach procentowych liczony z pokazanych odsetków i zaokrąglony do setnych, żeby wzór i wynik się zgadzały. */
const seShown = (inf: Inference, n: readonly [number, number]): number => {
  const a = r3(inf.pA), b = r3(inf.pB);
  return Math.round(100 * Math.sqrt((a * (1 - a)) / n[0] + (b * (1 - b)) / n[1]) * 100) / 100;
};
export const widthPp = (inf: Inference, n: readonly [number, number]): number => 2 * Z95 * seShown(inf, n);
const EQ_WIDTH = equalSplitWidth(HORIZON, RATES) * 100;

/** Szansa, że B jest najlepszy, i strata na wariant po danych liczebnościach (wspólne dla tabeli, tekstu i wzoru). */
function stats(r: RunSummary): { pB: number; nA: number; nB: number; lossA: number; lossB: number; loss: number; inf: ReturnType<typeof inference> } {
  const [pa, pb] = [posterior(r.clicks[0], r.pulls[0]), posterior(r.clicks[1], r.pulls[1])];
  const lossA = lossOf([r.pulls[0], 0], RATES), lossB = lossOf([0, r.pulls[1]], RATES);
  return { pB: probBBest(pa, pb), nA: r.pulls[0], nB: r.pulls[1], lossA, lossB, loss: lossA + lossB, inf: inference(r.clicks, r.pulls) };
}

// ───────────── obraz ─────────────
function table(s: State): OverlaySpec | null {
  if (s.phase === 0) return null;
  const cols = ['wariant A', 'wariant B', 'razem'], v = (text: string, strong = false) => ({ text, strong });
  if (s.phase === 5) {
    return { kind: 'table', id: 'karta', placement: 'bottom', columns: ['strata [kliknięcia]', 'szerokość przedziału [punkty procentowe]', 'naiwna różnica [punkty procentowe]'], rows: [
      { header: 'równy podział', cells: [v(fmtNum(EQ_LOSS, 0)), v(fmtFixed(EQ_WIDTH, 1)), v(pp(DIFF))] },
      { header: 'bandyta (średnio)', cells: [v(fmtNum(REF.regretMean, 0), true), v(fmtFixed(REF.widthThompson * 100, 1), true), v(pp(REF.diffThompson), true)] },
    ] };
  }
  const run = s.run, st = run ? stats(run) : null;
  const n: [number, number] = s.phase === 1 ? [HALF, HALF] : s.phase === 2 ? [HAND_N, HAND_N] : run!.pulls;
  const lossA = lossOf([n[0], 0], RATES), lossB = lossOf([0, n[1]], RATES);
  const hand = s.phase === 2, show = s.phase >= 2;
  const pB = hand ? probBBest(HAND[0], HAND[1]) : st ? st.pB : NaN;
  const inf = s.phase >= 4 && st ? st.inf : null;
  return { kind: 'table', id: 'karta', placement: 'bottom', columns: cols, rows: [
    { header: 'graczy', cells: [v(fmtInt(n[0])), v(fmtInt(n[1])), v(fmtInt(n[0] + n[1]))] },
    { header: 'kliknięcia', cells: show ? [v(`${fmtInt(shownClicks(s, 0))} z ${fmtInt(n[0])}`), v(`${fmtInt(shownClicks(s, 1))} z ${fmtInt(n[1])}`), v(fmtInt(shownClicks(s, 0) + shownClicks(s, 1)))] : [v(NO_VALUE), v(NO_VALUE), v(NO_VALUE)] },
    { header: 'szansa „najlepszy”', cells: show ? [v(fmtFixed(1 - pB, 2)), v(fmtFixed(pB, 2), true), v(NO_VALUE)] : [v(NO_VALUE), v(NO_VALUE), v(NO_VALUE)] },
    { header: 'strata', cells: [v(fmtNum(lossA, 1)), v(fmtNum(lossB, 1)), v(fmtNum(lossA + lossB, 1), true)] },
    { header: 'przedział różnicy B − A', cells: [v(NO_VALUE), v(NO_VALUE), v(inf ? `od ${pp(inf.lower)} do ${pp(inf.upper)} ${PP}` : NO_VALUE, Boolean(inf))] },
  ] };
}
/** Kliknięcia pokazane w tabeli: w kroku 2 ręczne (10 i 14), od kroku 3 z przebiegu. */
const shownClicks = (s: State, k: 0 | 1): number => (s.phase === 2 ? [HAND_CLICKS_A, HAND_CLICKS_B][k] : s.run!.clicks[k]);

const EQUAL_WINDOWS = Array.from({ length: 20 }, () => 0.5);
const cache = new WeakMap<State, SceneIn>();
function inOf(s: State): SceneIn {
  const hit = cache.get(s);
  if (hit) return hit;
  const base: SceneIn = { rates: RATES, horizon: HORIZON, truth: true, beliefs: [posterior(0, 0), posterior(0, 0)], ty: TY_STEPS, overlay: table(s) };
  let out: SceneIn;
  const pct = (x: number): string => fmtPct(x, 0);
  if (s.phase === 0) out = { ...base, caption: `Dwa warianty zaproszenia. Kreski pokazują prawdziwe odsetki (${pct(RATE_A)} i ${pct(RATE_B)}); gracz ich nie zna.` };
  else if (s.phase === 1) out = { ...base, beliefs: [posterior(Math.round(RATE_A * HALF), HALF), posterior(Math.round(RATE_B * HALF), HALF)], windows: EQUAL_WINDOWS, equalLoss: EQ_LOSS, caption: `Równy podział: po ${fmtInt(HORIZON)} graczach wiemy dużo, ale połowa graczy widziała wersję gorszą.` };
  else if (s.phase === 2) {
    const d = s.draws!;
    out = { ...base, beliefs: HAND, windows: EQUAL_WINDOWS, equalLoss: EQ_LOSS, draws: { values: d.values, arm: d.arm, text: `wylosowane: A ${pct1(d.values[0])} · B ${pct1(d.values[1])} → ${d.arm === 1 ? 'B' : 'A'}` },
      caption: `Po ${fmtInt(HAND_PLAYERS)} graczach: kropki to odsetki wylosowane z przekonań. Wyższa wygrywa.` };
  } else {
    const r = s.run!;
    out = { ...base, beliefs: [posterior(r.clicks[0], r.pulls[0]), posterior(r.clicks[1], r.pulls[1])], windows: r.windows, equalLoss: EQ_LOSS,
      curves: [{ id: 'thompson', points: r.curve, color: 'orange', label: `bandyta: ${fmtNum(r.regret, 1)}`, ...(s.phase >= 4 ? { whisker: [REF.regretP10, REF.regretP90] as [number, number] } : {}) }],
      intervals: s.phase >= 4,
      caption: s.phase === 3 ? 'Taśma: udział B w kolejnych oknach. Krzywa: strata narastająco.' : s.phase === 4 ? 'Pod krzywymi: przedziały wiarygodności 95%. Pionowy pas przy prawej krawędzi: zwykły zakres straty bandyty (10–90%).' : 'Równy podział: duża strata, wąski przedział. Bandyta: mała strata, szerszy przedział.' };
  }
  cache.set(s, out);
  return out;
}
const view = (s: State): SceneSpec => sceneOf(inOf(s));
const morph = (prev: State, next: State, t: number): SceneSpec => (t <= 0 ? view(prev) : t >= 1 ? view(next) : sceneOf(mixScene(inOf(prev), inOf(next), ease(t))));

// ───────────── wzory ─────────────
const lossFormula = (n: number, loss: number, label: string, tag: string): LiveFormula => ({
  result: T('strata [kliknięcia]', loss, fmtNum(loss, 1), tag),
  expr: [T(label, n, fmtInt(n), 'tasma'), '×', T('różnica odsetków', DIFF, fmtFixed(DIFF, 2))],
});
const betaFormulas = (name: 'A' | 'B', clicks: number, n: number): LiveFormula[] => {
  const tag = `beta-${name.toLowerCase()}`;
  return [
    { result: T(`${name}: pierwszy parametr`, 1 + clicks, fmtInt(1 + clicks), tag), expr: [T('przekonanie wstępne', 1, '1'), '+', T(`kliknięcia ${name}`, clicks, fmtInt(clicks))] },
    { result: T(`${name}: drugi parametr`, 1 + n - clicks, fmtInt(1 + n - clicks), tag), expr: [T('przekonanie wstępne', 1, '1'), '+', T(`brak kliknięć ${name}`, n - clicks, fmtInt(n - clicks))] },
  ];
};

// ───────────── predykcja ─────────────
export const PREDICT_LOSS = 'x-p-strata-bandyty';
const SAMPLE_RUN = runStrategy('thompson', RATES, HORIZON, EPSILON, makeEnv(DEFAULT_SEED_BANDIT, {}).rng(STREAM_RUN));
const predictLoss: PredictTask = {
  kind: 'predykcja', id: PREDICT_LOSS, title: 'ile straci bandyta',
  prompt: `Test A/B na ${fmtInt(HORIZON)} graczach traci ${fmtNum(EQ_LOSS, 0)} kliknięć. **Ile kliknięć straci bandyta z losowaniem Thompsona na tych samych ${fmtInt(HORIZON)} graczach?** Ustaw suwak na oko, a potem puścimy wszystkich graczy.`,
  input: { type: 'slider', min: 0, max: 150, step: 5, format: (v) => fmtCount(v, 'kliknięcie', 'kliknięcia', 'kliknięć') },
  hints: ['Bandyta uczy się na bieżąco: gorszy wariant dostaje graczy głównie na początku, potem coraz mniej.',
    `Strata to liczba graczy w gorszym wariancie razy różnica odsetków. Zastanów się, ilu z ${fmtInt(HORIZON)} graczy zobaczy wariant A, skoro B dostaje coraz większą część.`,
    `Średnio w wielu powtórzeniach A dostaje ok. ${fmtInt(REF.pullsA)} graczy z ${fmtInt(HORIZON)}: strata = ${fmtInt(REF.pullsA)} × ${fmtFixed(DIFF, 2)} = ${clicksF(REF.pullsA * DIFF)}.`],
  explanation: 'Bandyta też płaci za uczenie się, ale głównie na początku. Gdy B zaczyna dominować, wariant A dostaje coraz mniej graczy i krzywa straty się spłaszcza. Zero kliknięć straty byłoby możliwe tylko wtedy, gdyby bandyta od razu wiedział, który wariant jest lepszy. Test A/B traci tyle, ile wynika z połowy graczy w gorszym wariancie, i nie uczy się w trakcie.',
  reveal: (answer, state) => {
    const g = Number(answer), r = (state as State).run!, truth = r.regret;
    const verdict = g <= 0 || g >= 95 ? 'daleko' : Math.abs(g - truth) <= 10 || Math.abs(g - REF.regretMean) <= 10 ? 'trafione' : Math.abs(g - truth) <= 25 ? 'blisko' : 'daleko';
    const comment = g <= 0 ? 'Bandyta nie wie z góry, który wariant jest lepszy, więc na początku musi pokazywać oba. Zerowa strata jest niemożliwa.'
      : g >= 95 ? 'Tyle traci test A/B. Bandyta przesuwa graczy do lepszego wariantu, więc traci wyraźnie mniej.'
        : verdict === 'trafione' ? `Dobre oko. Zwykle wychodzi ok. ${fmtNum(REF.regretMean, 0)} (od ${fmtNum(REF.regretP10, 0)} do ${fmtNum(REF.regretP90, 0)}), a w tym losowaniu ${fmtNum(truth, 1)}.`
          : verdict === 'blisko' ? 'Kierunek dobry: strata jest dużo mniejsza niż przy równym podziale, ale rachunek jest niedokładny.' : 'Za daleko od tego, co daje uczenie się na bieżąco.';
    return { truthText: `${fmtNum(truth, 1)} kliknięcia w tym losowaniu (zwykle ok. ${fmtNum(REF.regretMean, 0)})`, verdict, comment };
  },
  samples: { correct: Math.round(SAMPLE_RUN.regret / 5) * 5, wrong: 100 },
};

// ───────────── kroki ─────────────
const steps: Array<Step<State>> = [
  { id: 'cena', title: 'Cena równego podziału',
    what: `Test A/B dzieli ${fmtInt(HORIZON)} graczy po połowie: ${fmtInt(HALF)} widzi wariant A, ${fmtInt(HALF)} wariant B. Gorszy jest A (${fmtPct(RATE_A)} kliknięć wobec ${fmtPct(RATE_B)}), więc każdy gracz w A daje średnio o ${fmtFixed(DIFF, 2)} kliknięcia mniej, niż dałoby B. [[strata z eksploracji|Strata z eksploracji]] (regret) to kliknięcia utracone przez pokazywanie wariantu gorszego od najlepszego. Strata = liczba graczy w gorszym wariancie × różnica odsetków = ${fmtInt(HALF)} × ${fmtFixed(DIFF, 2)} = ${fmtNum(EQ_LOSS, 0)} kliknięć. Gdyby wszyscy dostali B, byłoby ${fmtInt(HORIZON * RATE_B)} kliknięć, a przy równym podziale średnio ${fmtInt((HORIZON * (RATE_A + RATE_B)) / 2)}.`,
    why: `Test A/B kupuje pewny wniosek za cenę, którą da się policzyć: tu ${fmtNum(EQ_LOSS, 0)} kliknięć. Zostaje pytanie, czy przydział może tę cenę obniżyć jeszcze w trakcie testu. Krok ${stepNo('thompson')} pokazuje, jak.`,
    formulas: () => [lossFormula(HALF, EQ_LOSS, 'liczba graczy w gorszym wariancie', 'rowny')],
    apply: (s) => ({ ...s, phase: 1 }),
    animate: { duration: 2, lead: 'Dzielimy graczy po połowie i liczymy, ile kliknięć traci wariant gorszy.', frame: morph } },
  { id: 'thompson', title: 'Jeden krok Thompsona',
    what: (s) => {
      const d = s.draws!, pB = probBBest(HAND[0], HAND[1]);
      return `Cofamy się na początek testu. Po ${fmtInt(HAND_PLAYERS)} graczach A ma ${CLICKS(HAND_CLICKS_A)} na ${fmtInt(HAND_N)} graczy, B ma ${fmtInt(HAND_CLICKS_B)} na ${fmtInt(HAND_N)}. Przekonanie o odsetku kliknięć to [[rozkład beta]] (lekcja 3.15) ze startem z [[przekonanie wstępne|przekonania wstępnego]] beta(1, 1): pierwszy parametr = 1 + kliknięcia, drugi = 1 + brak kliknięć. Dla A: 1 + ${fmtInt(HAND_CLICKS_A)} = ${fmtInt(1 + HAND_CLICKS_A)} i 1 + ${fmtInt(HAND_N - HAND_CLICKS_A)} = ${fmtInt(1 + HAND_N - HAND_CLICKS_A)}. Dla B: 1 + ${fmtInt(HAND_CLICKS_B)} = ${fmtInt(1 + HAND_CLICKS_B)} i 1 + ${fmtInt(HAND_N - HAND_CLICKS_B)} = ${fmtInt(1 + HAND_N - HAND_CLICKS_B)}. Teraz [[losowanie Thompsona]] (Thompson sampling): z każdej krzywej losujemy jeden możliwy odsetek (kropki). W tym losowaniu A ${pct1(d.values[0])}, B ${pct1(d.values[1])}. ${d.arm === 1 ? 'Wyższy odsetek wypadł z B, więc następny gracz dostaje B.' : 'Tym razem wyższy odsetek wypadł z A, więc następny gracz dostaje A, choć B wygląda lepiej.'} Ten sposób testowania, w którym przydział zmienia się w trakcie, to [[bandyta]] (multi-armed bandit). Szansa, że B jest najlepszy, wynosi ${fmtFixed(pB, 2)}.`;
    },
    why: () => {
      const pB = probBBest(HAND[0], HAND[1]);
      return `B wygrywa takie losowanie dokładnie z szansą, że B jest najlepszy ([[szansa, że zmiana jest poprawą]], lekcja 7.13): ${fmtFixed(pB, 2)}. Dlatego ok. ${fmtPct(pB)} kolejnych graczy pójdzie do B, a reszta nadal do A: wariant, o którym wiemy mało, ma szeroką krzywą i jeszcze dostaje graczy. W kroku ${stepNo('przebieg')} puścimy tak ${fmtInt(HORIZON)} graczy.`;
    },
    formulas: () => [...betaFormulas('A', HAND_CLICKS_A, HAND_N), ...betaFormulas('B', HAND_CLICKS_B, HAND_N)],
    apply: (s, env) => { const t = thompsonDraws(env.rng(STREAM_DRAWS), HAND[0], HAND[1]); return { ...s, phase: 2, draws: { values: t.draws, arm: t.arm } }; },
    animate: { duration: 2.2, lead: 'Z każdej krzywej wypada jedna kropka: możliwy odsetek kliknięć.', frame: morph } },
  { id: 'przebieg', title: 'Puszczamy wszystkich graczy', predict: predictLoss,
    what: (s) => {
      const r = s.run!, st = stats(r), w = r.windows, ratio = st.loss > 0 ? EQ_LOSS / st.loss : NaN;
      return `Puszczamy ${fmtInt(HORIZON)} graczy, każdego z osobnym losowaniem Thompsona. W tym losowaniu A dostał ${fmtInt(st.nA)} graczy, a B ${fmtInt(st.nB)}. W pierwszym oknie taśmy B dostaje ${fmtPct(w[0])} graczy, w ostatnim ${fmtPct(w[w.length - 1])}. Strata = liczba graczy w gorszym wariancie × różnica odsetków = ${fmtInt(st.nA)} × ${fmtFixed(DIFF, 2)} = ${clicksF(st.loss)} wobec ${fmtNum(EQ_LOSS, 0)} przy równym podziale${Number.isFinite(ratio) ? `, czyli ${krotnie(ratio)} mniej` : ''}.`;
    },
    why: `Bandyta też płaci za uczenie się, ale głównie na początku: dopóki nie wie, który wariant jest lepszy, musi pokazywać oba. Potem gorszy wariant dostaje coraz mniej graczy, więc krzywa straty się spłaszcza. Skutek uboczny: wariant gorszy zwykle dostaje mało graczy, więc o nim wiemy mało. Rachunek z drugiej strony zrobimy w kroku ${stepNo('powtorzenia')}.`,
    formulas: (s) => { const st = stats(s.run!); return [lossFormula(st.nA, st.loss, 'liczba graczy w gorszym wariancie', 'bandyta')]; },
    apply: (s, env) => ({ ...s, phase: 3, run: runStrategy('thompson', RATES, HORIZON, EPSILON, env.rng(STREAM_RUN)) }),
    animate: { duration: 4, lead: 'Gracze wchodzą jeden po drugim, a przekonania i przydział zmieniają się w trakcie.', frame: morph } },
  { id: 'powtorzenia', title: 'Rachunek z drugiej strony',
    what: (s) => {
      const r = s.run!, st = stats(r), inf = st.inf!, [lo, hi] = [credible95(posterior(r.clicks[0], r.pulls[0])), credible95(posterior(r.clicks[1], r.pulls[1]))];
      const w = widthPp(inf, r.pulls), wS = r1(w), eqS = r1(EQ_WIDTH);
      return `Pod krzywymi widać [[przedział wiarygodności]] 95%: dla A od ${pct1(lo[0])} do ${pct1(lo[1])}, dla B od ${pct1(hi[0])} do ${pct1(hi[1])}. W tym losowaniu A dostał ${fmtInt(st.nA)} graczy, B ${fmtInt(st.nB)} (przy równym podziale po ${fmtInt(HALF)}), więc krzywa wariantu z mniejszą liczbą graczy jest szersza. Przedział dla różnicy odsetków liczymy z obserwowanych kliknięć (lekcja 6.6): różnica B − A wyszła ${pp(inf.diff)} [[punkt procentowy|punktu procentowego]], a [[przedział ufności]] 95% ma szerokość ${fmtFixed(w, 1)} ${PP}, ${wS >= eqS * 1.05 ? `czyli jest ${krotnie(wS / eqS)} szerszy niż` : 'czyli prawie tak szeroki, jak'} przy równym podziale (${fmtFixed(EQ_WIDTH, 1)} ${PP}). Pas przy prawej krawędzi pokazuje, że strata bandyty zwykle mieści się między ${fmtNum(REF.regretP10, 0)} a ${fmtNum(REF.regretP90, 0)}. W wielu powtórzeniach całego testu A dostaje średnio ok. ${fmtInt(REF.pullsA)} graczy, przedział ma średnio ${fmtFixed(REF.widthThompson * 100, 1)} ${PP}, a naiwna różnica wychodzi ${pp(REF.diffThompson)} zamiast ${pp(DIFF)}. Przycisk „Powtórz ${fmtInt(REPS)} razy” w piaskownicy liczy ${fmtInt(REPS)} nowych powtórzeń, więc pokaże liczby bliskie tym, ale nie identyczne.`;
    },
    why: 'Mało graczy w A oznacza słabą wiedzę o A. Wariant, który miał pecha na starcie, przestaje dostawać graczy i nie ma jak odrobić zaniżonego wyniku, więc różnica wychodzi średnio za duża ([[obciążenie]]). Strata jest mniejsza, a wiedza gorsza.',
    formulas: (s) => {
      const r = s.run!, inf = stats(r).inf!, se = seShown(inf, r.pulls), w = widthPp(inf, r.pulls);
      const odsetek = (name: 'A' | 'B', p: number): FormulaTerm => T(`odsetek ${name}`, r3(p), fmtFixed(p, 3));
      return [
        { result: T('błąd różnicy [punkty procentowe]', se, fmtFixed(se, 2), 'bandyta'),
          expr: [T('na punkty procentowe', 100, '100'), '×', 'pierwiastek z (', odsetek('A', inf.pA), '×', '(', T('1', 1, '1'), '−', odsetek('A', inf.pA), ')', '/', T('gracze w A', r.pulls[0], fmtInt(r.pulls[0])), '+',
            odsetek('B', inf.pB), '×', '(', T('1', 1, '1'), '−', odsetek('B', inf.pB), ')', '/', T('gracze w B', r.pulls[1], fmtInt(r.pulls[1])), ')'] },
        { result: T('szerokość przedziału [punkty procentowe]', w, fmtFixed(w, 1), 'bandyta'),
          expr: [T('dwa końce', 2, '2'), '×', T('mnożnik 95%', Z95, fmtFixed(Z95, 2)), '×', T('błąd różnicy [punkty procentowe]', se, fmtFixed(se, 2))] },
      ];
    },
    apply: (s) => ({ ...s, phase: 4 }),
    animate: { duration: 1.8, lead: 'Zaznaczamy, ile wiemy o każdym wariancie.', frame: morph } },
  { id: 'odpowiedz', title: 'Odpowiedź',
    what: `Równy podział traci ${fmtNum(EQ_LOSS, 0)} kliknięć i daje przedział różnicy o szerokości ${fmtFixed(EQ_WIDTH, 1)} ${PP} (±${fmtFixed(EQ_WIDTH / 2, 1)} ${PP}). Bandyta traci ok. ${fmtNum(REF.regretMean, 0)} (zwykle ${fmtNum(REF.regretP10, 0)}–${fmtNum(REF.regretP90, 0)}), ale jego przedział ma średnio ${fmtFixed(REF.widthThompson * 100, 1)} ${PP}, czyli ${krotnie(r1(REF.widthThompson * 100) / r1(EQ_WIDTH))} więcej niż ${fmtFixed(EQ_WIDTH, 1)}, a różnica jest zawyżona. Bandyta pasuje, gdy celem jest zysk w trakcie: krótka kampania albo wybór jednej z kilku wersji. Test A/B pasuje, gdy celem jest wiedza: jak duży jest efekt i czy coś nie psuje [[metryka zabezpieczająca|metryk zabezpieczających]].`,
    why: 'Wybór metody zależy od celu, a nie od tego, która jest „nowocześniejsza”. W pułapce sprawdzisz, co robi bandyta, gdy oba warianty są równie dobre, a w piaskownicy porównasz trzy strategie.',
    formulas: () => [{ result: T('ile razy mniej traci bandyta', EQ_LOSS / REF.regretMean, fmtFixed(EQ_LOSS / REF.regretMean, 1), 'bandyta'),
      expr: [T('strata równego podziału', EQ_LOSS, fmtNum(EQ_LOSS, 0), 'rowny'), '/', T('strata bandyty (średnio)', REF.regretMean, fmtFixed(REF.regretMean, 1), 'bandyta')] }],
    apply: (s) => ({ ...s, phase: 5 }),
    animate: { duration: 1.2, lead: 'Zestawiamy obie metody.', frame: morph } },
];
if (steps.some((s, k) => s.id !== STEP_ORDER[k])) throw new Error('Lekcja 14.21: STEP_ORDER nie zgadza się z krokami.');

const lesson: Lesson<State> = {
  id: '14.21', title: `Po ${fmtInt(HAND_PLAYERS)} graczach B wygląda lepiej. Czy musimy dalej wysyłać połowę graczy do gorszej wersji?`, part: 14, level: 'dodatek', requires: ['14.18', '7.13'], defaultSeed: DEFAULT_SEED_BANDIT,
  question: `W Holu testujemy dwie wersje zaproszenia do Areny, które widzą nowi gracze: A (stara) i B (nowa). Liczy się to, czy gracz od razu kliknie „dołącz do meczu”. Prawdziwe odsetki kliknięć zna tylko lekcja: **A ${fmtPct(RATE_A)}, B ${fmtPct(RATE_B)}**. Test obejmie **${fmtInt(HORIZON)}** nowych graczy. Przy równym podziale ([[eksperyment A/B|test A/B]]) połowa z nich zobaczy gorszą wersję. Ile kliknięć kosztuje ten podział i co tracimy, gdy zamiast niego przydział sam przesuwa graczy do wersji, która wygląda lepiej?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
