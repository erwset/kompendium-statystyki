import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, fmtSigned, plural } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ADJ_FROM_W, CACHE_ONLY, CACHE_FX, COEFS, DAYS, DEFAULT_SEED_X, EFFECT, EV_NONE, LEVEL, RESTART_FX, T0, TREND, TRUTH_14, W_DEFAULT, W_FIVE, W_GRID, W_MAX, W_MIN, W_QUICK, W_REPORT, W_STABLE,
  S, Y, addEvents, evFx, jumpWith, meanFit, panelData, rnd, windowVerdict, type Events, type Shown,
} from './model';
import { F_STEP, LOOK0, STEP_DOMAIN, chartScene, type ChartData, type Look } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; u: number | null }   // u: przykładowy dzień (względem progu) w kroku 3, losowany ziarnem
const STREAM_DAY = 2, EXAMPLE_DAYS = [-3, -2, -1, 1, 2];        // dni mieszczą się w każdym oknie od 3 dni
const STEP_ORDER = ['raporty', 'okno', 'proste', 'cena', 'zagrozenia', 'odpowiedz'] as const;
const stepNo = (id: (typeof STEP_ORDER)[number]): number => STEP_ORDER.indexOf(id) + 1;
const WORDS: Record<number, string> = { 3: 'trzy', 4: 'cztery' };
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// ── liczby pokazywane (zaokrąglone raz; działania w tekstach liczone z pokazanych) ──
const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);
const op = (x: number): string => (x < 0 ? '−' : '+');
const S3 = S(W_QUICK), S7 = S(7), S14 = S(14), S28 = S(W_REPORT);
const WEEKS = W_REPORT / 7;
const days = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
const SHIFT = (w: number): number => rnd(TREND * w, 2), EXPECTED = (w: number): number => rnd(EFFECT + SHIFT(w), 2);
const windowOf = (env: Env): number => Math.max(W_MIN, Math.min(W_MAX, Math.round(Number(env.params.okno ?? W_DEFAULT))));
const eventsOf = (p: number, env: Env): Events => (p === 5 ? { cache: env.params.cache === true, restart: env.params.restart === true } : EV_NONE);

// ── dane sceny (jeden szereg, panel liczony raz na układ zdarzeń) ──
const DATA = new Map<string, ChartData>();
function dataOf(ev: Events): ChartData {
  const key = `${ev.cache}/${ev.restart}`;
  let d = DATA.get(key);
  if (!d) {
    const y = addEvents(Y, ev);
    d = { y, t0: T0, domain: STEP_DOMAIN, axis: 'czas ładowania [s]', unit: 's', digits: 2, threshold: 'nowa kompresja', panel: panelData(y, EFFECT), sim: null, weekends: false };
    DATA.set(key, d);
  }
  return d;
}

function lookOf(p: number, env: Env): Look {
  const w = windowOf(env);
  switch (p) {
    case 0: return { ...LOOK0, w: W_REPORT };
    case 1: return { ...LOOK0, w: W_REPORT, w2: W_QUICK, win: 1, win2: 1, means: 1, means2: 1, dim: 1 };
    case 2: return { ...LOOK0, w, win: 1, means: 1, dim: 1 };
    case 3: return { ...LOOK0, w, win: 1, lines: 1, jump: 1, dim: 1 };
    default: return { ...LOOK0, w, win: 1, lines: 1, jump: 1, dim: 1, panel: 1 };
  }
}
const cell = (text: string, strong = false): { text: string; strong?: boolean } => (strong ? { text, strong } : { text });
function tableOf(p: number, env: Env, wOver?: number): OverlaySpec | null {
  const w = wOver ?? windowOf(env);
  const table = (id: string, title: string, columns: string[], rows: Array<{ header: string; cells: Array<{ text: string; strong?: boolean }> }>): OverlaySpec => ({ kind: 'table', id, placement: 'corner-left', title, columns, rows });
  if (p === 1) return table('wyniki', 'Dwa raporty', ['średnia przed', 'średnia po', 'po − przed'], [S28, S3].map((s) => ({ header: `okno ${days(s.w)}`, cells: [cell(f3(s.pre)), cell(f3(s.post)), cell(f2(s.diff), true)] })));
  if (p === 2) { const s = S(w); return table('wyniki', 'Różnica średnich okien', ['średnia przed', 'średnia po', 'po − przed'], [{ header: `okno ${days(w)}`, cells: [cell(f3(s.pre)), cell(f3(s.post)), cell(f2(s.diff), true)] }]); }
  if (p === 3) {
    const s = S(w);
    return table('wyniki', `Proste w oknie ${days(w)}`, ['w dniu progu [s]', 'nachylenie [s/dzień]'], [
      { header: 'prosta przed', cells: [cell(f3(s.pre42)), cell(fmtSigned(s.slopePre, 3))] },
      { header: 'prosta po', cells: [cell(f3(s.post42)), cell(fmtSigned(s.slopePost, 3))] },
      { header: 'skok', cells: [cell(f2(s.jump), true), cell('')] },
    ]);
  }
  if (p >= 4) {
    if (p === 5) {
      const ev = eventsOf(p, env);
      return table('wyniki', 'Skok z prostych [s]', [`okno ${days(W_QUICK)}`, `okno ${days(W_REPORT)}`], [
        { header: 'bez zdarzeń', cells: [cell(f2(S3.jump)), cell(f2(S28.jump))] },
        { header: 'przebudowa pamięci', cells: [W_QUICK, W_REPORT].map((x) => cell(f2(evFx(ev, x)[0]))) },
        { header: 'restart serwera', cells: [W_QUICK, W_REPORT].map((x) => cell(f2(evFx(ev, x)[1]))) },
        { header: 'razem', cells: [W_QUICK, W_REPORT].map((x) => cell(f2(jumpWith(ev, x)), true)) },
      ]);
    }
    const s = S(w), m = meanFit(Y, w);
    return table('wyniki', `Przedział ${fmtPct(LEVEL)}, okno ${days(w)}`, ['wynik [s]', 'błąd', 'mnożnik', 'przedział'], [
      { header: 'różnica średnich', cells: [cell(f2(s.diff)), cell(f3(m.se)), cell(f3(m.tq)), cell(`${f2(m.lo)} … ${f2(m.hi)}`)] },
      { header: 'skok z prostych', cells: [cell(f2(s.jump), true), cell(f3(s.sea)), cell(f3(s.tm)), cell(`${f2(s.lo)} … ${f2(s.hi)}`, true)] },
    ]);
  }
  return null;
}
const captionOf = (p: number, env: Env): string => {
  const w = windowOf(env);
  switch (p) {
    case 0: return 'Kropki: dzienny średni czas ładowania Tarasu. Niebieskie dni są przed nową kompresją, pomarańczowe po.';
    case 1: return `Szeroki pas: okno ${days(W_REPORT)} po każdej stronie progu; obrys: okno ${days(W_QUICK)}. Poziome kreski to średnie okien, pionowa klamra to ich różnica.`;
    case 2: return `Pasy okna mają szerokość z suwaka: ${days(w)} po każdej stronie progu. Dni poza oknem są przygaszone.`;
    case 3: return `Kolor akcentu: prosta z okna przed progiem (przedłużona do dnia progu), prosta z okna po progu i skok między nimi. Okno: ${days(w)}.`;
    case 4: return `Panel: różnica średnich i skok z prostych dla okien od ${days(W_MIN)} do ${days(W_MAX)}; kreski to przedziały ${fmtPct(LEVEL)}. Przerywana linia to prawda, tylko w symulacji.${w < ADJ_FROM_W ? ' Przy tak małym oknie poprawki na autokorelację nie da się oszacować, więc przedział jest zwykły.' : ''}`;
    case 5: return `Przełączniki dokładają do szeregu przebudowę pamięci podręcznej (dni ${T0} i ${T0 + 1}) i restart serwera (od dnia ${T0}). Panel pokazuje, jak zdarzenia przesuwają skok.`;
    default: return `Odpowiedź: skok z prostych w oknie z suwaka, z przedziałem ${fmtPct(LEVEL)}. Przerywana linia w panelu to prawda, tylko w symulacji.`;
  }
};
const VIEWS = new Map<string, SceneSpec>();
function sceneFor(p: number, env: Env, look: Look = lookOf(p, env), overlay: OverlaySpec | null = tableOf(p, env)): SceneSpec {
  return chartScene(F_STEP, dataOf(eventsOf(p, env)), look, { overlay, caption: captionOf(p, env) });
}
function view(s: State, env: Env): SceneSpec {
  const ev = eventsOf(s.phase, env);
  const key = `${s.phase}/${windowOf(env)}/${ev.cache}/${ev.restart}`;
  let v = VIEWS.get(key);
  if (!v) { v = sceneFor(s.phase, env); VIEWS.set(key, v); }
  return v;
}
const setup = (_env: Env): State => ({ phase: 0, u: null });
/** Wartość prostej w przykładowym (losowanym ziarnem) dniu: wartość w dniu progu ± nachylenie × liczba dni, z pokazanych liczb. */
function exampleText(u: number | null, w: number): string {
  if (u === null) return '';
  const s = S(w), before = u < 0, at = before ? s.pre42 : s.post42, slope = before ? s.slopePre : s.slopePost, day = T0 + u;
  const value = rnd(at + slope * u, 3);
  return `

Na przykład w dniu ${day} (${fmtCount(Math.abs(u), 'dzień', 'dni', 'dni')} ${before ? 'przed progiem' : 'po progu'}) prosta ${before ? 'przed' : 'po'} daje ${f3(at)} ${op(slope * u)} ${f3(Math.abs(slope))} × ${Math.abs(u)} = ${f3(value)} s, a w danych było ${f2(Y[day])} s.`;
}
const animated = (frame: (t: number, env: Env) => SceneSpec) => (prev: State, next: State, t: number, env: Env): SceneSpec =>
  (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : frame(t, env));

// ── wzory ──
const term = (label: string, value: number, text: string): FormulaTerm => ({ label, value, text });
const meanF = (w: number): LiveFormula => { const s = S(w); return { result: term('różnica średnich', s.diff, f2(s.diff)), expr: [term('średnia po', s.post, f3(s.post)), '−', term('średnia przed', s.pre, f3(s.pre))] }; };
const shiftF = (w: number): LiveFormula => ({ result: term('przesunięcie od trendu', SHIFT(w), f2(SHIFT(w))), expr: [term('tempo zmian (s na dzień)', TREND, f2(TREND)), '×', term('odstęp środków okien (dni)', w, fmtInt(w))] });
const expectedF = (w: number): LiveFormula => ({ result: term('oczekiwany wynik', EXPECTED(w), f2(EXPECTED(w))), expr: [term('prawdziwy efekt', EFFECT, f2(EFFECT)), '+', term('przesunięcie od trendu', SHIFT(w), f2(SHIFT(w)))] });
const jumpF = (w: number): LiveFormula => { const s = S(w); return { result: term('skok w dniu progu', s.jump, f2(s.jump)), expr: [term(`wartość prostej „po” w dniu ${T0}`, s.post42, f3(s.post42)), '−', term(`wartość prostej „przed” w dniu ${T0}`, s.pre42, f3(s.pre42))] }; };
const boundF = (s: Shown, which: 'lo' | 'hi'): LiveFormula => ({
  result: term(which === 'lo' ? 'dolna granica' : 'górna granica', s[which], f2(s[which])),
  expr: [term('skok', s.jump, f2(s.jump)), which === 'lo' ? '−' : '+', term('mnożnik', s.tm, f3(s.tm)), '×', term(s.corrected ? 'błąd poprawiony' : 'błąd', s.sea, f3(s.sea))],
});
const adjF = (s: Shown): LiveFormula => ({
  result: term('błąd poprawiony', s.sea, f3(s.sea)), expr: [term('błąd zwykły', s.se, f3(s.se)), '×', term('√((1 + r) / (1 − r))', s.fact, f3(s.fact))],
  note: `√((1 + ${f2(s.r)}) / (1 − ${f2(s.r)})) = √(${f2(1 + s.r)} / ${f2(1 - s.r)}), czyli ${f3(s.fact)}; r to autokorelacja reszt w tym oknie`,
});
const eventF = (w: number, ev: Events): LiveFormula => {
  const [c, r] = evFx(ev, w), s = S(w), total = jumpWith(ev, w);
  return { result: term(`skok z okna ${days(w)} razem`, total, f2(total)), expr: [term('skok bez zdarzeń', s.jump, f2(s.jump)), '+', term('przebudowa pamięci', c, f2(c)), op(r), term('restart serwera', Math.abs(r), f2(Math.abs(r)))] };
};

// ── predykcja ──
export const PREDICT_WINDOW = '11.10-p-okno';
const SLOPE_W = rnd((S28.diff - S3.diff) / (W_REPORT - W_QUICK), 2);
const predictWindow: PredictTask = {
  kind: 'predykcja', id: PREDICT_WINDOW, title: `okno ${days(14)}`,
  prompt: `Okno ${days(W_REPORT)} dało ${fmtSigned(S28.diff, 2)} s, okno ${days(W_QUICK)} dało ${fmtSigned(S3.diff, 2)} s. Czas ładowania rośnie przez cały czas, a okno rozciąga się po obu stronach progu. **Ile pokaże okno ${days(14)}?**`,
  input: { type: 'number', min: -1, max: 0.5, step: 0.01, unit: 's', format: (v) => `${fmtNum(v, 2)} s` },
  hints: [
    'Czy wynik zmienia się z szerokością okna równo, czy skokami?',
    `Podane dwa wyniki dzielą ${fmtInt(W_REPORT - W_QUICK)} dni szerokości okna. Policz, o ile rośnie wynik na jeden dzień szerokości.`,
    `różnica wyników: ${f2(S28.diff)} + ${f2(-S3.diff)} = ${f2(S28.diff - S3.diff)}; różnica szerokości: ${W_REPORT} − ${W_QUICK} = ${W_REPORT - W_QUICK}; ${f2(S28.diff - S3.diff)} / ${W_REPORT - W_QUICK} = ${f2(SLOPE_W)} s na dzień; okno ${days(14)} jest o ${14 - W_QUICK} dni szersze niż ${days(W_QUICK)}: ${f2(S3.diff)} + ${f2(SLOPE_W)} × ${14 - W_QUICK} = ${f2(rnd(S3.diff + SLOPE_W * (14 - W_QUICK), 2))} s`,
  ],
  explanation: 'Wynik rośnie z szerokością okna mniej więcej równo, bo trend dokłada do niego tempo zmian razy szerokość okna. Dwa podane wyniki wyznaczają tę prostą.',
  reveal: (answer) => {
    const g = Number(answer), verdict = windowVerdict(g);
    const comment = verdict === 'trafione'
      ? `Tak. Wynik rośnie o ok. ${f2(SLOPE_W)} s na każdy dzień szerokości okna, czyli tyle, ile wynosi tempo trendu.`
      : Math.abs(g - EFFECT) < Math.abs(g - TRUTH_14)
        ? `${f2(EFFECT)} s to prawdziwy efekt kompresji w symulacji. Porównanie okien dostaje do tego jeszcze trend, więc nie pokazuje go wprost.`
        : Math.abs(g - S28.diff) < Math.abs(g - TRUTH_14)
          ? `${f2(S28.diff)} s to wynik okna ${days(W_REPORT)}. Okno ${days(14)} jest węższe, więc trendu wchodzi do wyniku mniej, a wynik leży między dwoma podanymi.`
          : `Wynik okna ${days(14)} leży na prostej między dwoma podanymi wynikami: rośnie o ok. ${f2(SLOPE_W)} s na każdy dzień szerokości.`;
    return { truthText: `${fmtSigned(S14.diff, 2)} s`, verdict, comment };
  },
  samples: { correct: S14.diff, wrong: EFFECT },
};

const MAX_FIVE = W_FIVE.map((w) => S(w).diff);
/** Skok z prostych przy KAŻDEJ szerokości od W_STABLE do W_MAX (suwak co 1 dzień), nie tylko na siatce panelu. */
const FLAT = Array.from({ length: W_MAX - W_STABLE + 1 }, (_, i) => S(W_STABLE + i).jump);
const MEAN_DIFFS = W_GRID.map((w) => S(w).diff);
const steps: Array<Step<State>> = [
  {
    id: 'raporty', title: 'Dwa raporty',
    what: `Kropki to dzienny średni czas ładowania Tarasu: ${days(T0)} przed nową kompresją i ${days(DAYS - T0)} po. Raport wziął [[okno porównania]] (comparison window) o szerokości ${days(W_REPORT)} po każdej stronie progu: średnia przed ${f3(S28.pre)} s, średnia po ${f3(S28.post)} s, czyli ${f3(S28.post)} − ${f3(S28.pre)} = ${f2(S28.diff)} s. Kolega wziął okno ${days(W_QUICK)}: ${f3(S3.post)} − ${f3(S3.pre)} = ${f2(S3.diff)} s.`,
    why: `Ta sama zmiana, przeciwne wnioski: raport mówi o pogorszeniu o ${f2(S28.diff)} s, kolega o poprawie o ${f2(Math.abs(S3.diff))} s. Różni je tylko szerokość okna, więc w porównaniu jest coś, co od niej zależy. Krok ${stepNo('okno')} sprawdzi co.`,
    formulas: () => [meanF(W_REPORT), meanF(W_QUICK)],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'okno', title: 'Okno się kurczy', predict: predictWindow, controls: ['okno'],
    what: (_s, env) => {
      const w = windowOf(env), s = S(w);
      return `Okno kurczy się od ${days(W_REPORT)} do ${days(W_QUICK)} i zatrzymuje na szerokości z suwaka „szerokość okna”: ${days(w)}. Wynik porównania średnich: ${f3(s.post)} − ${f3(s.pre)} = ${f2(s.diff)} s. Dane są z symulacji, więc znamy prawdę: nowa kompresja skraca ładowanie o ${f2(Math.abs(EFFECT))} s, a [[trend]] dokłada ${f2(TREND)} s dziennie. Środki okien dzieli ${days(w)}, więc trend dokłada do wyniku ${f2(TREND)} × ${w} = ${f2(SHIFT(w))} s, a wynik powinien wynosić ${f2(EFFECT)} + ${f2(SHIFT(w))} = ${f2(EXPECTED(w))} s. Wynik z danych (${f2(s.diff)} s) różni się od rachunku o szum dni.`;
    },
    why: `Przy trendzie każde porównanie dwóch okien jest [[obciążenie|obciążone]] (biased) proporcjonalnie do ich szerokości: im dalej od siebie środki okien, tym więcej trendu wchodzi do wyniku. Węższe okno zmniejsza to obciążenie, ale go nie usuwa. Krok ${stepNo('proste')} pokaże, jak usunąć trend z wyniku bez zwężania okna.`,
    formulas: (_s, env) => { const w = windowOf(env); return [meanF(w), shiftF(w), expectedF(w)]; },
    apply: (s) => ({ ...s, phase: 2 }),
    animate: {
      duration: 2.5, lead: `Suwak okna przesuwa się od ${days(W_REPORT)} do ${days(W_QUICK)} i zatrzymuje na szerokości z suwaka.`,
      frame: animated((t, env) => {
        const target = windowOf(env), k = 0.75;
        const w = t < k ? lerp(W_REPORT, W_QUICK, ease(t / k)) : lerp(W_QUICK, target, ease((t - k) / (1 - k)));
        return sceneFor(2, env, { ...lookOf(2, env), w }, tableOf(2, env, Math.round(w)));
      }),
    },
  },
  {
    id: 'proste', title: 'Proste po obu stronach progu', controls: ['okno'],
    what: (st, env) => {
      const w = windowOf(env), s = S(w);
      return `W każdym oknie dopasowujemy osobną prostą: jedną przed progiem, drugą po nim, a prostą „przed” przedłużamy do dnia ${T0}. To [[nieciągłość w czasie]] (regression discontinuity in time): wynik to [[skok poziomu]] między prostymi dokładnie w dniu progu. Przy oknie ${days(w)} prosta przed progiem daje w dniu ${T0} wartość ${f3(s.pre42)} s, prosta po progu ${f3(s.post42)} s, skok ${f3(s.post42)} − ${f3(s.pre42)} = ${f2(s.jump)} s. Skok z okna ${days(W_REPORT)} wynosi ${f2(S28.jump)} s, z okna ${days(14)} ${f2(S14.jump)} s, z okna ${days(7)} ${f2(S7.jump)} s, choć różnice średnich tych okien to ${f2(S28.diff)}, ${f2(S14.diff)} i ${f2(S7.diff)} s.${exampleText(st.u, w)}`;
    },
    why: `Prosta „zjada” trend w oknie, więc szerokie okno przestaje szkodzić, o ile trend w oknie jest w przybliżeniu prosty. To ten sam model co [[przerwany szereg czasowy]] z lekcji 11.7, tylko na wycinku danych wokół progu.`,
    formulas: (_s, env) => [jumpF(windowOf(env))],
    apply: (s, env) => ({ ...s, phase: 3, u: EXAMPLE_DAYS[env.rng(STREAM_DAY).int(0, EXAMPLE_DAYS.length - 1)] }),
    animate: {
      duration: 2, lead: `Poziome kreski średnich pochylają się w proste, a prosta „przed” sięga do dnia ${T0}.`,
      frame: animated((t, env) => sceneFor(3, env, { ...lookOf(3, env), lines: ease(t), jump: ease(phase(t, 0.6, 1)) }, tableOf(2, env))),
    },
  },
  {
    id: 'cena', title: 'Cena wąskiego okna', controls: ['okno'],
    what: `Na dole panel „wynik od szerokości okna”: dla każdej szerokości jedna różnica średnich (neutralne punkty) i jeden skok z prostych (punkty w kolorze akcentu), z kreskami [[przedział ufności|przedziałów]] ${fmtPct(LEVEL)}. Różnica średnich wędruje od ${fmtSigned(Math.max(...MEAN_DIFFS), 2)} do ${fmtSigned(Math.min(...MEAN_DIFFS), 2)} s, a skok z prostych przy każdej szerokości od ${W_STABLE} do ${days(W_MAX)} mieści się między ${f2(Math.min(...FLAT))} a ${f2(Math.max(...FLAT))} s i w każdym z tych okien przedział obejmuje prawdę, ${f2(EFFECT)} s.

Za wąskie okno płacimy rozrzutem: przy oknie ${days(W_QUICK)} każda prosta stoi na trzech punktach, nachylenie przed progiem wychodzi ${fmtSigned(S3.slopePre, 3)}, po progu ${fmtSigned(S3.slopePost, 3)} s na dzień (prawda: ${fmtSigned(TREND, 2)}). Przedział skoku to od ${f2(S3.lo)} do ${f2(S3.hi)} s, mnożnik ${f3(S3.tm)}, bo są tylko ${fmtCount(2 * W_QUICK - COEFS, 'stopień', 'stopnie', 'stopni')} swobody (${2 * W_QUICK} − ${COEFS} = ${2 * W_QUICK - COEFS}). Przy oknie ${days(W_REPORT)} przedział to od ${f2(S28.lo)} do ${f2(S28.hi)} s, mnożnik ${f3(S28.tm)}.`,
    why: `„Tuż przed i tuż po” nie jest za darmo: płacimy niepewnością. Wąskie okno daje mało [[obciążenie|obciążenia]], ale dużo rozrzutu, szerokie odwrotnie; razem składają się na [[błąd łączny]] (RMSE). Proste po obu stronach progu wyłączają obciążenie od trendu i pozwalają wziąć okno szersze, o ile trend w oknie jest prawie prosty.`,
    formulas: (_s, env) => {
      const s = S(windowOf(env));
      return s.corrected ? [adjF(s), boundF(s, 'lo'), boundF(s, 'hi')] : [boundF(s, 'lo'), boundF(s, 'hi')];
    },
    apply: (s) => ({ ...s, phase: 4 }),
    animate: {
      duration: 1.5, lead: 'Pod wykresem pojawia się panel: wynik dla każdej szerokości okna.',
      frame: animated((t, env) => sceneFor(4, env, { ...lookOf(4, env), panel: ease(t) }, t < 0.5 ? tableOf(3, env) : tableOf(4, env))),
    },
  },
  {
    id: 'zagrozenia', title: 'Co nadal zagraża', controls: ['cache', 'restart', 'okno'],
    what: (() => {
      const c3 = evFx(CACHE_ONLY, W_QUICK)[0], c28 = evFx(CACHE_ONLY, W_REPORT)[0], r3 = RESTART_FX, r28 = RESTART_FX;
      const a3 = rnd(S3.jump + c3, 2), a28 = rnd(S28.jump + c28, 2), b3 = rnd(S3.jump + r3, 2), b28 = rnd(S28.jump + r28, 2);
      return `Dwa przełączniki dokładają do szeregu to, co zagraża wąskiemu oknu.

(a) „przebudowa pamięci podręcznej”: tuż po progu ładowanie jest dłuższe o ${f2(CACHE_FX[0])} s w dniu ${T0} i o ${f2(CACHE_FX[1])} s w dniu ${T0 + 1}. To [[zjawisko przejściowe]] (transient effect), które mija samo, a wąskie okno bierze je za efekt: skok z okna ${days(W_QUICK)} zmienia się z ${f2(S3.jump)} na ${f2(S3.jump)} + ${f2(c3)} = ${f2(a3)} s, a z okna ${days(W_REPORT)} z ${f2(S28.jump)} na ${f2(S28.jump)} + ${f2(c28)} = ${f2(a28)} s.

(b) „restart serwera w dniu progu”: od dnia ${T0} ładowanie jest krótsze o ${f2(Math.abs(RESTART_FX))} s z innego powodu. To [[zdarzenie współbieżne]] (concurrent event) z lekcji 11.4, które wchodzi w skok przy każdej szerokości okna: ${f2(S3.jump)} − ${f2(Math.abs(r3))} = ${f2(b3)} s przy oknie ${days(W_QUICK)}, ${f2(S28.jump)} − ${f2(Math.abs(r28))} = ${f2(b28)} s przy oknie ${days(W_REPORT)}.

(c) Wybór okna po obejrzeniu wyniku: pięć okien (${fmtList(W_FIVE.map((w) => String(w)))} dni) dało różnice średnich ${fmtList(MAX_FIVE.map((v) => fmtSigned(v, 2)))} s, więc z takiego zestawu zawsze któreś pasuje do tezy. To [[ogród rozwidlających się ścieżek|ogród ścieżek]] (garden of forking paths) z lekcji 7.9.`;
    })(),
    why: 'Wąskie okno chroni przed powolnymi zjawiskami, takimi jak trend, ale nie przed tym, co dzieje się dokładnie w chwili progu. Zjawisko przejściowe widać po odchyleniach dni tuż po progu od prostej „przed”; pierwsze dni można pominąć, ale o tym decydujemy z góry.',
    formulas: (_s, env) => { const ev = eventsOf(5, env); return [eventF(W_QUICK, ev), eventF(W_REPORT, ev)]; },
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['okno'],
    what: `Raport „${fmtSigned(S28.diff, 2)} s” zmierzył efekt razem z trendem: trend dołożył do wyniku okna ${days(W_REPORT)} ${f2(TREND)} × ${W_REPORT} = ${f2(SHIFT(W_REPORT))} s, więc wynik powinien wynosić ${f2(EFFECT)} + ${f2(SHIFT(W_REPORT))} = ${f2(EXPECTED(W_REPORT))} s. Wynik kolegi, ${f2(S3.diff)} s, jest bliżej, ale wciąż niesie ${f2(TREND)} × ${W_QUICK} = ${f2(SHIFT(W_QUICK))} s trendu i duży szum: przedział skoku z okna ${days(W_QUICK)} sięga od ${f2(S3.lo)} do ${f2(S3.hi)} s. Skok z prostych przy każdej szerokości okna od ${W_STABLE} do ${days(W_MAX)} mieści się między ${f2(Math.min(...FLAT))} a ${f2(Math.max(...FLAT))} s, a przy oknie ${days(14)} wynosi ${f2(S14.jump)} s z przedziałem od ${f2(S14.lo)} do ${f2(S14.hi)} s.

To odpowiedź pod dwoma warunkami: w dniu ${T0} nie zmieniło się nic innego, a pierwsze dni po progu nie są zjawiskiem przejściowym.`,
    why: 'Szerokość okna ustala się przed obejrzeniem wyniku, najlepiej w planie analizy. Gdy w progu zmieniło się coś jeszcze, metoda czasowa tego nie rozdzieli; potrzebna jest grupa, w której zmiana nie weszła (lekcja 11.8).',
    formulas: () => [shiftF(W_REPORT), expectedF(W_REPORT), boundF(S14, 'lo')],
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const wTitle = `${cap(WORDS[WEEKS])} ${plural(WEEKS, 'tydzień', 'tygodnie', 'tygodni')} po: gorzej. ${cap(WORDS[W_QUICK])} dni po: lepiej. Któremu oknu wierzyć?`;
const lesson: Lesson<State> = {
  id: '11.10', title: wTitle, part: 11, level: 'pogłębienie', requires: ['11.7'], defaultSeed: DEFAULT_SEED_X,
  question: `W poniedziałek, dnia ${T0}, serwer zaczął wysyłać paczki zasobów Tarasu w nowej kompresji. Czas ładowania Tarasu od tygodni rośnie, bo dochodzą nowe zasoby. Raport porównał ${fmtCount(WEEKS, 'tydzień', 'tygodnie', 'tygodni')} przed z ${fmtCount(WEEKS, 'tygodniem', 'tygodniami', 'tygodniami')} po: ${f3(S28.pre)} → ${f3(S28.post)} s, „kompresja pogorszyła ładowanie o ${f2(S28.diff)} s”. Kolega porównał ${days(W_QUICK)} przed z ${fmtCount(W_QUICK, 'dniem', 'dniami', 'dniami')} po: ${f3(S3.pre)} → ${f3(S3.post)} s, „poprawa o ${f2(Math.abs(S3.diff))} s”. Która liczba jest bliżej prawdy — i co zagraża porównaniu „tuż przed, tuż po”?`,
  params: [
    { id: 'okno', label: 'szerokość okna', kind: 'slider', default: W_DEFAULT, min: W_MIN, max: W_MAX, step: 1, format: (v) => `${fmtInt(v)} ${v === 1 ? 'dzień' : 'dni'}`, help: 'Liczba dni po każdej stronie progu.' },
    { id: 'cache', label: 'przebudowa pamięci podręcznej', kind: 'toggle', default: false, help: `Dodaje ${fmtNum(CACHE_FX[0], 1)} s w dniu ${T0} i ${fmtNum(CACHE_FX[1], 1)} s w dniu ${T0 + 1}.` },
    { id: 'restart', label: 'restart serwera w dniu progu', kind: 'toggle', default: false, help: `Skraca ładowanie o ${fmtNum(Math.abs(RESTART_FX), 1)} s od dnia ${T0}.` },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
