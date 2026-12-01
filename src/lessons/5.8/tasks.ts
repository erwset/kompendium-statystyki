/**
 * Lekcja 5.8 — zadania. Klucze liczone funkcjami modelu (sprawdzone w Pythonie, patrz test lekcji).
 */
import { fmtFixed, fmtInt, fmtNum, krotnie, plural } from '../../engine/format';
import type { ChoiceTask, Demo, Env, FindErrorTask, ManipulationTask, NumericTask, PredictTask, SceneSpec, Task } from '../../engine/types';
import {
  BUDGET, ICC, MANIP_MIN_SESSIONS, MANIP_PER, MANIP_SESSIONS, PER_SESSION, P_ARENA, SESSIONS, TARGET_EFF, TOTAL,
  deffOf, drawStudy, effOf, manipOk, naiveSePts, round, trueSePts, type Study,
} from './model';
import { barsScene, fmtPts, stationScene } from './scene';
import type { CameraSpec } from '../../engine/types';

// ── 1. ile to naprawdę obserwacji ──
const Z1_EFF = effOf(TOTAL, PER_SESSION);
const z1: NumericTask = {
  kind: 'liczbowe', id: '5.8-z1', title: 'Ile to naprawdę obserwacji',
  prompt: `${fmtInt(TOTAL)} próbek pozycji z ${fmtInt(SESSIONS)} sesji (po ${fmtInt(PER_SESSION)} z każdej), korelacja wewnątrzgrupowa ${fmtNum(ICC, 1)}. Ile to „naprawdę” niezależnych obserwacji? Podaj efektywną liczebność z jednym miejscem po przecinku.`,
  answer: Z1_EFF, tolerance: 0.5, answerText: fmtFixed(Z1_EFF, 1),
  mistakes: [
    { value: TOTAL / (PER_SESSION * ICC), tolerance: 0.25, message: 'Efekt schematu policzony bez „1 +” i bez odjęcia jedynki od liczby próbek w sesji. Wynik wygląda podobnie, ale rachunek jest inny — sprawdź wzór.' },
    { value: SESSIONS, tolerance: 0.5, message: 'To liczba sesji — jakby liczyły się tylko sesje. Próbki w środku sesji też coś wnoszą, więc prawda leży między liczbą sesji a liczbą próbek.' },
    { value: TOTAL, tolerance: 1, message: 'To liczba wszystkich próbek — jakby były niezależne. Próbki jednej sesji są do siebie podobne.' },
  ],
  hints: [
    'Najpierw policz efekt schematu.',
    `efekt schematu = 1 + (${fmtInt(PER_SESSION)} − 1) × ${fmtNum(ICC, 1)}. Potem podziel liczbę próbek przez ten efekt.`,
    `efekt schematu = 1 + ${fmtInt(PER_SESSION - 1)} × ${fmtNum(ICC, 1)} = ${fmtFixed(deffOf(PER_SESSION), 1)}; efektywna liczebność = ${fmtInt(TOTAL)} / ${fmtFixed(deffOf(PER_SESSION), 1)} = ${fmtFixed(Z1_EFF, 1)}`,
  ],
  solution: [
    `efekt schematu = 1 + (próbek w sesji − 1) × korelacja = 1 + ${fmtInt(PER_SESSION - 1)} × ${fmtNum(ICC, 1)} = ${fmtFixed(deffOf(PER_SESSION), 1)}`,
    `efektywna liczebność = liczba próbek / efekt schematu = ${fmtInt(TOTAL)} / ${fmtFixed(deffOf(PER_SESSION), 1)} = ${fmtFixed(Z1_EFF, 1)}`,
  ],
  explanation: `${fmtInt(TOTAL)} wierszy z ${fmtInt(SESSIONS)} sesji niesie tyle informacji, co ok. ${fmtInt(Math.round(Z1_EFF))} niezależnych próbek — więcej niż liczba sesji, ale ${krotnie(TOTAL / Z1_EFF, 0)} mniej niż liczba wierszy.`,
  samples: { correct: fmtFixed(Z1_EFF, 1), wrong: fmtInt(SESSIONS) },
};

// ── 2. najlepszy podział budżetu ──
const Z2_BUDGET = 12000;
const PLANS = [
  { id: 'a', S: 12 }, { id: 'b', S: 120 }, { id: 'c', S: 1200 }, { id: 'd', S: 40 },
].map((p) => ({ ...p, m: Z2_BUDGET / p.S, deff: deffOf(Z2_BUDGET / p.S), eff: effOf(Z2_BUDGET, Z2_BUDGET / p.S) }));
const BEST = PLANS.reduce((b, p) => (p.eff > b.eff ? p : b));
const planText = (p: (typeof PLANS)[number]): string => `${fmtInt(p.S)} sesji × ${fmtInt(p.m)} próbek`;
const z2: ChoiceTask = {
  kind: 'wybor', id: '5.8-z2', title: 'Który podział budżetu',
  prompt: `Budżet: ${fmtInt(Z2_BUDGET)} wierszy próbek. Który plan da najmniejszy błąd udziału w Arenie przy korelacji wewnątrzgrupowej ${fmtNum(ICC, 1)}?`,
  options: PLANS.map((p) => ({
    id: p.id, text: planText(p), correct: p === BEST,
    why: p === BEST
      ? `Efekt schematu 1 + ${fmtInt(p.m - 1)} × ${fmtNum(ICC, 1)} = ${fmtFixed(p.deff, 1)}, efektywnie ${fmtInt(Z2_BUDGET)} / ${fmtFixed(p.deff, 1)} = ${fmtFixed(p.eff, 1)} — najwięcej ze wszystkich planów.`
      : `Kusi, bo ${p.S < 100 ? 'mniej sesji to mniej zachodu, a wierszy jest tyle samo' : 'to rozsądny środek'}. Ale efekt schematu 1 + ${fmtInt(p.m - 1)} × ${fmtNum(ICC, 1)} = ${fmtFixed(p.deff, 1)}, więc efektywnie zostaje tylko ${fmtFixed(p.eff, 1)}.`,
  })),
  hints: [
    'Porównaj efektywne liczebności, nie liczby wierszy — wierszy wszędzie jest tyle samo.',
    'Efekt schematu rośnie z liczbą próbek w sesji: im mniej próbek w sesji, tym mniejszy.',
    PLANS.map((p) => `${planText(p)}: efekt ${fmtFixed(p.deff, 1)}, efektywnie ${fmtFixed(p.eff, 1)}`).join('; '),
  ],
  explanation: `Najwięcej informacji daje ${planText(BEST)}: efekt schematu ${fmtFixed(BEST.deff, 1)}, efektywna liczebność ${fmtFixed(BEST.eff, 1)}. Przy tej samej liczbie wierszy wygrywa plan z największą liczbą sesji.`,
  samples: { correct: [BEST.id], wrong: [PLANS[0].id] },
};

// ── 3. najmniej sesji przy budżecie ──
interface ManipState { k: number; m: number }
const manipDemo: Demo<ManipState> = {
  params: [
    { id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: 100, min: MANIP_SESSIONS.min, max: MANIP_SESSIONS.max, step: 1, format: (v) => fmtInt(v) },
    { id: 'probki', label: 'Próbek w sesji', kind: 'slider', default: 100, min: MANIP_PER.min, max: MANIP_PER.max, step: 1, format: (v) => fmtInt(v) },
  ],
  init: (env) => ({ k: Number(env.params.sesje), m: Number(env.params.probki) }),
  view: (d) => barsScene({ rows: d.k * d.m, budget: BUDGET, eff: effOf(d.k * d.m, d.m), target: TARGET_EFF, caption: 'Niebieski pasek: wiersze wobec budżetu. Pomarańczowy: efektywna liczebność wobec celu.' }),
  readouts: (d) => [
    { label: 'wiersze (sesje × próbki)', text: fmtInt(d.k * d.m), value: d.k * d.m },
    { label: 'efekt schematu', text: fmtFixed(deffOf(d.m), 1), value: deffOf(d.m) },
    { label: 'efektywna liczebność', text: fmtFixed(effOf(d.k * d.m, d.m), 1), value: effOf(d.k * d.m, d.m), strong: true },
  ],
};
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '5.8-z3', title: 'Najmniej sesji przy budżecie',
  prompt: `Korelacja wewnątrzgrupowa ${fmtNum(ICC, 1)}, budżet najwyżej ${fmtInt(BUDGET)} wierszy. Ustaw najmniejszą liczbę sesji (i liczbę próbek w sesji), przy której efektywna liczebność wynosi co najmniej ${fmtInt(TARGET_EFF)}.`,
  demo: manipDemo,
  check: (state) => {
    const { k, m } = state as ManipState;
    const rows = k * m;
    const eff = effOf(rows, m);
    if (rows > BUDGET) return { ok: false, status: `Za dużo wierszy: ${fmtInt(rows)} (budżet ${fmtInt(BUDGET)}).` };
    if (!manipOk(k, m)) return { ok: false, status: `Efektywnie: ${fmtFixed(eff, 1)} (potrzeba ${fmtInt(TARGET_EFF)}).` };
    if (k > MANIP_MIN_SESSIONS) return { ok: false, status: `Warunek spełniony (efektywnie ${fmtFixed(eff, 1)}), ale wystarczy mniej sesji.` };
    return { ok: true, status: `Tak: ${fmtInt(k)} sesji to najmniej. Efektywnie ${fmtFixed(eff, 1)} przy ${fmtInt(rows)} wierszach.` };
  },
  hints: [
    'Przy ustalonej liczbie sesji dołożenie próbek jeszcze trochę pomaga — wykorzystaj cały budżet.',
    `Przy k sesjach bierz próbek w sesji = ${fmtInt(BUDGET)} / k. Warunek: ${fmtInt(BUDGET)} / (1 + (próbek w sesji − 1) × ${fmtNum(ICC, 1)}) ≥ ${fmtInt(TARGET_EFF)}, czyli efekt schematu ≤ ${fmtInt(BUDGET / TARGET_EFF)}.`,
    `1 + (próbek − 1) × ${fmtNum(ICC, 1)} ≤ ${fmtInt(BUDGET / TARGET_EFF)} daje próbek w sesji ≤ ${fmtInt((BUDGET / TARGET_EFF - 1) / ICC + 1)}, więc sesji ≥ ${fmtInt(BUDGET)} / ${fmtInt((BUDGET / TARGET_EFF - 1) / ICC + 1)} = ${fmtFixed(BUDGET / ((BUDGET / TARGET_EFF - 1) / ICC + 1), 1)}. Sprawdź ${fmtInt(MANIP_MIN_SESSIONS - 1)} i ${fmtInt(MANIP_MIN_SESSIONS)} sesji z największą liczbą próbek mieszczącą się w budżecie.`,
  ],
  explanation: (() => {
    const k = MANIP_MIN_SESSIONS;
    const m = Math.floor(BUDGET / k);
    const k0 = k - 1;
    const m0 = Math.floor(BUDGET / k0);
    return `${fmtInt(k)} sesji po ${fmtInt(m)} próbek: ${fmtInt(k * m)} / (1 + ${fmtInt(m - 1)} × ${fmtNum(ICC, 1)}) = ${fmtInt(k * m)} / ${fmtFixed(deffOf(m), 1)} = ${fmtFixed(effOf(k * m, m), 1)}. ${fmtInt(k0)} × ${fmtInt(m0)} daje ${fmtFixed(effOf(k0 * m0, m0), 1)} — za mało. Kusząca odpowiedź ${fmtInt(MANIP_SESSIONS.max)} sesji × ${fmtInt(BUDGET / MANIP_SESSIONS.max)} próbek spełnia warunek, ale nie jest najmniejsza — efektywna liczebność to nie liczba sesji.`;
  })(),
  samples: { correct: { sesje: MANIP_MIN_SESSIONS, probki: Math.floor(BUDGET / MANIP_MIN_SESSIONS) }, wrong: { sesje: MANIP_SESSIONS.max, probki: BUDGET / MANIP_SESSIONS.max } },
};

// ── 4. predykcja: korelacja 0 ──
const CAM_TOP: CameraSpec = { mode: 'ortho', position: [0, 30, 0], target: [0, 0, -0.5], viewHeight: 28, viewWidth: 26 };
const TRUTH_Z4 = naiveSePts(P_ARENA, TOTAL);
const WRONG_Z4 = trueSePts(SESSIONS, PER_SESSION);
const z4Demo: Demo<{ study: Study }> = {
  params: [],
  init: (env: Env) => ({ study: drawStudy(env, SESSIONS, PER_SESSION, 0) }),
  view: (d): SceneSpec => ({ ...stationScene({ study: d.study, flat: true, caption: 'Korelacja 0: każda sesja wchodzi do Areny z tą samą szansą.' }), camera: CAM_TOP }),
};
export function z4Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - TRUTH_Z4);
  if (Math.abs(g - WRONG_Z4) < d) return 'daleko';
  if (d <= 0.1) return 'trafione';
  return d <= 0.3 ? 'blisko' : 'daleko';
}
const z4: PredictTask = {
  kind: 'predykcja', id: '5.8-z4', title: 'Korelacja zero',
  prompt: `Na scenie ten sam budżet: ${fmtInt(SESSIONS)} sesji × ${fmtInt(PER_SESSION)} próbek, ale korelacja wewnątrzgrupowa wynosi 0 — każda sesja wchodzi do Areny z tą samą szansą ${fmtNum(P_ARENA, 1)}. **Jaki będzie typowy rozrzut wyniku** w punktach procentowych?`,
  input: { type: 'number', min: 0, max: 10, step: 0.01, unit: 'punktu procentowego', format: (v) => fmtPts(v, 2) },
  hints: [
    'Ile wynosi efekt schematu, gdy korelacja jest zerowa?',
    'Efekt schematu = 1 + (próbek w sesji − 1) × 0 = 1, więc błąd prawdziwy równa się naiwnemu.',
    `pierwiastek z (${fmtNum(P_ARENA, 1)} × ${fmtNum(1 - P_ARENA, 1)} / ${fmtInt(TOTAL)}) × 100 = ${fmtFixed(TRUTH_Z4, 3)}`,
  ],
  explanation: 'Przy korelacji 0 próbki jednej sesji niczego nie powtarzają: efekt schematu wynosi 1 i błąd naiwny jest prawdziwy.',
  demo: z4Demo,
  reveal: (answer) => {
    const verdict = z4Verdict(Number(answer));
    const comment = verdict === 'trafione'
      ? 'Tak: efekt schematu 1, błąd naiwny jest tu prawdziwy.'
      : verdict === 'blisko'
        ? 'Rząd wielkości dobry. Dokładnie: pierwiastek z (udział × (1 − udział) / liczba próbek) × 100.'
        : `Rozrzut ${fmtFixed(WRONG_Z4, 2)} był przy korelacji ${fmtNum(ICC, 1)}. Bez podobieństwa w sesji efekt schematu spada do 1 i błąd maleje do naiwnego.`;
    return { truthText: fmtPts(TRUTH_Z4, 3), verdict, comment };
  },
  samples: { correct: Math.round(TRUTH_Z4 * 100) / 100, wrong: Math.round(WRONG_Z4 * 10) / 10 },
};

// ── 5. znajdź błąd ──
const NAIVE_PTS = naiveSePts(P_ARENA, TOTAL);
const TRUE_PTS = trueSePts(SESSIONS, PER_SESSION);
const AFTER = 0.33;
const DIFF = round((AFTER - P_ARENA) * 100, 2);
const DIFF_TEXT = `${fmtNum(DIFF)} ${plural(DIFF, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}`;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.8-z5', title: 'Czy ruch przeniósł się do Areny',
  prompt: 'Raport analityka po wydaniu builda 1.5. Zaznacz zdania z błędem.',
  context: 'Oba udziały liczono z tabeli próbek pozycji, każda grupa to osobne sesje.',
  segments: [
    { id: 's1', text: `Mamy ${fmtInt(TOTAL)} próbek pozycji z ${fmtInt(SESSIONS)} sesji.`, isError: false, why: 'To zwykły opis danych: tyle wierszy i tyle sesji.' },
    { id: 's2', text: `Udział w Arenie: ${fmtNum(P_ARENA * 100)}% ± ${fmtFixed(2 * NAIVE_PTS, 1)} punktu procentowego.`, isError: true, why: `To ±2 błędy naiwne, liczone jak dla ${fmtInt(TOTAL)} niezależnych próbek. Przy ${fmtInt(SESSIONS)} sesjach błąd wynosi ok. ${fmtFixed(TRUE_PTS, 1)} punktu procentowego, więc ±2 błędy to ok. ±${fmtFixed(2 * TRUE_PTS, 1)}.` },
    { id: 's3', text: `Build 1.5 dał ${fmtNum(AFTER * 100)}% na kolejnych ${fmtInt(SESSIONS)} sesjach.`, isError: false, why: 'To drugi pomiar, tak samo zebrany — sam w sobie jest w porządku.' },
    { id: 's4', text: `Różnica ${DIFF_TEXT} to ponad 3 błędy, więc ruch przeniósł się do Areny.`, isError: true, why: `Wniosek stoi na naiwnym błędzie. Błąd każdego wyniku to ok. ${fmtFixed(TRUE_PTS, 1)} punktu procentowego, a różnicy dwóch niezależnych wyników — jeszcze większy, więc różnica ${DIFF_TEXT} mieści się w granicach przypadku.` },
  ],
  correctReasoning: `Błąd liczymy z sesji, nie z próbek: ok. ${fmtFixed(TRUE_PTS, 1)} punktu procentowego na każdą grupę ${fmtInt(SESSIONS)} sesji. Różnica ${DIFF_TEXT} jest w granicach przypadku — żeby ją wykryć, potrzeba dużo więcej sesji.`,
  hints: [
    'Sprawdź, jak policzono „± …” przy udziale w Arenie.',
    `± ${fmtFixed(2 * NAIVE_PTS, 1)} to 2 błędy liczone jak dla ${fmtInt(TOTAL)} niezależnych próbek. Ile niezależnych obserwacji tu naprawdę jest?`,
    `Prawdziwy błąd: ${fmtFixed(NAIVE_PTS, 3)} × pierwiastek z ${fmtFixed(deffOf(PER_SESSION), 1)}, czyli ok. ${fmtFixed(TRUE_PTS, 1)}. Zdanie 2 i wniosek z niego (zdanie 4) są błędne.`,
  ],
  explanation: 'Błędne są zdania 2 i 4: przedział z naiwnego błędu i wniosek oparty na nim.',
  samples: { correct: ['s2', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
