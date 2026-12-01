/**
 * Lekcja 9.1 — Regresja liniowa: „Ile milisekund kosztuje sto obiektów w kadrze?”.
 * Kroki 1–7 na pięciu sesjach z 1.10 (stałe), krok 5 dokłada miskę błędu [3D], kroki 8–9 na 200 sesjach
 * z `generateRelatedPair(DEFAULT_PAIR)` (strumień STREAM_BIG). Suwaki prostej działają w krokach 4–5.
 */
import { lerp, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mean, pearson, sd } from '../../stats/describe';
import { DEFAULT_PAIR } from '../../world';
import {
  DEFAULT_SEED_91, ICPT, N_BIG, PRED_AT, SLOPE, UNIT, X5, Y5, bowl, drawBig, fit, predictVerdict, r2, residuals, shownFit, shownPredict, sse, stepNo, trueSlope,
  type Pair,
} from './model';
import { CAM_3D, CAM_FRONT, bigScene, fiveScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; big: Pair | null }

const MX = mean(X5), MY = mean(Y5), R5 = pearson(X5, Y5), FIT5 = fit(X5, Y5);
const DX = X5.map((v) => v - MX), DY = Y5.map((v) => v - MY), PROD = DX.map((v, i) => v * DY[i]);
const SX = sd(X5, 0), SY = sd(Y5, 0);
const SLOPE5 = r2(FIT5.slope), ICPT5 = r2(FIT5.intercept);
export const GRID5 = bowl(X5, Y5, [ICPT.min, ICPT.max], [SLOPE.min, SLOPE.max]);
export const CAP5 = 60;
const SSE0 = sse(X5, Y5, MY, 0);
const signed = (xs: readonly number[]): string => fmtList(xs.map((v) => fmtNum(v)));

export const paramsLine = (env: Env): { a: number; b: number } => ({ a: r2(Number(env.params.przesuniecie ?? MY)), b: r2(Number(env.params.nachylenie ?? 0)) });

const TOP: Record<number, string> = {
  1: `korelacja ${fmtNum(R5, 2)} (lekcja 1.10) — ile ms na 100 obiektów?`,
  2: `prosta bez x: przewidywanie zawsze ${fmtNum(MY)} ms`,
  3: 'każdy odstęp zamieniamy na kwadrat',
  4: 'kręć suwakami: nachylenie i przesunięcie',
};

const CAPTION: Record<number, string> = {
  0: 'Wykres czeka na sesje: w prawo obiekty w kadrze, w górę czas klatki.',
  1: 'Każda kulka to jedna sesja.',
  2: 'Pozioma prosta ignoruje obiekty; pionowe odcinki to odstępy.',
  3: 'Pole każdego kwadratu to odstęp do kwadratu; liczba w rogu to suma pól.',
  4: 'Prosta słucha suwaków; kwadraty rosną i maleją.',
  5: 'Z przodu prosta, z tyłu miska: kulka pokazuje, gdzie ta prosta leży na misce.',
  6: `Kulka na dnie miski; prosta regresji ${fmtFixed(ICPT5, 2)} + ${fmtFixed(SLOPE5, 2)} × obiekty (setki) przechodzi przez krzyżyk środka chmury.`,
  7: 'Ta sama prosta; korelacja i nachylenie to dwie różne liczby, tu przypadkiem równe.',
};

function fiveView(s: State, env: Env, line?: { a: number; b: number }): SceneSpec {
  const p = s.phase;
  const ln = line ?? (p >= 6 ? { a: FIT5.intercept, b: FIT5.slope } : p >= 4 ? paramsLine(env) : { a: MY, b: 0 });
  const v = sse(X5, Y5, ln.a, ln.b);
  return fiveScene({
    drop: p >= 1 ? 1 : 0,
    line: p >= 2 ? ln : null,
    seg: p >= 2 ? 1 : undefined,
    sq: p >= 3 ? 1 : undefined,
    sse: p >= 3 ? v : null,
    bowl: p >= 5 ? { grid: GRID5, cap: CAP5, ball: { ...ln, v } } : null,
    cross: p >= 6 ? 1 : undefined,
    top: p >= 5 ? null : (TOP[p] ?? null),
    cam: p >= 5 ? CAM_3D : CAM_FRONT,
    caption: CAPTION[p],
  });
}

function view(s: State, env: Env): SceneSpec {
  if (s.phase < 8 || !s.big) return fiveView(s, env);
  const f = shownFit(s.big);
  return bigScene(s.big, f, {
    at: PRED_AT, range: s.phase >= 9,
    top: `prosta: ${fmtFixed(f.intercept, 2)} + ${fmtFixed(f.slope, 2)} × obiekty (setki)`,
    caption: s.phase >= 9 ? 'Pasek u dołu: zakres obiektów, w którym były dane. Tylko tam prosta coś mówi.' : `${fmtInt(N_BIG)} sesji z generatora (w tym losowaniu), prosta policzona tym samym przepisem.`,
  });
}

// ───────────── wzory ─────────────

const t = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, tag });

export function sseFormula(a: number, b: number, label = 'suma kwadratów odstępów'): LiveFormula {
  const e = residuals(X5, Y5, a, b).map(r2);
  const expr: Array<string | FormulaTerm> = [];
  e.forEach((v, i) => { if (i > 0) expr.push('+'); expr.push('(', t(`odstęp sesji ${i + 1}`, v, fmtFixed(v, 2), 'odstep'), ')²'); });
  const total = sse(X5, Y5, a, b);
  return { result: t(label, total, fmtFixed(total, 2), 'kwadrat'), expr };
}

function predFormula(a: number, b: number): LiveFormula {
  const p = a + b * X5[0];
  return {
    result: t('przewidywanie dla sesji 1', p, fmtFixed(p, 2), 'prosta'),
    expr: [t('przesunięcie', a, fmtFixed(a, 2)), '+', t('nachylenie', b, fmtFixed(b, 2)), '×', t('obiekty sesji 1 (setki)', X5[0], fmtNum(X5[0]), 'sesja')],
    note: 'Odstęp sesji 1 = jej czas klatki − to przewidywanie.',
  };
}

export const slopeFormula5 = (): LiveFormula => ({
  result: t('nachylenie', FIT5.slope, fmtFixed(FIT5.slope, 2), 'prosta'),
  expr: [t('suma iloczynów odchyleń x i y', FIT5.sxy, fmtNum(FIT5.sxy)), '/', t('suma kwadratów odchyleń x', FIT5.sxx, fmtNum(FIT5.sxx))],
});
export const icptFormula5 = (): LiveFormula => ({
  result: t('przesunięcie', FIT5.intercept, fmtFixed(FIT5.intercept, 2), 'prosta'),
  expr: [t('średnia y', MY, fmtNum(MY), 'srodek'), '−', t('nachylenie', FIT5.slope, fmtFixed(FIT5.slope, 2)), '×', t('średnia x', MX, fmtNum(MX), 'srodek')],
  note: 'Dla średniego x prosta przewiduje średnie y: przechodzi przez środek chmury.',
});

function bigFormulas(p: Pair): LiveFormula[] {
  const f = shownFit(p), exact = fit(p.x, p.y).intercept;
  const note = fmtFixed(exact, 2) !== fmtFixed(f.intercept, 2)
    ? `Liczone z zaokrąglonych liczb; bez zaokrągleń ${fmtFixed(exact, 2)} ms (tyle pokaże piaskownica).` : undefined;
  return [
    { result: t('nachylenie', f.slope, fmtFixed(f.slope, 2), 'prosta'),
      expr: [t('suma iloczynów odchyleń x i y', f.sxy, fmtFixed(f.sxy, 2)), '/', t('suma kwadratów odchyleń x', f.sxx, fmtFixed(f.sxx, 2))] },
    { result: t('przesunięcie', f.intercept, fmtFixed(f.intercept, 2), 'prosta'),
      expr: [t('średnia y', f.meanY, fmtFixed(f.meanY, 2), 'srodek'), '−', t('nachylenie', f.slope, fmtFixed(f.slope, 2)), '×', t('średnia x', f.meanX, fmtFixed(f.meanX, 2), 'srodek')], ...(note ? { note } : {}) },
  ];
}
function bigPredFormula(p: Pair): LiveFormula {
  const f = shownFit(p), y = shownPredict(f, PRED_AT);
  return { result: t(`przewidywanie dla ${fmtInt(PRED_AT * UNIT)} obiektów`, y, fmtFixed(y, 2), 'przewidywanie'),
    expr: [t('przesunięcie', f.intercept, fmtFixed(f.intercept, 2)), '+', t('nachylenie', f.slope, fmtFixed(f.slope, 2)), '×', t('obiekty (setki)', PRED_AT, fmtNum(PRED_AT))] };
}

// ───────────── predykcje ─────────────

export const PREDICT_POINT = '9.1-p-punkt';
const predictPoint: PredictTask = {
  kind: 'predykcja', id: PREDICT_POINT, title: 'przez który punkt przejdzie najlepsza prosta', revealAt: 'dno',
  prompt: 'Kręcisz dwoma suwakami i szukasz prostej o najmniejszej sumie kwadratów. **Przez który punkt najlepsza prosta przechodzi na pewno?**',
  input: { type: 'choice', options: [
    { id: 'srodek', text: `przez środek chmury (${fmtNum(MX)}; ${fmtNum(MY)})` },
    { id: 'pierwsza', text: `przez pierwszą sesję (${fmtNum(X5[0])}; ${fmtNum(Y5[0])})` },
    { id: 'zero', text: 'przez początek osi (0; 0)' },
    { id: 'najwyzszy', text: 'przez najwyższy punkt' },
  ] },
  hints: [
    'Pomyśl o prostej, która przewiduje „przeciętnie dobrze”: ani nad wszystkimi punktami, ani pod nimi.',
    'Jeśli przesuniesz prostą w górę, wszystkie odstępy zmaleją o tyle samo. Najlepsza prosta ma odstępy, które w sumie dają zero.',
    'Odstępy sumują się do zera, gdy dla średniego x prosta przewiduje średnie y — czyli przechodzi przez środek chmury.',
  ],
  explanation: `Najlepsza prosta dla średniej liczby obiektów przewiduje dokładnie średni czas klatki — wynika to z drugiego wzoru z kroku ${stepNo('dno')}.`,
  reveal: (answer) => {
    const ok = answer === 'srodek';
    const why: Record<string, string> = {
      srodek: 'Tak: drugi wzór z rachunku dna wymusza, żeby dla średniej liczby obiektów prosta przewidywała średni czas klatki, czyli przechodziła przez środek chmury.',
      pierwsza: 'Kusi, bo od pierwszej sesji zaczyna się chmura. Ale prosta nie musi trafić w żaden punkt — liczy się suma kwadratów wszystkich odstępów.',
      zero: 'Kusi, bo „prosta zaczyna się w zerze”. Ale przy zerze obiektów nie było żadnych danych, a najlepsza prosta przecina oś pionową wysoko nad zerem.',
      najwyzszy: 'Kusi, bo skrajny punkt rzuca się w oczy. Ale prosta „słucha” wszystkich punktów naraz, nie jednego.',
    };
    return {
      truthText: `przez środek chmury (${fmtNum(MX)}; ${fmtNum(MY)}): ${fmtFixed(ICPT5, 2)} + ${fmtFixed(SLOPE5, 2)} × ${fmtNum(MX)} = ${fmtNum(ICPT5 + SLOPE5 * MX, 2)}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: why[String(answer)] ?? why.zero,
    };
  },
  samples: { correct: 'srodek', wrong: 'zero' },
};

export const PREDICT_600 = '9.1-p-600';
const RULE_600 = DEFAULT_PAIR.yMean + trueSlope(DEFAULT_PAIR.strength) * (PRED_AT - DEFAULT_PAIR.xMean / UNIT);
const SAMPLE_600 = Math.round(shownPredict(shownFit(drawBig(makeEnv(DEFAULT_SEED_91, {}))), PRED_AT) * 10) / 10;
const predict600: PredictTask = {
  kind: 'predykcja', id: PREDICT_600, title: `ile ms dla ${fmtInt(PRED_AT * UNIT)} obiektów`,
  prompt: `Za chwilę ${fmtInt(N_BIG)} sesji z generatora. Środek chmury leży w okolicy ${fmtInt(DEFAULT_PAIR.xMean)} obiektów i ${fmtNum(DEFAULT_PAIR.yMean)} ms, a nachylenie wyjdzie blisko ${fmtNum(trueSlope(DEFAULT_PAIR.strength))} ms na 100 obiektów. **Ile ms przewidzi prosta dla sceny z ${fmtInt(PRED_AT * UNIT)} obiektami?**`,
  input: { type: 'number', min: 0, max: 60, step: 0.1, unit: 'ms', format: (v) => `${fmtNum(v, 1)} ms` },
  hints: [
    `Prosta przechodzi przez środek chmury (krok ${stepNo('dno')}).`,
    `${fmtInt(PRED_AT * UNIT)} obiektów to o 100 więcej niż środek chmury, czyli jedno nachylenie wyżej.`,
    `przewidywanie = ${fmtNum(DEFAULT_PAIR.yMean)} + ${fmtNum(trueSlope(DEFAULT_PAIR.strength))} × 1 = ${fmtNum(RULE_600)} ms (z danych wyjdzie blisko tego)`,
  ],
  explanation: 'Przewidywanie = środek chmury w pionie + nachylenie × (o ile setek x leży od środka).',
  reveal: (answer, state) => {
    const s = state as State, f = shownFit(s.big!), truth = shownPredict(f, PRED_AT), g = Number(answer);
    const verdict = predictVerdict(g, truth, RULE_600, [f.meanY, DEFAULT_PAIR.yMean, f.slope * PRED_AT, trueSlope(DEFAULT_PAIR.strength) * PRED_AT]);
    const near = (m: number): boolean => Math.abs(g - m) < Math.abs(g - truth);
    const comment = verdict === 'trafione'
      ? `Dobrze: środek chmury plus jedno nachylenie. W tym losowaniu prosta daje ${fmtFixed(truth, 2)} ms${Math.abs(g - RULE_600) < 0.05 && Math.abs(truth - RULE_600) > 0.05 ? ' — Twój rachunek jest zgodny z przepisem, różnicę robi los' : ''}.`
      : near(f.meanY) || near(DEFAULT_PAIR.yMean)
        ? `To średni czas klatki — przewidywanie modelu, który ignoruje obiekty. Prosta dla ${fmtInt(PRED_AT * UNIT)} obiektów leży wyżej.`
        : near(f.slope * PRED_AT) || near(trueSlope(DEFAULT_PAIR.strength) * PRED_AT)
          ? `To samo nachylenie × ${fmtNum(PRED_AT)}, bez przesunięcia. Przewidywanie = przesunięcie + nachylenie × x.`
          : 'Zacznij od środka chmury i dodaj nachylenie razy odległość od środka w setkach obiektów.';
    return { truthText: `${fmtFixed(truth, 2)} ms`, verdict, comment };
  },
  samples: { correct: SAMPLE_600, wrong: DEFAULT_PAIR.yMean },
};

// ───────────── kroki ─────────────

const setup = (_env: Env): State => ({ phase: 0, big: null });
const at = (p: number) => (s: State): State => ({ ...s, phase: p });

const steps: Array<Step<State>> = [
  {
    id: 'dane', title: 'Pięć sesji i pytanie',
    what: `${fmtCount(X5.length, 'sesja', 'sesje', 'sesji')} z lekcji 1.10 opada na wykres: w prawo liczba obiektów w kadrze (w setkach), w górę czas klatki. [[korelacja|Korelacja]] tych sesji wynosi ${fmtNum(R5, 2)} — punkty leżą blisko pochyłej prostej.`,
    why: 'Korelacja mówi, jak ciasno punkty trzymają się prostej, ale nie ma jednostki. Grafik pyta o milisekundy na 100 obiektów — taką liczbę da dopiero konkretna prosta.',
    formulas: () => [{ result: t('korelacja', R5, fmtNum(R5, 2)), expr: [t('kowariancja', FIT5.sxy / X5.length, fmtNum(FIT5.sxy / X5.length)), '/', '(', t('odchylenie standardowe x', SX, fmtNum(SX)), '×', t('odchylenie standardowe y', SY, fmtNum(SY)), ')'], note: 'Jak w lekcji 1.10: odchylenia liczone przez liczbę sesji.' }],
    apply: at(1),
    animate: { duration: 1.6, lead: 'Sesje opadają na wykres.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env) : fiveScene({ drop: tt, top: TOP[1], cam: CAM_FRONT, caption: CAPTION[1] })) },
  },
  {
    id: 'pozioma', title: 'Prosta bez x',
    what: `Rysujemy poziomą prostą na wysokości średniego czasu klatki: ${fmtNum(MY)} ms. Wartość odczytana z prostej dla danego x to [[przewidywanie]] (prediction); tu zawsze ${fmtNum(MY)} ms, bez względu na liczbę obiektów. Pionowy odcinek od kulki do prostej to *odstęp*: odstęp = czas klatki − przewidywanie, np. dla sesji 1: ${fmtNum(Y5[0])} − ${fmtFixed(MY, 2)} = ${fmtFixed(Y5[0] - MY, 2)} ms.`,
    why: 'To punkt startowy: model, który ignoruje obiekty. Każdą lepszą prostą porównamy z nim.',
    formulas: () => [{ result: t('odstęp sesji 1', Y5[0] - MY, fmtFixed(Y5[0] - MY, 2), 'odstep'), expr: [t('czas klatki sesji 1', Y5[0], fmtNum(Y5[0]), 'sesja'), '−', t('przewidywanie', MY, fmtFixed(MY, 2), 'prosta')] }],
    apply: at(2),
    animate: { duration: 1.4, lead: 'Rysujemy poziomą prostą i odcinki od kulek do niej.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env)
        : fiveScene({ line: { a: MY, b: 0, opacity: phase(tt, 0, 0.4) }, seg: phase(tt, 0.35, 1), top: TOP[2], cam: CAM_FRONT, caption: CAPTION[2] })) },
  },
  {
    id: 'kwadraty', title: 'Kwadraty odstępów',
    what: `Na każdym odstępie budujemy kwadrat; jego pole to odstęp do kwadratu (w ms²). Pola dodajemy: ${residuals(X5, Y5, MY, 0).map((e) => fmtFixed(e * e, 2)).join(' + ')} = ${fmtFixed(SSE0, 2)}. To [[suma kwadratów odstępów]] (sum of squared errors).`,
    why: `Jedna liczba ocenia całą prostą: im mniejsza, tym lepiej prosta pasuje. Kwadrat usuwa znak, więc odstępy nad prostą i pod nią się nie znoszą. Do tego duży odstęp waży dużo więcej niż mały: odstęp ${fmtNum(3)} ms daje ${fmtNum(9)} ms², a odstęp ${fmtNum(1)} ms tylko ${fmtNum(1)} ms².`,
    formulas: () => [sseFormula(MY, 0)],
    apply: at(3),
    animate: { duration: 1.2, lead: 'Na odcinkach rosną kwadraty.',
      frame: (prev, next, tt, env) => (tt <= 0 ? view(prev, env) : tt >= 1 ? view(next, env)
        : fiveScene({ line: { a: MY, b: 0 }, seg: 1, sq: phase(tt, 0, 1), sse: SSE0, top: TOP[3], cam: CAM_FRONT, caption: CAPTION[3] })) },
  },
  {
    id: 'suwaki', title: 'Dwa suwaki', predict: predictPoint, controls: ['nachylenie', 'przesuniecie'],
    what: 'Teraz prostą ustawiasz sam. [[nachylenie|Nachylenie]] (slope) mówi, o ile ms zmienia się przewidywanie, gdy x rośnie o 1, czyli o 100 obiektów. [[przesunięcie|Przesunięcie]] (intercept) to przewidywanie przy x = 0: wysokość, na której prosta przecina oś pionową. Razem: przewidywanie = przesunięcie + nachylenie × x. Kwadraty i ich suma zmieniają się na żywo.',
    why: 'Spróbuj zejść z sumą jak najniżej. Szybko poczujesz, że suwaki trzeba kręcić razem: po zmianie nachylenia prosta ucieka od chmury, dopóki nie poprawisz przesunięcia.',
    formulas: (_s, env) => { const { a, b } = paramsLine(env); return [predFormula(a, b), sseFormula(a, b)]; },
    apply: at(4),
  },
  {
    id: 'miska', title: 'Miska błędu', controls: ['nachylenie', 'przesuniecie'],
    what: `Kamera odjeżdża. Za wykresem, na podłodze, leżą wszystkie ustawienia prostej: w prawo przesunięcie, w głąb nachylenie. Nad każdym ustawieniem stoi jego suma kwadratów; razem tworzą [[miska błędu|miskę błędu]] (error surface). Kulka to ustawienie z suwaków — suwaki dalej działają. Sumy powyżej ${fmtInt(CAP5)} ucinamy płaskim sufitem.`,
    why: 'Szukanie najlepszej prostej to schodzenie na dno miski. Obróć scenę i spójrz z boku: dno leży w długiej, pochyłej dolinie. Większe nachylenie wymaga mniejszego przesunięcia, bo dane nie zaczynają się przy zerze obiektów.',
    formulas: (_s, env) => { const { a, b } = paramsLine(env); return [sseFormula(a, b, 'wysokość kulki: suma kwadratów odstępów')]; },
    apply: at(5),
  },
  {
    id: 'dno', title: 'Dno policzone',
    what: `Dno da się policzyć bez szukania. Od każdej wartości odejmujemy średnią: odchylenia x to ${signed(DX)}, odchylenia y to ${signed(DY)}. Mnożymy je parami (iloczyny ${signed(PROD)}, suma ${fmtNum(FIT5.sxy)}) i podnosimy odchylenia x do kwadratu (suma ${fmtNum(FIT5.sxx)}). Wybór prostej o najmniejszej sumie kwadratów to [[metoda najmniejszych kwadratów]] (least squares), a jej wynik to [[prosta regresji]] (regression line). Całą procedurę nazywamy [[regresja liniowa|regresją liniową]] (linear regression). Suma kwadratów spada z ${fmtFixed(SSE0, 2)} do ${fmtFixed(FIT5.sse, 2)}.`,
    why: `Drugi wzór mówi wprost: dla średniego x prosta przewiduje średnie y. Prosta regresji zawsze przechodzi więc przez środek chmury (${fmtNum(MX)}; ${fmtNum(MY)}) — to odpowiedź na predykcję z kroku ${stepNo('suwaki')}.`,
    formulas: () => [slopeFormula5(), icptFormula5(), sseFormula(FIT5.intercept, FIT5.slope, 'suma kwadratów na dnie')],
    apply: at(6),
    animate: { duration: 2, lead: 'Kulka zjeżdża na dno miski, a prosta ustawia się w najlepszym położeniu.',
      frame: (prev, next, tt, env) => {
        if (tt <= 0) return view(prev, env);
        if (tt >= 1) return view(next, env);
        const from = paramsLine(env), p = phase(tt, 0, 0.8);
        const ln = { a: lerp(from.a, FIT5.intercept, p), b: lerp(from.b, FIT5.slope, p) }, v = sse(X5, Y5, ln.a, ln.b);
        return fiveScene({ line: ln, seg: 1, sq: 1, sse: v, bowl: { grid: GRID5, cap: CAP5, ball: { ...ln, v } }, cross: phase(tt, 0.6, 1), top: null, cam: CAM_3D, caption: CAPTION[6] });
      } },
  },
  {
    id: 'korelacja', title: 'Nachylenie a korelacja',
    what: `To samo nachylenie wychodzi z korelacji: nachylenie = korelacja × odchylenie y / odchylenie x = ${fmtNum(R5, 2)} × ${fmtNum(SY)} / ${fmtNum(SX)} = ${fmtFixed(R5 * SY / SX, 2)}. Tu nachylenie i korelacja są równe tylko dlatego, że oba [[odchylenie standardowe|odchylenia standardowe]] (liczone przez liczbę sesji) wynoszą ${fmtNum(SX)}. Kolumna, z której przewidujemy (x, obiekty), to [[zmienna objaśniająca]] (predictor); kolumna, którą przewidujemy (y, czas klatki), to [[zmienna objaśniana]] (outcome).`,
    why: `Korelacja mówi, jak ciasno punkty leżą przy prostej, a nachylenie — o ile milisekund rośnie czas na 100 obiektów. Nachylenie zależy też od tego, którą kolumnę objaśniamy: po zamianie ról wzór dzieli przez inne odchylenie (pułapka 1).`,
    formulas: () => [{ result: t('nachylenie', R5 * SY / SX, fmtFixed(R5 * SY / SX, 2), 'prosta'),
      expr: [t('korelacja', R5, fmtNum(R5, 2)), '×', t('odchylenie standardowe y', SY, fmtNum(SY)), '/', t('odchylenie standardowe x', SX, fmtNum(SX))] }],
    apply: at(7),
  },
  {
    id: 'duze', title: `${fmtInt(N_BIG)} sesji`, predict: predict600,
    what: (s) => {
      const f = shownFit(s.big!), y = shownPredict(f, PRED_AT);
      return `Losujemy ${fmtCount(N_BIG, 'sesję', 'sesje', 'sesji')} z generatora i liczymy prostą tym samym przepisem. W tym losowaniu nachylenie wynosi ${fmtFixed(f.slope, 2)} ms na 100 obiektów, a przesunięcie ${fmtFixed(f.intercept, 2)} ms. Przewidywanie dla ${fmtInt(PRED_AT * UNIT)} obiektów: ${fmtFixed(f.intercept, 2)} + ${fmtFixed(f.slope, 2)} × ${fmtNum(PRED_AT)} = ${fmtFixed(y, 2)} ms.`;
    },
    why: (s) => {
      const f = shownFit(s.big!), tr = trueSlope(DEFAULT_PAIR.strength);
      const cmp = Math.abs(f.slope - tr) < 0.005 ? 'tyle samo' : `${fmtFixed(f.slope, 2)}, bo ${fmtInt(N_BIG)} sesji to tylko próba`;
      return `Prosta zamienia pytanie grafika na rachunek: wstawiamy liczbę obiektów, dostajemy czas klatki. Generator ma prawdziwe nachylenie ${fmtFixed(tr, 2)} (tylko w symulacji); z danych wychodzi ${cmp}.`;
    },
    formulas: (s) => [...bigFormulas(s.big!), bigPredFormula(s.big!)],
    apply: (s, env) => ({ ...s, phase: 8, big: drawBig(env) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const f = shownFit(s.big!), ten = (v: number): string => fmtInt(Math.round((v * UNIT) / 10) * 10);
      return `W tych danych 100 obiektów więcej idzie w parze z klatką dłuższą średnio o ${fmtFixed(f.slope, 2)} ms. To opis przeciętnego związku w zakresie danych: od ok. ${ten(Math.min(...s.big!.x))} do ok. ${ten(Math.max(...s.big!.x))} obiektów.`;
    },
    why: 'To nie obietnica dla pojedynczej sesji (punkty leżą wokół prostej, nie na niej), nie dowód przyczyny (lekcje 9.4 i 11.1) i nie liczba pewna: inne losowanie dałoby trochę inne nachylenie (lekcja 9.3). Poza zakresem danych prosta niczego nie gwarantuje (pułapka 2).',
    formulas: (s) => [bigPredFormula(s.big!)],
    apply: at(9),
  },
];

const lesson: Lesson<State> = {
  id: '9.1', title: 'Ile milisekund kosztuje sto obiektów w kadrze?', part: 9, level: 'rdzeń', requires: ['1.10'], defaultSeed: DEFAULT_SEED_91,
  question: `W lekcji 1.10 w ${fmtInt(N_BIG)} sesjach w Arenie liczba obiektów w kadrze i czas klatki miały korelację ok. ${fmtNum(DEFAULT_PAIR.strength)}. Grafik pyta o coś innego: „jeśli scena urośnie o 100 obiektów, o ile wydłuży się klatka?”. Korelacja tego nie mówi, bo nie ma jednostki. Jak poprowadzić przez chmurę jedną prostą, która odpowie liczbą w ms na 100 obiektów — i dlaczego akurat tę?`,
  params: [
    { id: 'nachylenie', label: 'nachylenie (ms na 100 obiektów)', kind: 'slider', default: 0, min: SLOPE.min, max: SLOPE.max, step: SLOPE.step, format: (v) => fmtFixed(v, 2) },
    { id: 'przesuniecie', label: 'przesunięcie (ms)', kind: 'slider', default: MY, min: ICPT.min, max: ICPT.max, step: ICPT.step, format: (v) => `${fmtFixed(v, 2)} ms` },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
