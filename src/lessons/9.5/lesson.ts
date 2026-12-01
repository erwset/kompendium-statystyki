/**
 * Lekcja 9.5 „Który punkt trzyma cały wniosek?” (Diagnostyka).
 *
 * Krok 1: czwórka Anscombe’a (ta sama prosta, cztery historie). Krok 2: dźwignia na 17 sesjach Areny.
 * Krok 3: wpływ — prosta bez każdej sesji (animacja, predykcja przed nią) i odległość Cooka.
 * Krok 4: lejek (40 sesji, losowane strumieniem STREAM_FUNNEL; przełącznik „równy podział”) i błędy odporne.
 * Krok 5: współliniowość (40 sesji, STREAM_COL; bootstrap 20 razy, STREAM_BOOT) i czynnik inflacji.
 * Krok 6: odpowiedź i lista kontrolna.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A_AT, ANSCOMBE_LINES, B_AT, BAR_ORDER, BOOT_RUNS, COL_B, COL_N, COL_R, DATA17, DEFAULT_SEED_95, FULL, FUNNEL_HIGH, FUNNEL_LOW, FUNNEL_N, FUNNEL_NOISE, FUNNEL_OFFLINE,
  FUNNEL_SHARE, IDX_A, IDX_B, LOO, N17, STREAM_BOOT, STREAM_COL, STREAM_FUNNEL, TYPICAL_RANGE, bootstrapCoefficients, collFitCached, drawCollinear, drawFunnel,
  fitCached, posIn, rangeOf, seCached, stepNo, type Boot, type CollData, type Data, type SeTable,
} from './model';
import {
  baseSessions, cookFormula, cookText, leverageFormula, setki, levText, pEq, resText, sceneOf, seRatioFormula, sesji, slopeText, vifFormula, type Look,
} from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** Ile kroków wykonano (0…6). */
  phase: number;
  /** Lejek (krok 4) i współliniowość (krok 5) — losowane w swoich krokach. */
  funnel: Data | null;
  coll: CollData | null;
  boots: Boot[] | null;
}

// ───────────────────────────── stałe do tekstów ─────────────────────────────

const share = (env: Env): number => (env.params.rowny === true ? 0.5 : FUNNEL_SHARE);
const REST = LOO.filter((_, i) => i !== IDX_A && i !== IDX_B);
const REST_SLOPES = rangeOf(REST.map((f) => f.slope));
const REST_P_MAX = Math.max(...REST.map((f) => f.p));
const REST_COOK_MAX = Math.max(...FULL.cook.filter((_, j) => FULL.keep[j] !== IDX_A && FULL.keep[j] !== IDX_B));
const at = (i: number): number => posIn(FULL, i);
const A_FIT = LOO[IDX_A], B_FIT = LOO[IDX_B];
const stdA = FULL.stdRes[at(IDX_A)], stdB = FULL.stdRes[at(IDX_B)];
const levA = FULL.leverage[at(IDX_A)], levB = FULL.leverage[at(IDX_B)];
const cookA = FULL.cook[at(IDX_A)], cookB = FULL.cook[at(IDX_B)];
const resA = FULL.residuals[at(IDX_A)], resB = FULL.residuals[at(IDX_B)];
const obj100 = (setki: number): string => fmtInt(setki * 100);
const MEAN_LEV = 2 / N17;
/** Zmiana nachylenia po usunięciu A, liczona z pokazanych (dwumiejscowych) nachyleń. */
const SHIFT_A = Math.round(FULL.slope * 100) / 100 - Math.round(A_FIT.slope * 100) / 100;
const X_AT = 10;
const MAX_OTHER_SHIFT = Math.max(...LOO.filter((_, i) => i !== IDX_A).map((f) => Math.abs(f.slope - FULL.slope)));

// ───────────────────────────── widoki ─────────────────────────────

function lookOf(s: State): Look {
  const p = s.phase;
  if (p === 0) return { ...baseSessions('sesje', DATA17, FULL, `${sesji(N17)} Areny i prosta czasu klatki od obiektów. Dwie sesje rzucają się w oczy: A i B.`), names: 'sesje' };
  if (p === 1) return { kind: 'mozaika', pick: true, caption: 'Cztery zbiory, jedna prosta. Pomarańczowa linia jest w każdym taka sama; różnią się reszty pod wykresami.' };
  if (p === 2) return { ...baseSessions('sesje', DATA17, FULL, 'Dolny panel: reszty. Największa należy do B, a A leży niemal na prostej.'), names: 'dzwignia', meanX: 1, resid: 1 };
  if (p === 3) {
    return { ...baseSessions('sesje', DATA17, FULL, 'Słupki: nachylenie po usunięciu jednej sesji. Bez A prosta zmienia kierunek.'), names: 'sesje', ring: IDX_A, bars: 1, barShown: N17, barCur: IDX_A,
      ghost: { fit: A_FIT, label: 'prosta bez sesji A' } };
  }
  if (p === 4) return { ...baseSessions('lejek', s.funnel!, fitCached(s.funnel!), 'Reszty rozchodzą się w prawo jak lejek: im więcej obiektów, tym szerszy rozrzut.'), resid: 1, wedge: 1 };
  if (p === 5) {
    return { kind: 'wspol', c: s.coll!, fit: collFitCached(s.coll!), boots: s.boots!, shown: BOOT_RUNS, caption: 'Dolny wykres: każda niebieska kropka to jedna próba bootstrapu. Leżą wzdłuż kreski stałej sumy.' };
  }
  return { ...baseSessions('sesje', DATA17, FULL, 'Cały wniosek stoi na sesji A: bez niej prosta jest płaska.'), names: 'dzwignia', ring: IDX_A, ghost: { fit: A_FIT, label: 'prosta bez sesji A' } };
}

const setup = (_env: Env): State => ({ phase: 0, funnel: null, coll: null, boots: null });
const view = (s: State): SceneSpec => sceneOf(lookOf(s));

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string) => ({ label, value, text, ...(tag ? { tag } : {}) });
const L1 = ANSCOMBE_LINES[0];
const CEPT = Math.round(L1.intercept * 10) / 10, SLOPE1 = Math.round(L1.slope * 100) / 100;

// ───────────────────────────── predykcja kroku 3 ─────────────────────────────

export const PREDICT_INFLUENCE = '9.5-p-wplyw';
const predictInfluence: PredictTask = {
  kind: 'predykcja', id: PREDICT_INFLUENCE, title: 'która sesja zmieni nachylenie',
  prompt: `Za chwilę dla każdej z ${fmtInt(N17)} sesji policzymy prostą bez niej. Z kroku ${stepNo('dzwignia')} wiesz, że B ma największą resztę, a A leży daleko w osi x. **Usunięcie której sesji najbardziej zmieni nachylenie?**`,
  input: { type: 'choice', options: [
    { id: 'A', text: `Sesji A (${obj100(A_AT[0])} obiektów, ${fmtInt(A_AT[1])} ms)` },
    { id: 'B', text: `Sesji B (${obj100(B_AT[0])} obiektów, ${fmtInt(B_AT[1])} ms)` },
    { id: 'rowno', text: 'Każdej mniej więcej tak samo' },
  ] },
  hints: [
    'Prostą przechyla punkt, który ma czym przechylić, a nie każdy, który leży daleko od prostej.',
    `Porównaj dźwignie z kroku ${stepNo('dzwignia')}: sesje A i B bardzo się różnią.`,
    `Bez B nachylenie wynosi ${slopeText(B_FIT.slope)} (ze wszystkimi ${slopeText(FULL.slope)}), bez A wynosi ${slopeText(A_FIT.slope)}. Zmienia się tylko przy A.`,
  ],
  explanation: `Bez A nachylenie spada z ${slopeText(FULL.slope)} do ${slopeText(A_FIT.slope)}. Bez B prawie się nie zmienia (${slopeText(B_FIT.slope)}). Największa reszta (B: ${resText(resB)} ms) to nie największy wpływ.`,
  reveal: (answer) => {
    const g = String(answer);
    return {
      truthText: `bez A: ${slopeText(A_FIT.slope)}; bez B: ${slopeText(B_FIT.slope)}; ze wszystkimi: ${slopeText(FULL.slope)}`,
      verdict: g === 'A' ? 'trafione' : 'daleko',
      comment: g === 'A' ? `Tak: A ma dźwignię ${levText(levA)}, więc sama potrafi przechylić prostą.`
        : g === 'B' ? `B ma największą resztę (${resText(resB)} ms), ale leży w środku osi x (dźwignia ${levText(levB)}), więc co najwyżej podnosi prostą. „Najdalej od prostej” nie znaczy „najgroźniejsza”.`
        : `Usunięcie A zmienia nachylenie o ${slopeText(Math.abs(FULL.slope - A_FIT.slope))}, usunięcie którejkolwiek z pozostałych sesji najwyżej o ${slopeText(MAX_OTHER_SHIFT)}. Wpływ zależy od dźwigni, więc sesje nie są równe.`,
    };
  },
  samples: { correct: 'A', wrong: 'B' },
};

// ───────────────────────────── kroki ─────────────────────────────

function funnelVerdict(t: SeTable): string {
  const o = t.pOrdinary < 0.05, h = t.pHc3 < 0.05;
  if (o && !h) return 'Zwykły błąd ogłosiłby związek, którego nie ma (prawdziwe nachylenie wynosi 0); odporny błąd tego nie robi.';
  if (o && h) return 'Tu oba błędy ogłaszają związek, którego nie ma: to zdarza się, tylko rzadziej przy błędzie odpornym.';
  if (!o && !h) return 'W tym losowaniu żaden błąd nie ogłasza związku. Różnicę widać dopiero w wielu powtórzeniach.';
  return 'W tym losowaniu tylko błąd odporny ogłasza związek: zdarza się, to losowanie.';
}
const sharePct = (env: Env): string => fmtPct(share(env));

const steps: Array<Step<State>> = [
  {
    id: 'anscombe', title: 'Ta sama prosta, cztery historie',
    what: `Cztery zbiory z lekcji 1.10 (czwórka Anscombe’a), tu przebrane za sesje: x to obiekty w setkach, y to czas klatki. Każdy ma tę samą prostą ${fmtFixed(CEPT, 1)} + ${fmtFixed(SLOPE1, 2)} × obiekty i to samo [[R²]] ${fmtFixed(L1.r2, 2)}. Przy ${fmtInt(X_AT)} setkach obiektów daje ${fmtFixed(CEPT, 1)} + ${fmtFixed(SLOPE1, 2)} × ${fmtInt(X_AT)} = ${fmtFixed(CEPT + SLOPE1 * X_AT, 1)} ms. Pod wykresami leżą reszty. W zbiorze I są bezładne. W II tworzą łuk, czyli zły kształt (lekcja 9.2). W III jeden punkt leży daleko od prostej, a pozostałe tworzą prawie idealną inną prostą: to [[wartość odstająca]] z lekcji 1.6. W IV prawie wszystkie punkty mają tę samą liczbę obiektów (pionowa kreska), a prosta istnieje tylko dzięki jednemu punktowi daleko w x.`,
    why: `Dopasowanie podaje te same liczby w czterech różnych historiach. Rozróżnią je dopiero reszty i pojedyncze punkty. W kroku ${stepNo('dzwignia')} policzymy, który punkt może przechylić prostą.`,
    formulas: () => [{ result: term(`przewidywanie przy ${fmtInt(X_AT)} setkach obiektów (ms)`, CEPT + SLOPE1 * X_AT, fmtFixed(CEPT + SLOPE1 * X_AT, 1), 'model'), expr: [term('przesunięcie', L1.intercept, fmtFixed(CEPT, 1)), '+', term('nachylenie', L1.slope, fmtFixed(SLOPE1, 2)), '×', term('obiekty (setki)', X_AT, fmtInt(X_AT))], note: 'To samo w zbiorach I, II, III i IV.' }],
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'dzwignia', title: 'Dźwignia',
    what: `Wracamy do ${sesji(N17)} Areny: prosta, reszty w dolnym panelu i kreska średniej x (${setki(fmtFixed(FULL.meanX, 2))} obiektów). Największą resztę ma B (${resText(resB)} ms), a A tylko ${resText(resA)} ms, bo prosta podeszła do niej. Za to A leży daleko od środka chmury w osi x. Tę odległość mierzy [[dźwignia]] (leverage): dźwignia = 1 / liczba sesji + (x − średnia x)² / suma kwadratów odchyleń x. Dla A: 1 / ${fmtInt(N17)} + (${fmtInt(A_AT[0])} − ${fmtFixed(FULL.meanX, 2)})² / ${fmtFixed(FULL.ssx, 1)} = ${fmtFixed(1 / N17, 3)} + ${fmtFixed(levA - 1 / N17, 3)} = ${levText(levA)}. Dla B: 1 / ${fmtInt(N17)} + (${fmtInt(B_AT[0])} − ${fmtFixed(FULL.meanX, 2)})² / ${fmtFixed(FULL.ssx, 1)} daje ${levText(levB)}.`,
    why: `Punkt daleko w osi x działa jak długie ramię dźwigni: może przechylić prostą. Punkt w środku x (B) może ją tylko podnieść. Dźwignie wszystkich sesji sumują się do dwóch (przesunięcie i nachylenie), czyli średnio ${fmtFixed(MEAN_LEV, 3)}; A ma ${krotnie(levA / MEAN_LEV)} tyle. Dźwignia mówi, ile wpływu sesja *ma*. Czy go *używa*, pokaże usuwanie.`,
    formulas: () => [leverageFormula('A', A_AT[0], DATA17.x), leverageFormula('B', B_AT[0], DATA17.x)],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'wplyw', title: 'Wpływ: usuń po kolei', predict: predictInfluence,
    what: `Dla każdej z ${fmtInt(N17)} sesji liczymy prostą bez niej i zapisujemy nachylenie: słupki. Bez B nachylenie wynosi ${slopeText(B_FIT.slope)}, bez A ${slopeText(A_FIT.slope)}, bez każdej z pozostałych ${fmtCount(N17 - 2, 'sesji', 'sesji', 'sesji')} od ${slopeText(REST_SLOPES[0])} do ${slopeText(REST_SLOPES[1])} (przy żadnej p nie przekracza ${fmtFixed(REST_P_MAX, 4)}). Kreska to nachylenie ze wszystkimi sesjami, ${slopeText(FULL.slope)}. Sesja, której usunięcie zmienia wniosek, to [[punkt wpływowy]] (influential point). Jedną liczbą łączącą resztę i dźwignię jest [[odległość Cooka]] (Cook’s distance). Potrzebna jest do niej reszta standaryzowana: reszta podzielona przez typowy rozmiar reszty, z poprawką na dźwignię. Odległość Cooka = (reszta standaryzowana)² / 2 × dźwignia / (1 − dźwignia), gdzie 2 to liczba współczynników prostej (przesunięcie i nachylenie). A: ${cookText(cookA)}, B: ${cookText(cookB)}, każda z pozostałych najwyżej ${cookText(REST_COOK_MAX)}.`,
    why: `Największa reszta (B: ${resText(resB)} ms) to nie największy wpływ. A ma resztę tylko ${resText(resA)} ms, bo prosta sama do niej podeszła. Odległość Cooka jest duża dopiero wtedy, gdy reszta i dźwignia są duże jednocześnie.`,
    formulas: () => [cookFormula('A', stdA, levA, cookA), cookFormula('B', stdB, levB, cookB)],
    apply: (s) => ({ ...s, phase: 3 }),
    animate: { duration: 7, lead: 'Dla każdej sesji liczymy prostą bez niej i dopisujemy słupek.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const p = t * N17, cur = Math.min(N17 - 1, Math.floor(p)), sess = BAR_ORDER[cur], fade = Math.min(1, t * 10);
        return sceneOf({ ...baseSessions('sesje', DATA17, LOO[sess], 'Bez jednej sesji: nowa prosta, nowy słupek.'), removed: [sess], ghost: { fit: FULL, label: 'prosta ze wszystkimi sesjami' }, names: 'dzwignia',
          meanX: 1 - fade, resid: 1 - fade, ring: sess, bars: fade, barShown: p, barCur: sess });
      } },
  },
  {
    id: 'lejek', title: 'Nierówny rozrzut', controls: ['rowny'],
    what: (s, env) => {
      const d = s.funnel!, t = seCached(d), off = share(env) === 0.5 ? FUNNEL_OFFLINE.equal : FUNNEL_OFFLINE.unequal;
      return `Nowy zestaw: ${fmtCount(FUNNEL_N, 'sesja', 'sesje', 'sesji')}, ${sharePct(env)} z ${fmtInt(FUNNEL_LOW[0] * 100)}–${fmtInt(FUNNEL_LOW[1] * 100)} obiektami, reszta z ${fmtInt(FUNNEL_HIGH[0] * 100)}–${fmtInt(FUNNEL_HIGH[1] * 100)}. Rozrzut czasu klatki rośnie z obiektami (${fmtNum(FUNNEL_NOISE, 1)} ms na setkę), a prawdziwe nachylenie wynosi 0. Wykres reszt ma kształt lejka: wąski po lewej, szeroki po prawej. To [[niestały rozrzut reszt]] (heteroscedasticity). W tym losowaniu nachylenie wyszło ${slopeText(t.slope)}; zwykły błąd standardowy ${fmtFixed(t.seOrdinary, 3)} daje ${pEq(t.pOrdinary)}, a [[błędy odporne]] (robust standard errors, wersja HC3), liczone bez założenia stałego rozrzutu, dają ${fmtFixed(t.seHc3, 3)} i ${pEq(t.pHc3)}. ${funnelVerdict(t)}\n\nW ${fmtInt(FUNNEL_OFFLINE.runs)} symulacji tej konstrukcji (policzonych poza aplikacją) zwykły błąd ogłasza „istotne” nachylenie w ${fmtPct(off.ordinary)} przypadków zamiast w ${fmtPct(0.05)}, a błąd HC3 w ${fmtPct(off.hc3)}.`;
    },
    why: (_s, env) => `Lejek nie psuje prostej: nachylenie nadal trafia średnio w prawdę. Psuje przedziały i wartości p. Zwykły błąd uśrednia rozrzut po wszystkich sesjach, a nachylenie zależy najbardziej od sesji z wieloma obiektami, gdzie rozrzut jest największy, więc błąd wychodzi za mały.${share(env) === 0.5 ? ' Przy równym podziale sesji szkoda jest mniejsza, bo nie dominuje ich mała grupa.' : ' Przełącz „równy podział”: przy równych grupach szkoda jest mniejsza.'}`,
    formulas: (s) => [{ ...seRatioFormula(seCached(s.funnel!)), note: 'W tym losowaniu.' }],
    apply: (s, env) => ({ ...s, phase: 4, funnel: drawFunnel(env.rng(STREAM_FUNNEL), 1, share(env)) }),
  },
  {
    id: 'wspolliniowosc', title: 'Współliniowość',
    what: (s) => {
      const c = s.coll!, f = collFitCached(c), bs = s.boots!;
      const r1 = rangeOf(bs.map((b) => b.b1)), r2 = rangeOf(bs.map((b) => b.b2)), rs = rangeOf(bs.map((b) => b.b1 + b.b2));
      return `Nowy zestaw: ${fmtCount(COL_N, 'sesja', 'sesje', 'sesji')} z dwiema kolumnami niosącymi prawie tę samą informację: obiekty w kadrze i liczba trójkątów (dziesiątki tysięcy) mają [[korelacja|korelację]] ${fmtFixed(f.corr, 2)}. Czas klatki zależy od obu po ${fmtNum(COL_B, 1)} (tylko w symulacji). ${fmtInt(BOOT_RUNS)} razy losujemy sesje ze zwracaniem ([[bootstrap]]) i dopasowujemy model z obiema kolumnami. Współczynnik przy obiektach skacze od ${fmtFixed(r1[0], 2)} do ${fmtFixed(r1[1], 2)}, przy trójkątach od ${fmtFixed(r2[0], 2)} do ${fmtFixed(r2[1], 2)}, a ich suma tylko od ${fmtFixed(rs[0], 2)} do ${fmtFixed(rs[1], 2)}. To [[współliniowość]] (collinearity). Miarą jest [[czynnik inflacji wariancji]] (variance inflation factor, VIF) = 1 / (1 − korelacja²) = 1 / (1 − ${fmtFixed(f.corr, 2)}²) = 1 / ${fmtNum(1 - f.corr * f.corr, 4)} = ${fmtFixed(f.vif, 1)}. Błędy standardowe obu współczynników rosną o czynnik √${fmtFixed(f.vif, 1)} = ${fmtFixed(Math.sqrt(f.vif), 1)}, czyli ${krotnie(Math.sqrt(f.vif), 1)}.`;
    },
    why: (s) => `Model nie umie rozdzielić dwóch kolumn, które zawsze idą razem, więc dzieli wpływ między nie na chybił trafił, a ich suma zostaje prawie stała. Przewidywania z obu kolumn razem są w porządku (R² ${fmtFixed(collFitCached(s.coll!).r2, 2)}), pojedyncze współczynniki nie. Pytanie „która z kolumn spowalnia?” trzeba rozstrzygnąć poza tym modelem: zostawić jedną kolumnę albo połączyć je w jedną.`,
    formulas: (s) => [{ ...vifFormula(collFitCached(s.coll!).corr), note: `Błąd standardowy współczynnika przy obiektach: ${fmtFixed(collFitCached(s.coll!).se1, 3)} zamiast ${fmtFixed(collFitCached(s.coll!).se1Independent, 3)} przy niezależnych kolumnach.` }],
    apply: (s, env) => {
      const coll = drawCollinear(env.rng(STREAM_COL), COL_R);
      return { ...s, phase: 5, coll, boots: bootstrapCoefficients(coll, env.rng(STREAM_BOOT)) };
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź i lista kontrolna',
    what: `Wniosek „obiekty spowalniają Arenę” stoi na jednej sesji, A: dźwignia ${levText(levA)}, odległość Cooka ${cookText(cookA)}. To automatyczny test wydajności z bardzo dużą sceną, nie sesja gracza. Ze wszystkimi ${fmtInt(N17)} sesjami nachylenie wynosi ${slopeText(FULL.slope)} (${pEq(FULL.p)}), bez A ${slopeText(A_FIT.slope)} (${pEq(A_FIT.p)}). Raport podaje oba wyniki i powód.\n\nLista kontrolna przed ogłoszeniem wniosku: (1) wykres reszt: łuk (lekcja 9.2) albo lejek (krok ${stepNo('lejek')})? (2) dźwignia i wpływ: czy wniosek przeżyje usunięcie jednego punktu? (3) korelacje między kolumnami: współliniowość? (4) czy dane są niezależne (lekcja 8.G3, a przy grupach lekcja 9.11)?`,
    why: `Sesję A wolno wyłączyć, bo wiemy, czym jest (test wydajności), i wiemy to niezależnie od wyniku. Gdyby wyglądała jak zwykła sesja gracza, uczciwy raport pokazałby wynik z nią i bez niej. Usuwanie punktów dlatego, że przeszkadzają, kończy się tym, że zawsze coś wychodzi (pułapka 1).`,
    formulas: () => [{ result: term('zmiana nachylenia po usunięciu sesji A', SHIFT_A, fmtFixed(SHIFT_A, 2), 'wplyw'),
      expr: [term('nachylenie ze wszystkimi sesjami', Number(slopeText(FULL.slope).replace(',', '.')), slopeText(FULL.slope), 'model'), '− (', term('nachylenie bez sesji A', Number(slopeText(A_FIT.slope).replace('−', '-').replace(',', '.')), slopeText(A_FIT.slope), 'prosta'), ')'], note: 'Z pokazanych, zaokrąglonych liczb.' }],
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const lesson: Lesson<State> = {
  id: '9.5', title: 'Który punkt trzyma cały wniosek?', part: 9, level: 'pogłębienie', requires: ['9.2'], defaultSeed: DEFAULT_SEED_95,
  question: `${sesji(N17)} w Arenie, prosta czasu klatki od obiektów: +${slopeText(FULL.slope)} ms na 100 obiektów, ${pEq(FULL.p)}. W raporcie stoi „obiekty wyraźnie spowalniają Arenę”. Na wykresie rzucają się w oczy dwie sesje: jedna z czasem klatki ${fmtInt(B_AT[1])} ms w środku chmury i jedna z ${obj100(A_AT[0])} obiektami (reszta ma ${fmtInt(TYPICAL_RANGE[0])}–${fmtInt(TYPICAL_RANGE[1])}). Czy wniosek przetrwa sprawdzenie i czego jeszcze trzeba szukać, zanim się go ogłosi?`,
  params: [{ id: 'rowny', label: 'równy podział obiektów', kind: 'toggle', default: false, help: 'Krok lejka: połowa sesji z małą, połowa z dużą liczbą obiektów. Szkoda z lejka jest wtedy mniejsza.' }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
