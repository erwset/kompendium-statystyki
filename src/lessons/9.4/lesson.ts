/**
 * Lekcja 9.4 — Regresja wieloraka: „Więcej obiektów — szybsza klatka?”.
 * Prosta mówi „obiekty przyspieszają”, trzecia kolumna (wynik testu sprzętu) to wyjaśnia: przekrój, płaszczyzna,
 * czytanie współczynnika, wzór na odwrócenie znaku, oczyszczanie kolumn.
 */
import { lerp, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, verbFor } from '../../engine/format';
import { lerpCamera } from '../../engine/anim';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { BAND, DEFAULT_SEED_94, EX_OBJ, EX_W, GEN, N, UNIT, drawMain, fitsOf, bandLine, stepNo, truthSimple, type Data, type Fits } from './model';
import { CAMS, CAM_FLAT, CAM_FLAT_P, VIEWS, cloudScene, viewOf, type CloudOpts, type Plane } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; d: Data }

// ───────────── liczby pokazywane (zaokrąglone raz, dalej liczone z pokazanych) ─────────────

export const r2 = (x: number): number => Math.round(x * 100) / 100;
export const f2 = (x: number): string => fmtFixed(x, 2);
/** Nachylenie prostej z pokazanych sum (1 miejsce po przecinku). */
export function simpleShown(f: Fits): { sxy: number; sxx: number; slope: number } {
  const sxy = Math.round(f.simple.sxy * 10) / 10, sxx = Math.round(f.simple.sxx * 10) / 10;
  return { sxy, sxx, slope: sxy / sxx };
}
export const planeShown = (f: Fits): Plane => ({ a: r2(f.plane.a), bo: r2(f.plane.bo), bw: r2(f.plane.bw) });
/** „+ 1,02 × 7” albo „− 2,47 × 8” — współczynnik ze znakiem jako działanie. */
export const term = (b: number, x: string): string => `${b < 0 ? '−' : '+'} ${f2(Math.abs(b))} × ${x}`;
export const predShown = (p: Plane, obj: number, w: number): number => p.a + p.bo * obj + p.bw * w;
/** Krok 6: współczynnik obiektów + współczynnik sprzętu × nachylenie „wynik od obiektów” (z pokazanych liczb). */
export const identityShown = (f: Fits): { bo: number; bw: number; delta: number; value: number } => {
  const p = planeShown(f), delta = r2(f.delta);
  return { bo: p.bo, bw: p.bw, delta, value: p.bo + p.bw * delta };
};
/** Krok 7: sumy iloczynów i kwadratów reszt (2 miejsca) i nachylenie z nich. */
export function residShown(f: Fits): { sxy: number; sxx: number; slope: number } {
  let sxy = 0, sxx = 0;
  for (let i = 0; i < f.av.rx.length; i++) { sxy += f.av.rx[i] * f.av.ry[i]; sxx += f.av.rx[i] ** 2; }
  sxy = r2(sxy); sxx = r2(sxx);
  return { sxy, sxx, slope: sxy / sxx };
}

const t = (label: string, value: number, text: string, tag?: string): { label: string; value: number; text: string; tag?: string } => ({ label, value, text, tag });

// ───────────── widok ─────────────

const CAPTION: Record<number, string> = {
  0: 'Każda kulka to jedna sesja: w prawo — obiekty w kadrze, w górę — czas klatki.',
  1: 'Pomarańczowa prosta: czas klatki przewidywany z samej liczby obiektów.',
  2: 'Głębokość to wynik testu sprzętu. Cień na podłodze pomaga ocenić, jak daleko leży kulka.',
  3: 'Płyta wycina sesje o prawie tym samym wyniku sprzętu; pomarańczowa prosta pasuje tylko do nich.',
  4: 'Pomarańczowa siatka to płaszczyzna; kreski od kulek to odstępy pionowe.',
  5: 'Pogrubione linie biegną wzdłuż obiektów, każda przy innym wyniku sprzętu. Dwie kulki: przykład z tekstu.',
  6: `Płaszczyzna i prosta z kroku ${stepNo('prosta')} przez tę samą chmurę.`,
  7: 'Reszta obiektów i reszta czasu klatki po usunięciu sprzętu; pomarańczowa prosta przez te punkty.',
  8: 'Płaszczyzna: obiekty wydłużają klatkę, mocniejszy sprzęt ją skraca.',
};

function opts(s: State, env: Env, ph: number): CloudOpts {
  const f = fitsOf(s.d), v = viewOf(env.params.widok);
  const plane: Plane = { a: f.plane.a, bo: f.plane.bo, bw: f.plane.bw };
  const simple = { a: f.simple.intercept, b: f.simple.slope };
  const base: CloudOpts = { cam: CAMS[v], view: v, caption: CAPTION[ph], depth: 1, shadow: 1 };
  switch (ph) {
    case 0: return { cam: CAM_FLAT, view: 'flat', caption: CAPTION[0], depth: 0 };
    case 1: return { cam: CAM_FLAT, view: 'flat', caption: CAPTION[1], depth: 0, simple, title: `nachylenie ${f2(simpleShown(f).slope)} ms na 100 obiektów` };
    case 2: return { ...base, simple: { ...simple, opacity: 0.35 } };
    case 3: { const bl = bandLine(s.d, BAND[0], BAND[1]); return { ...base, band: { lo: BAND[0], hi: BAND[1], line: bl ? { a: bl.intercept, b: bl.slope } : null } }; }
    case 4: return { ...base, plane, resid: 1 };
    case 5: return { ...base, plane: { ...plane, along: 1 }, resid: 1, example: { obj: EX_OBJ, w: EX_W } };
    case 6: return { ...base, plane, simple };
    case 7: return { cam: CAM_FLAT, view: 'flat', caption: CAPTION[7], depth: 1, resChart: { m: 1, rx: f.av.rx, ry: f.av.ry, slope: f.av.slope, line: 1 } };
    default: return { ...base, plane, simple: { ...simple, opacity: 0.35 } };
  }
}
const view = (s: State, env: Env): SceneSpec => cloudScene(s.d, opts(s, env, s.phase));

// ───────────── wzory ─────────────

function slopeFormula(f: Fits): LiveFormula {
  const sh = simpleShown(f);
  return { result: t('nachylenie prostej (ms na 100 obiektów)', sh.slope, f2(sh.slope), 'prosta'),
    expr: [t('suma iloczynów odchyleń obiektów i czasu', sh.sxy, fmtFixed(sh.sxy, 1)), '/', t('suma kwadratów odchyleń obiektów', sh.sxx, fmtFixed(sh.sxx, 1))] };
}
function session1Formula(s: State): LiveFormula {
  const p = planeShown(fitsOf(s.d)), o = s.d.obj[0], w = s.d.w[0], v = predShown(p, o, w);
  return { result: t('przewidywanie dla sesji 1 (ms)', v, f2(v), 'plaszczyzna'),
    expr: [t('przesunięcie', p.a, f2(p.a)), '+', t('współczynnik obiektów', p.bo, f2(p.bo)), '×', t('obiekty sesji 1 (setki)', o, f2(o), 'sesja'),
      '+', '(', t('współczynnik sprzętu', p.bw, f2(p.bw)), ')', '×', t('wynik sprzętu sesji 1', w, f2(w), 'sesja')],
    note: `Sesja 1 naprawdę: ${fmtFixed(s.d.frame[0], 1)} ms; różnica to jej odstęp od płaszczyzny.` };
}
function readFormula(s: State): LiveFormula {
  const p = planeShown(fitsOf(s.d)), a = predShown(p, EX_OBJ, EX_W), b = predShown(p, EX_OBJ + 1, EX_W);
  return { result: t('zmiana przewidywania (ms)', b - a, f2(b - a), 'wzdluz'),
    expr: [t(`przewidywanie przy ${fmtInt((EX_OBJ + 1) * UNIT)} obiektach`, b, f2(b), 'przyklad'), '−', t(`przewidywanie przy ${fmtInt(EX_OBJ * UNIT)} obiektach`, a, f2(a), 'przyklad')] };
}
function identityFormula(f: Fits): LiveFormula {
  const id = identityShown(f);
  return { result: t('nachylenie prostej (ms na 100 obiektów)', id.value, f2(id.value), 'prosta'),
    expr: [t('współczynnik obiektów', id.bo, f2(id.bo), 'plaszczyzna'), '+', '(', t('współczynnik sprzętu', id.bw, f2(id.bw), 'plaszczyzna'), ')', '×',
      t('o ile wyższy wynik sprzętu przy 100 obiektach więcej', id.delta, f2(id.delta))] };
}
function residFormula(f: Fits): LiveFormula {
  const r = residShown(f);
  return { result: t('nachylenie prostej reszt (ms na 100 obiektów)', r.slope, f2(r.slope), 'oczyszczone'),
    expr: [t('suma iloczynów reszt obiektów i reszt czasu', r.sxy, f2(r.sxy)), '/', t('suma kwadratów reszt obiektów', r.sxx, f2(r.sxx))] };
}

/** R² płaszczyzny z pokazanych sum (1 miejsce): 1 − suma kwadratów reszt / suma kwadratów odchyleń czasu. */
export function r2Shown(s: State): { rss: number; tss: number; value: number } {
  const f = fitsOf(s.d), y = s.d.frame, m = y.reduce((a, b) => a + b, 0) / y.length;
  let tss = 0; for (const v of y) tss += (v - m) ** 2;
  const rss = Math.round((1 - f.plane.r2) * tss * 10) / 10;
  tss = Math.round(tss * 10) / 10;
  return { rss, tss, value: 1 - rss / tss };
}
function r2Formula(s: State): LiveFormula {
  const r = r2Shown(s);
  return { result: t('R² płaszczyzny', r.value, f2(r.value), 'plaszczyzna'),
    expr: ['1', '−', t('suma kwadratów reszt płaszczyzny', r.rss, fmtFixed(r.rss, 1), 'odstep'), '/', t('całkowita suma kwadratów', r.tss, fmtFixed(r.tss, 1))] };
}

// ───────────── predykcja w kroku 3 ─────────────

export const PREDICT_BAND = '9.4-p-przekroj';
const predictBand: PredictTask = {
  kind: 'predykcja', id: PREDICT_BAND, title: 'Nachylenie w przekroju',
  prompt: `Płyta wytnie tylko sesje o prawie tym samym wyniku sprzętu: od ${fmtNum(BAND[0])} do ${fmtNum(BAND[1])} tys. pkt. **Jakie nachylenie będzie miała prosta dopasowana tylko do nich?**`,
  input: { type: 'choice', options: [
    { id: 'ujemne', text: 'ujemne, jak w całych danych' },
    { id: 'zero', text: 'bliskie zera' },
    { id: 'dodatnie', text: 'dodatnie' },
  ] },
  hints: [
    'Wewnątrz płyty sprzęt prawie się nie zmienia. Co wtedy zostaje z różnic między sesjami?',
    'Grafik mówi, że każdy obiekt to praca dla karty. Przy tej samej karcie więcej pracy to…',
    'Przy prawie ustalonym sprzęcie więcej obiektów to dłuższa klatka, więc prosta w płycie rośnie: nachylenie dodatnie.',
  ],
  explanation: 'W płycie wynik sprzętu prawie się nie zmienia, więc zostaje sam wpływ obiektów: więcej obiektów, dłuższa klatka.',
  reveal: (answer, state) => {
    const bl = bandLine((state as State).d, BAND[0], BAND[1]), sl = bl ? bl.slope : 0;
    const truthText = `${fmtSigned(sl, 2)} ms na 100 obiektów`;
    const luck = sl > 0 ? '' : ' W tym losowaniu wyszło inaczej, ale rachunek generatora daje nachylenie dodatnie.';
    if (answer === 'dodatnie') return { truthText, verdict: 'trafione', comment: `Tak: przy tym samym sprzęcie obiekty spowalniają klatkę.${luck}` };
    if (answer === 'zero') return { truthText, verdict: 'blisko', comment: `Dobrze, że nie ujemne: znak z całych danych tworzył sprzęt. Ale w płycie obiekty nadal kosztują — klatka rośnie z liczbą obiektów.${luck}` };
    return { truthText, verdict: 'daleko', comment: 'Kusi, bo to te same dane. Ale płyta usuwa różnice sprzętu, a to one tworzyły ujemny znak: w płycie mocne i słabe maszyny się nie mieszają.' };
  },
  samples: { correct: 'dodatnie', wrong: 'ujemne' },
};

// ───────────── kroki ─────────────

const at = (ph: number) => (s: State): State => ({ ...s, phase: ph });

const steps: Array<Step<State>> = [
  {
    id: 'prosta', title: 'Prosta mówi: obiekty przyspieszają',
    what: (s) => {
      const sl = simpleShown(fitsOf(s.d)).slope;
      const dir = sl < 0 ? 'im więcej obiektów w kadrze, tym *krótsza* klatka' : 'im więcej obiektów w kadrze, tym dłuższa klatka';
      return `Prowadzimy przez ${fmtCount(N, 'sesję', 'sesje', 'sesji')} z Areny [[prosta regresji|prostą regresji]] czasu klatki od liczby obiektów (lekcja 9.1). Jej [[nachylenie]] wynosi ${f2(sl)} ms na 100 obiektów: ${dir}.`;
    },
    why: 'To wynik, któremu grafik nie wierzy: każdy obiekt to praca dla karty graficznej. Zanim go przyjmiemy, sprawdzimy, czego prosta nie widzi.',
    formulas: (s) => [slopeFormula(fitsOf(s.d))],
    apply: at(1),
  },
  {
    id: 'glebia', title: 'Trzecia kolumna: wynik sprzętu', controls: ['widok'],
    what: (s) => `Każda sesja dostaje głębokość: wynik testu wydajności sprzętu z instalacji (tys. pkt). Im głębiej, tym mocniejszy sprzęt. Obróć scenę albo wybierz widok „z boku”: im mocniejszy sprzęt, tym krótsza klatka i tym więcej obiektów. [[korelacja|Korelacja]] obiektów z wynikiem sprzętu wynosi ${f2(fitsOf(s.d).corr)}.`,
    why: `Obiekty i sprzęt idą w parze: mocniejszy sprzęt rysuje dalej, więc ma w kadrze więcej obiektów. Kto ma dużo obiektów, ma zwykle mocną kartę — a mocna karta skraca klatkę. Prosta z kroku ${stepNo('prosta')} widziała tylko obiekty.`,
    apply: at(2),
    animate: { duration: 2.5, lead: 'Kulki odjeżdżają w głąb, każda na głębokość swojego wyniku sprzętu, a kamera obraca się na ukos.',
      frame: (prev, next, tt, env) => {
        if (tt <= 0) return view(prev, env);
        if (tt >= 1) return view(next, env);
        const p = phase(tt, 0, 0.6), c = phase(tt, 0.2, 1), f = fitsOf(next.d), v = viewOf(env.params.widok);
        return cloudScene(next.d, { cam: lerpCamera(CAM_FLAT_P, CAMS[v], c), view: v, caption: CAPTION[2], depth: p, zOpacity: phase(tt, 0.9, 1), shadow: p,
          simple: { a: f.simple.intercept, b: f.simple.slope, opacity: lerp(1, 0.35, p) }, title: opts(prev, env, 1).title, titleOpacity: 1 - p });
      } },
  },
  {
    id: 'przekroj', title: 'Przekrój nożem', predict: predictBand, controls: ['widok'],
    what: (s) => {
      const bl = bandLine(s.d, BAND[0], BAND[1]);
      if (!bl) return `Płyta wycina sesje z wynikiem sprzętu od ${fmtNum(BAND[0])} do ${fmtNum(BAND[1])} tys. pkt, ale w tym losowaniu jest ich za mało na prostą.`;
      const sign = bl.slope > 0 ? 'dodatnie: w płycie więcej obiektów to dłuższa klatka' : bl.slope < 0 ? 'ujemne' : 'zerowe';
      return `Płyta wycina sesje z wynikiem sprzętu od ${fmtNum(BAND[0])} do ${fmtNum(BAND[1])} tys. pkt: ${verbFor(bl.n, 'jest', 'są', 'jest')} w niej ${fmtCount(bl.n, 'sesja', 'sesje', 'sesji')} z ${fmtInt(N)}. Pozostałe przygasają. Prosta dopasowana tylko do sesji z płyty ma nachylenie ${fmtSigned(bl.slope, 2)} ms na 100 obiektów — ${sign}.`;
    },
    why: `Przy prawie tym samym sprzęcie obiekty spowalniają klatkę — tak, jak mówi grafik. Ale płyta bierze tylko część sesji, więc jej nachylenie mocno skacze między losowaniami, a wynik sprzętu wciąż różni się w niej o ${fmtNum(BAND[1] - BAND[0])} tys. pkt. W kroku ${stepNo('plaszczyzna')} użyjemy wszystkich sesji naraz.`,
    apply: at(3),
    animate: { duration: 1.8, lead: 'Płyta wjeżdża w chmurę, sesje spoza niej przygasają.',
      frame: (prev, next, tt, env) => {
        if (tt <= 0) return view(prev, env);
        if (tt >= 1) return view(next, env);
        const o = opts(next, env, 3), p = phase(tt, 0, 0.6), q = phase(tt, 0.6, 1);
        return cloudScene(next.d, { ...o, simple: { ...opts(prev, env, 2).simple!, opacity: 0.35 * (1 - p) }, band: { ...o.band!, opacity: p, line: o.band!.line && q > 0 ? o.band!.line : null } });
      } },
  },
  {
    id: 'plaszczyzna', title: 'Płaszczyzna zamiast noża', controls: ['widok'],
    what: (s) => {
      const p = planeShown(fitsOf(s.d));
      return `Zamiast kroić, dopasowujemy płaszczyznę [[metoda najmniejszych kwadratów|metodą najmniejszych kwadratów]]: suma kwadratów pionowych odstępów kulek od płaszczyzny ma być najmniejsza, jak w lekcji 9.1. Wychodzi: przewidywanie = ${f2(p.a)} ${term(p.bo, 'obiekty')} ${term(p.bw, 'wynik sprzętu')}. To [[regresja wieloraka]] (multiple regression): przewidywanie jednej kolumny z kilku naraz. Liczby przy kolumnach to [[współczynnik|współczynniki]] (coefficients): ${f2(p.bo)} ms na 100 obiektów i ${f2(p.bw)} ms na tys. pkt.`;
    },
    why: (s) => `Jeden rachunek wykorzystuje wszystkie ${fmtCount(N, 'sesję', 'sesje', 'sesji')}, a nie tylko te z płyty. Pionowe kreski to odstępy od płaszczyzny — to ich kwadraty płaszczyzna minimalizuje. Wzór pod sceną liczy przewidywanie dla sesji 1 (${fmtCount(Math.round(s.d.obj[0] * UNIT), 'obiekt', 'obiekty', 'obiektów')}, wynik ${f2(s.d.w[0])} tys. pkt).`,
    formulas: (s) => [session1Formula(s)],
    apply: at(4),
    animate: { duration: 2.2, lead: 'Siatka płaszczyzny opada na chmurę, potem od kulek wyrastają odstępy.',
      frame: (prev, next, tt, env) => {
        if (tt <= 0) return view(prev, env);
        if (tt >= 1) return view(next, env);
        const o = opts(next, env, 4), p = phase(tt, 0, 0.6), q = phase(tt, 0.6, 1), b = opts(prev, env, 3).band!;
        return cloudScene(next.d, { ...o, plane: { ...o.plane!, lift: (1 - p) * 4, opacity: 0.85 * p }, resid: q, band: { ...b, opacity: 1 - p } });
      } },
  },
  {
    id: 'czytanie', title: 'Jak czytać współczynnik', controls: ['widok'],
    what: (s) => {
      const p = planeShown(fitsOf(s.d)), a = predShown(p, EX_OBJ, EX_W), b = predShown(p, EX_OBJ + 1, EX_W);
      return `Po płaszczyźnie biegną pogrubione linie wzdłuż osi obiektów, każda przy innym wyniku sprzętu. Wszystkie mają to samo nachylenie: ${f2(p.bo)} ms na 100 obiektów. Przykład: sesja z ${fmtInt(EX_OBJ * UNIT)} obiektami i wynikiem ${fmtNum(EX_W)} tys. pkt: ${f2(p.a)} ${term(p.bo, fmtNum(EX_OBJ))} ${term(p.bw, fmtNum(EX_W))} = ${f2(a)} ms. Ta sama sesja ze 100 obiektami więcej: ${f2(p.a)} ${term(p.bo, fmtNum(EX_OBJ + 1))} ${term(p.bw, fmtNum(EX_W))} = ${f2(b)} ms. Tak czytamy współczynnik [[przy ustalonych pozostałych]] (holding other variables constant): rośnie tylko liczba obiektów, a wynik sprzętu i inne kolumny modelu stoją w miejscu.`;
    },
    why: `Współczynnik odpowiada na pytanie „o ile zmienia się przewidywanie, gdy rośnie tylko ta kolumna”. Prosta z kroku ${stepNo('prosta')} odpowiadała na inne: o ile różnią się sesje, które mają 100 obiektów więcej — razem ze wszystkim, co się z tym wiąże, także z mocniejszym sprzętem.`,
    formulas: (s) => [readFormula(s)],
    apply: at(5),
  },
  {
    id: 'znak', title: 'Skąd odwrócenie znaku', controls: ['widok'],
    what: (s) => {
      const f = fitsOf(s.d), id = identityShown(f), sl = simpleShown(f).slope;
      const same = f2(id.value) === f2(sl) ? ` Dokładnie tyle dała prosta w kroku ${stepNo('prosta')}.` : ` Prosta w kroku ${stepNo('prosta')} dała ${f2(sl)}; różnica w ostatnim miejscu bierze się z zaokrągleń.`;
      return `Nachylenie prostej z kroku ${stepNo('prosta')} da się złożyć ze współczynników płaszczyzny. Potrzebna jest jeszcze jedna liczba: o ile wyższy wynik sprzętu mają przeciętnie sesje ze 100 obiektami więcej. To nachylenie prostej „wynik sprzętu od obiektów”: ${f2(id.delta)} tys. pkt. Wzór słowny: nachylenie prostej = współczynnik obiektów + współczynnik sprzętu × to nachylenie, czyli ${f2(id.bo)} ${term(id.bw, f2(id.delta))} = ${f2(id.value)}.${same}`;
    },
    why: 'Prosta miesza dwa wpływy: własny wpływ obiektów (plus) i wpływ sprzętu, który „jedzie” razem z obiektami (minus, bo mocny sprzęt skraca klatkę). Sprzęt to tu [[wspólna przyczyna]] (common cause) obiektów i czasu klatki (lekcja 11.1): zmienia jedno i drugie. Taka kolumna, pominięta w modelu, potrafi odwrócić znak — pełna nazwa i zasady w lekcji 11.5. To ten sam mechanizm co [[paradoks Simpsona]] z lekcji 1.14, tylko z kolumną liczbową zamiast grup.',
    formulas: (s) => [identityFormula(fitsOf(s.d))],
    apply: at(6),
  },
  {
    id: 'oczysc', title: 'Oczyść obie kolumny ze sprzętu',
    what: (s) => {
      const f = fitsOf(s.d), a1 = r2(f.objOnW.intercept), b1 = r2(f.objOnW.slope), a2 = r2(f.frameOnW.intercept), b2 = r2(f.frameOnW.slope);
      const po = r2(a1 + b1 * s.d.w[0]), pf = r2(a2 + b2 * s.d.w[0]), r = residShown(f), bo = r2(f.plane.bo);
      const same = f2(r.slope) === f2(bo) ? 'dokładnie współczynnik obiektów z płaszczyzny' : `współczynnik obiektów z płaszczyzny (${f2(bo)}; różnica w ostatnim miejscu to zaokrąglenia)`;
      return `Trzy proste zamiast płaszczyzny. (a) Prosta obiektów od wyniku sprzętu: obiekty = ${f2(a1)} ${term(b1, 'wynik')}. Reszta obiektów mówi, ile obiektów więcej, niż typowo przy tym sprzęcie. Sesja 1: ${f2(s.d.obj[0])} − ${f2(po)} = ${f2(s.d.obj[0] - po)} setki. (b) Prosta czasu klatki od wyniku: czas = ${f2(a2)} ${term(b2, 'wynik')}; reszta czasu mówi, o ile klatka jest dłuższa, niż typowo przy tym sprzęcie. Sesja 1: ${f2(s.d.frame[0])} − ${f2(pf)} = ${f2(s.d.frame[0] - pf)} ms. (c) Na płaskim wykresie: reszta czasu od reszty obiektów. Nachylenie tej prostej to ${f2(r.slope)} ms na 100 obiektów — ${same}.`;
    },
    why: '„Przy ustalonym sprzęcie” to nie magia: porównujemy tylko to, co zostaje po usunięciu sprzętu z obu kolumn. Płaszczyzna robi to samo jednym rachunkiem; ten algorytm pokazuje, co dokładnie liczy.',
    formulas: (s) => [residFormula(fitsOf(s.d))],
    apply: at(7),
    animate: { duration: 2.6, lead: 'Scena obraca się do przodu, a kulki przesuwają się na miejsca swoich reszt.',
      frame: (prev, next, tt, env) => {
        if (tt <= 0) return view(prev, env);
        if (tt >= 1) return view(next, env);
        const o6 = opts(prev, env, 6), f = fitsOf(next.d), c = phase(tt, 0, 0.4), m = phase(tt, 0.4, 0.85), k = phase(tt, 0.85, 1), fade = 1 - c;
        const front = { ...CAM_FLAT_P, target: [0, 0.6, 0] as [number, number, number] };
        return cloudScene(next.d, { cam: lerpCamera(o6.cam, front, c), view: o6.view, caption: CAPTION[7], depth: 1 - m, shadow: fade, zOpacity: 1 - phase(tt, 0, 0.1),
          plane: { ...o6.plane!, opacity: 0.85 * fade }, simple: { ...o6.simple!, opacity: fade },
          resChart: { m, rx: f.av.rx, ry: f.av.ry, slope: f.av.slope, line: k } });
      } },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź', controls: ['widok'],
    what: (s) => {
      const f = fitsOf(s.d), p = planeShown(f), sl = simpleShown(f).slope;
      return `Przy tym samym sprzęcie 100 obiektów więcej to średnio o ${f2(p.bo)} ms dłuższa klatka. Nachylenie prostej (${f2(sl)}) brało się stąd, że więcej obiektów mają mocniejsze maszyny. Płaszczyzna tłumaczy ${fmtPct(r2Shown(s).value)} rozrzutu czasu klatki ([[r²|R²]] ${f2(r2Shown(s).value)}), prosta — ${fmtPct(f.simple.r2)} (R² ${f2(f.simple.r2)}).`;
    },
    why: 'Zastrzeżenie: współczynnik jest „przy ustalonym sprzęcie”, a nie przy ustalonym wszystkim. Kolumn, których nie ma w modelu (np. ustawień jakości grafiki), płaszczyzna nie wyrówna — o tym pułapka 2.',
    formulas: (s) => [r2Formula(s)],
    apply: at(8),
  },
];

const setup = (env: Env): State => ({ phase: 0, d: drawMain(env) });

const lesson: Lesson<State> = {
  id: '9.4', title: 'Więcej obiektów — szybsza klatka?', part: 9, level: 'rdzeń', requires: ['9.1'], defaultSeed: DEFAULT_SEED_94,
  question: `${fmtCount(N, 'sesja', 'sesje', 'sesji')} w Arenie. Prosta czasu klatki od liczby obiektów w kadrze ma nachylenie *ujemne*: ok. ${f2(truthSimple(GEN))} ms na 100 obiektów. Ktoś wnioskuje: „dokładajmy obiekty, klatka przyspieszy”. Grafik nie wierzy: każdy obiekt to praca dla karty. W logach jest też wynik testu wydajności sprzętu z instalacji. Jak policzyć wpływ obiektów **przy tym samym sprzęcie** — i dlaczego znak się odwraca?`,
  params: [{ id: 'widok', label: 'widok', kind: 'choice', default: 'ukos', options: VIEWS.map((v) => ({ value: v.value, label: v.label })) }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
