/**
 * 14.11 — Przewidywanie odejścia gracza: szansa z modelu → próg → decyzja; tabela pomyłek; koszt pomyłek.
 * Kroki 1–6: dwudziestu stałych graczy; kroki 7–9: populacja 2 000 graczy z drawPlayerPopulation.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { NO_VALUE, fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import type { ConfusionMatrix } from '../../stats/predict';
import {
  ANCHOR_N, BASE_COSTS, BONUS, DEFAULT_SEED_X, GRID_STEP, LOSS, N20, P20, POP_N, T_COST, T_LIB, T_LOW, accuracyOf, accuracyVerdict, anchors,
  cm20, cmPop, costCurve, costOf, drawPop, flagged, gridMatricesCached, precisionOf, recallOf, stepNo, total, type Curve, type Pop,
} from './model';
import { buildScene, fmtT, fmtZl, type SceneOpts } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; t: number; pop: Pop | null }

export const R_DIGITS = 3;
export const fmtR = (x: number): string => (Number.isFinite(x) ? fmtFixed(x, R_DIGITS) : NO_VALUE);
const fmtPerPlayer = (v: number): string => `${fmtFixed(v, 2)} zł`;

const setup = (_env: Env): State => ({ phase: 0, t: T_LIB, pop: null });

const sliderT = (env: Env): number => {
  const v = env.params.prog;
  return typeof v === 'number' ? v : T_LOW;
};

const curveOf = (pop: Pop): Curve => costCurve(gridMatricesCached(pop), BASE_COSTS);

function view(s: State): SceneSpec {
  if (s.phase <= 1) return buildScene({ players20: { reveal: false, threshold: null }, threshold: null, caption: 'Każdy klocek to gracz; podpis to szansa odejścia według modelu. Kolor (czy odszedł) zobaczymy miesiąc później.' });
  if (s.phase === 2) return buildScene({ players20: { reveal: false, threshold: s.t }, threshold: s.t, caption: 'Na prawo od progu: gracze, którym wysyłamy bonus.' });
  if (!s.pop) {
    return buildScene({ players20: { reveal: true, threshold: s.t }, threshold: s.t, table: cm20(s.t), caption: 'Pomarańczowi odeszli, niebiescy zostali. Tabela w rogu liczy graczy w czterech polach.' });
  }
  const nobody = s.t > 1;
  const opts: SceneOpts = {
    pop: { pop: s.pop, threshold: nobody ? null : s.t }, threshold: s.t, handle: nobody ? 'nikomu' : undefined,
    table: cmPop(s.pop, s.t), cost: { curve: curveOf(s.pop) },
    caption: nobody ? '„Model” nikomu: nikt nie dostaje bonusu.' : 'Słupki: odeszli na dole, zostali na górze. Dół: koszt łączny dla każdego progu.',
  };
  return buildScene(opts);
}

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => (tag ? { label, value, text, tag } : { label, value, text });

function precisionFormula(cm: ConfusionMatrix): LiveFormula {
  return { result: term('precyzja', precisionOf(cm), fmtR(precisionOf(cm))), expr: [term('trafione', cm.tp, fmtInt(cm.tp), 'tp'), '/', term('wszyscy wskazani', flagged(cm), fmtInt(flagged(cm)), 'wskazani')] };
}
function recallFormula(cm: ConfusionMatrix): LiveFormula {
  return { result: term('czułość', recallOf(cm), fmtR(recallOf(cm))), expr: [term('trafione', cm.tp, fmtInt(cm.tp), 'tp'), '/', term('wszyscy, którzy odeszli', cm.tp + cm.fn, fmtInt(cm.tp + cm.fn), 'odeszli')] };
}
function accuracyFormula(cm: ConfusionMatrix, note?: string): LiveFormula {
  const f: LiveFormula = { result: term('trafność', accuracyOf(cm), fmtR(accuracyOf(cm))), expr: ['(', term('trafione', cm.tp, fmtInt(cm.tp), 'tp'), '+', term('spokojnie zostawieni', cm.tn, fmtInt(cm.tn)), ')', '/', term('wszyscy', total(cm), fmtInt(total(cm)))] };
  if (note) f.note = note;
  return f;
}
function costFormula(cm: ConfusionMatrix, label: string, note?: string): LiveFormula {
  const c = costOf(cm);
  const f: LiveFormula = {
    result: term(label, c, fmtInt(c), 'koszt'),
    expr: [term('koszt bonusu', BONUS, fmtInt(BONUS)), '×', term('wskazani', flagged(cm), fmtInt(flagged(cm)), 'wskazani'), '+', term('koszt utraty', LOSS, fmtInt(LOSS)), '×', term('przeoczenia', cm.fn, fmtInt(cm.fn), 'fn')],
  };
  if (note) f.note = note;
  return f;
}
const costText = (cm: ConfusionMatrix): string => `${fmtInt(BONUS)} × ${fmtInt(flagged(cm))} + ${fmtInt(LOSS)} × ${fmtInt(cm.fn)} = ${fmtInt(costOf(cm))}`;
const cellsText = (cm: ConfusionMatrix): string => `trafione ${fmtInt(cm.tp)}, fałszywe alarmy ${fmtInt(cm.fp)}, przeoczenia ${fmtInt(cm.fn)}, spokojnie zostawieni ${fmtInt(cm.tn)}`;
const NOBODY = Infinity;

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_SHIFT = '14.11-p-przesun';
const C_LIB = cm20(T_LIB), C_LOW = cm20(T_LOW);
const predictShift: PredictTask = {
  kind: 'predykcja', id: PREDICT_SHIFT, title: 'niższy próg',
  prompt: `Obniżamy próg z ${fmtT(T_LIB)} do ${fmtT(T_LOW)}. **Co stanie się z precyzją i czułością?**`,
  input: { type: 'choice', options: [
    { id: 'obie-rosna', text: 'obie rosną' },
    { id: 'prec-spada', text: 'precyzja spada, czułość rośnie' },
    { id: 'obie-spadaja', text: 'obie spadają' },
  ] },
  hints: ['Pomyśl, kto dochodzi do wskazanych, gdy próg schodzi w dół.', 'Nowi wskazani mają niższe szanse, więc częściej zostają. Czułość dzieli przez stałą liczbę odchodzących.', 'Niższy próg dokłada fałszywe alarmy (precyzja w dół) i łapie więcej odchodzących (czułość w górę).'],
  explanation: 'Niższy próg dokłada do wskazanych graczy z niższą szansą. Część z nich odchodzi (czułość rośnie), ale większość zostaje (precyzja spada).',
  reveal: (answer) => {
    const ok = answer === 'prec-spada';
    return {
      truthText: `precyzja ${fmtR(precisionOf(C_LIB))} → ${fmtR(precisionOf(C_LOW))}, czułość ${fmtR(recallOf(C_LIB))} → ${fmtR(recallOf(C_LOW))}`,
      verdict: ok ? 'trafione' : 'daleko',
      comment: ok ? 'Tak. Próg nie poprawia modelu, tylko zamienia przeoczenia na fałszywe alarmy.' : answer === 'obie-rosna'
        ? '„Więcej łapiemy” to prawda tylko o czułości. Nowo wskazani częściej zostają niż odchodzą, więc precyzja spada.'
        : 'Czułość nie może spaść: niższy próg zostawia wszystkich dotąd wskazanych i dokłada nowych.',
    };
  },
  samples: { correct: 'prec-spada', wrong: 'obie-rosna' },
};

export const PREDICT_ACC = '14.11-p-trafnosc';
const SAMPLE_ACC = accuracyOf(cmPop(drawPop(makeEnv(DEFAULT_SEED_X, {})), NOBODY));
const predictAcc: PredictTask = {
  kind: 'predykcja', id: PREDICT_ACC, title: 'odsetek dobrych decyzji „nikomu”',
  prompt: `Wśród ${fmtInt(POP_N)} graczy na scenie część odejdzie. „Model” nikomu nie wysyła bonusu. **Jaka część jego decyzji okaże się dobra?** (Dobra decyzja: wskazany odszedł albo niewskazany został.)`,
  input: { type: 'slider', min: 0, max: 1, step: 0.01, format: (v) => fmtFixed(v, 2) },
  hints: ['Nie wskazując nikogo, „model” myli się tylko przy jednej grupie graczy.', 'Myli się przy wszystkich, którzy odeszli. Ma rację przy wszystkich, którzy zostali.', 'Odsetek dobrych decyzji = liczba tych, którzy zostali / liczba wszystkich graczy.'],
  explanation: '„Model”, który nic nie robi, ma rację przy każdym graczu, który został. Odsetek dobrych decyzji równa się więc odsetkowi zostających.',
  reveal: (answer, state) => {
    const s = state as State;
    const truth = s.pop ? accuracyOf(cmPop(s.pop, NOBODY)) : NaN;
    const g = Number(answer), verdict = accuracyVerdict(g, truth);
    return {
      truthText: fmtR(truth),
      verdict,
      comment: verdict === 'trafione' ? 'Tak: tyle graczy zostaje, a „nikomu” trafia przy każdym z nich.'
        : Math.abs(g) < 0.05 ? '„Nic nie robi” nie znaczy „zawsze się myli”. Kto został, temu bonus i tak nie był potrzebny, więc decyzja „nie wysyłam” była dobra.'
          : 'Policz zostających: przy nich „nikomu” ma rację, przy odchodzących się myli.',
    };
  },
  samples: { correct: Math.round(SAMPLE_ACC * 100) / 100, wrong: 0 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'szansa', title: 'Od modelu do szansy',
    what: `Model dał każdemu z ${fmtInt(N20)} graczy szansę, że w przyszłym miesiącu przestanie grać — od ${fmtT(Math.min(...P20))} do ${fmtT(Math.max(...P20))}. To szansa na [[odejście gracza]] (churn): gracz nie ma żadnej sesji przez następny miesiąc. Klocki stoją na osi według tej szansy. Czy gracz naprawdę odszedł, zobaczymy dopiero „miesiąc później”.`,
    why: 'Model nie mówi „odejdzie” ani „zostanie”, tylko jak bardzo jest to prawdopodobne. Bonus trzeba jednak wysłać albo nie — w następnym kroku zamienimy szansę na decyzję.',
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'prog', title: 'Próg zamienia szansę na decyzję',
    what: () => {
      const cm = cm20(T_LIB), on = P20.filter((p) => p >= T_LIB);
      return `Wybieramy [[próg decyzyjny]] (decision threshold) ${fmtT(T_LIB)}: wysyłamy bonus, gdy szansa ≥ próg. Przy ${fmtT(T_LIB)} wskazujemy ${fmtCount(flagged(cm), 'gracza', 'graczy', 'graczy')} — szanse od ${fmtT(Math.min(...on))} do ${fmtT(Math.max(...on))}. Podświetlony pas na prawo od progu to „wysyłamy bonus”.`;
    },
    why: `Decyzja jest zero-jedynkowa, a model daje liczbę, więc ktoś musi wybrać, gdzie ciąć. ${fmtT(T_LIB)} to tylko pierwszy pomysł — w krokach ${stepNo('przesun')}–${stepNo('rachunek')} sprawdzimy, czy dobry.`,
    apply: (s) => ({ ...s, phase: 2, t: T_LIB }),
    animate: {
      duration: 1.5, lead: 'Linia progu wjeżdża na oś szansy.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const th = lerp(1, T_LIB, ease(t));
        return buildScene({ players20: { reveal: false, threshold: th }, threshold: th });
      },
    },
  },
  {
    id: 'tabela', title: 'Tabela pomyłek',
    what: (s) => {
      const cm = cm20(s.t);
      return `Miesiąc później: pomarańczowi odeszli, niebiescy zostali. Każdy gracz trafia do jednego z czterech pól — to [[tabela pomyłek]] (confusion matrix): ${cellsText(cm)}. Razem ${fmtInt(cm.tp)} + ${fmtInt(cm.fp)} + ${fmtInt(cm.fn)} + ${fmtInt(cm.tn)} = ${fmtInt(total(cm))}. To te same pola co w lekcji 2.7: trafienie to [[prawdziwy alarm]], a [[fałszywy alarm]] to bonus dla kogoś, kto i tak by został.`;
    },
    why: 'Każda decyzja z progu ląduje w jednym z czterech pól, a każde pole kosztuje inaczej: przeoczenie to utracony gracz, fałszywy alarm — zbędny bonus. Z tabeli policzymy dwie miary jakości.',
    formulas: (s) => {
      const cm = cm20(s.t);
      return [{ result: term('wszyscy', total(cm), fmtInt(total(cm))), expr: [term('trafione', cm.tp, fmtInt(cm.tp), 'tp'), '+', term('fałszywe alarmy', cm.fp, fmtInt(cm.fp), 'fp'), '+', term('przeoczenia', cm.fn, fmtInt(cm.fn), 'fn'), '+', term('spokojnie zostawieni', cm.tn, fmtInt(cm.tn), 'tn')] }];
    },
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'precyzja', title: 'Precyzja i czułość',
    what: (s) => {
      const cm = cm20(s.t);
      return `[[precyzja]] (precision) = trafione / wszyscy wskazani = ${fmtInt(cm.tp)} / ${fmtInt(flagged(cm))} = ${fmtR(precisionOf(cm))}. To [[wartość predykcyjna dodatnia]] z lekcji 2.7 pod nazwą używaną przy modelach. [[czułość]] (recall) = trafione / wszyscy, którzy odeszli = ${fmtInt(cm.tp)} / ${fmtInt(cm.tp + cm.fn)} = ${fmtR(recallOf(cm))}.`;
    },
    why: 'Precyzja mówi, jaka część bonusów trafi do właściwych osób. Czułość mówi, jaką część odchodzących złapiemy. Następny krok sprawdza, jak obie zależą od progu.',
    formulas: (s) => [precisionFormula(cm20(s.t)), recallFormula(cm20(s.t))],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'przesun', title: 'Przesuń próg', predict: predictShift, controls: ['prog'],
    what: (s) => {
      const cm = cm20(s.t), lib = cm20(T_LIB);
      const head = `Próg ustawiasz suwakiem pod kartą (na start ${fmtT(T_LOW)}). Teraz ${fmtT(s.t)}: wskazujemy ${fmtCount(flagged(cm), 'gracza', 'graczy', 'graczy')}; ${cellsText(cm)}.`;
      const prec = flagged(cm) > 0 ? `Precyzja ${fmtInt(cm.tp)} / ${fmtInt(flagged(cm))} = ${fmtR(precisionOf(cm))}` : 'Precyzji nie da się policzyć, bo nikogo nie wskazujemy';
      return `${head} ${prec}, czułość ${fmtInt(cm.tp)} / ${fmtInt(cm.tp + cm.fn)} = ${fmtR(recallOf(cm))}. Przy progu ${fmtT(T_LIB)} było ${fmtR(precisionOf(lib))} i ${fmtR(recallOf(lib))}.`;
    },
    why: 'Próg nie poprawia modelu, tylko przesuwa pomyłki z pola do pola: niżej — mniej przeoczeń, więcej fałszywych alarmów; wyżej — odwrotnie. Który układ jest lepszy, rozstrzygną koszty.',
    formulas: (s) => [precisionFormula(cm20(s.t)), recallFormula(cm20(s.t))],
    apply: (s, env) => ({ ...s, phase: 5, t: sliderT(env) }),
  },
  {
    id: 'koszt', title: 'Koszt pomyłek',
    what: () => {
      const a = cm20(T_LIB), b = cm20(T_COST), none = cm20(NOBODY), all = cm20(0);
      return `Każde pole ma swój [[koszt pomyłki]] (misclassification cost). Bonus (${fmtZl(BONUS)}) płacimy każdemu wskazanemu — także trafionemu, którego ratujemy. Przeoczony gracz to utracone ${fmtZl(LOSS)}. Koszt = ${fmtInt(BONUS)} zł × wskazani + ${fmtInt(LOSS)} zł × przeoczenia. Próg ${fmtT(T_LIB)}: ${costText(a)} zł. Próg ${fmtT(T_COST)}: ${costText(b)} zł. Nikomu: ${fmtInt(LOSS)} × ${fmtInt(none.fn)} = ${fmtInt(costOf(none))} zł. Wszystkim: ${fmtInt(BONUS)} × ${fmtInt(flagged(all))} = ${fmtInt(costOf(all))} zł.`;
    },
    why: `Najtańszy z tych wariantów jest próg ${fmtT(T_COST)}, choć ma niższą precyzję niż ${fmtT(T_LIB)}. „Lepszy próg” znaczy tańszy, a nie bardziej trafny. Skąd wziąć ${fmtT(T_COST)} bez przeglądania wszystkich progów — w następnym kroku.`,
    formulas: () => [costFormula(cm20(T_LIB), `koszt przy progu ${fmtT(T_LIB)}`), costFormula(cm20(T_COST), `koszt przy progu ${fmtT(T_COST)}`)],
    apply: (s) => ({ ...s, phase: 6, t: T_COST }),
  },
  {
    id: 'rachunek', title: 'Próg z rachunku',
    what: (s) => {
      const pop = s.pop!, cur = curveOf(pop), cm = cmPop(pop, s.t);
      const near = Math.abs(cur.best - T_COST) <= 0.05 + 1e-9;
      return `Przechodzimy do ${fmtInt(POP_N)} graczy Stacji. Dla jednego gracza: bonus kosztuje ${fmtZl(BONUS)} na pewno, a bez bonusu tracimy średnio szansa × ${fmtInt(LOSS)} zł (to [[wartość oczekiwana]] straty). Wysyłamy, gdy szansa × ${fmtInt(LOSS)} > ${fmtInt(BONUS)}, czyli szansa > ${fmtInt(BONUS)} / ${fmtInt(LOSS)} = ${fmtT(T_COST)}. Krzywa na dole liczy koszt dla każdego progu co ${fmtNum(GRID_STEP)}: w tym losowaniu minimum leży przy ${fmtT(cur.best)} (${fmtZl(cur.bestCost)})${near ? ', blisko progu z rachunku' : ' — dalej od progu z rachunku, bo przy ' + fmtInt(POP_N) + ' graczach los przesuwa dno krzywej'}. Przy progu ${fmtT(s.t)}: ${costText(cm)} zł.`;
    },
    why: 'Próg wynika z kosztów, a nie z modelu: przy innej cenie bonusu albo innej stracie będzie inny. Model dostarcza tylko szanse — o ile znaczą to, co mówią.',
    formulas: (s) => {
      const cm = cmPop(s.pop!, s.t);
      return [
        { result: term('próg z rachunku', T_COST, fmtT(T_COST), 'prog'), expr: [term('koszt bonusu', BONUS, fmtInt(BONUS)), '/', term('koszt utraty', LOSS, fmtInt(LOSS))] },
        costFormula(cm, `koszt przy progu ${fmtT(s.t)}`),
      ];
    },
    apply: (s, env) => ({ ...s, phase: 7, t: T_COST, pop: drawPop(env) }),
    animate: {
      duration: 2.5, lead: 'Dwudziestu graczy ustępuje całej populacji, a pod spodem rysuje się koszt dla progów od 0 do 1.',
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const p1 = ease(phase(t, 0, 0.35)), p2 = phase(t, 0.35, 1), pop = next.pop!;
        return buildScene({
          players20: { reveal: true, threshold: next.t, opacity: 1 - p1 }, pop: { pop, threshold: next.t, grow: p1 }, threshold: next.t,
          table: p1 < 0.5 ? cm20(prev.t) : cmPop(pop, next.t), cost: { curve: curveOf(pop), progress: p2 },
        });
      },
    },
  },
  {
    id: 'trafnosc', title: 'Trafność kłamie', predict: predictAcc,
    what: (s) => {
      const pop = s.pop!, none = cmPop(pop, NOBODY), c25 = cmPop(pop, T_COST), c50 = cmPop(pop, T_LIB), cur = curveOf(pop);
      return `[[trafność]] (accuracy) = (trafione + spokojnie zostawieni) / wszyscy. „Nikomu”: (0 + ${fmtInt(none.tn)}) / ${fmtInt(total(none))} = ${fmtInt(none.tn)} / ${fmtInt(total(none))} = ${fmtR(accuracyOf(none))}. Próg ${fmtT(T_COST)}: (${fmtInt(c25.tp)} + ${fmtInt(c25.tn)}) / ${fmtInt(total(c25))} = ${fmtInt(c25.tp + c25.tn)} / ${fmtInt(total(c25))} = ${fmtR(accuracyOf(c25))}. Próg ${fmtT(T_LIB)}: (${fmtInt(c50.tp)} + ${fmtInt(c50.tn)}) / ${fmtInt(total(c50))} = ${fmtInt(c50.tp + c50.tn)} / ${fmtInt(total(c50))} = ${fmtR(accuracyOf(c50))}. Koszty: nikomu — ${fmtZl(cur.none)}, przy progu ${fmtT(T_COST)} — ${fmtZl(costOf(c25))}, przy progu ${fmtT(T_LIB)} — ${fmtZl(costOf(c50))}.`;
    },
    why: 'Trafność liczy każdą pomyłkę jednakowo i nagradza zgadywanie większej grupy. Gdy grupy są nierówne, a pomyłki kosztują różnie, mierzy niewłaściwą rzecz — próg wybieramy po koszcie.',
    formulas: (s) => [accuracyFormula(cmPop(s.pop!, NOBODY), '„model” nikomu'), accuracyFormula(cmPop(s.pop!, T_COST), `próg ${fmtT(T_COST)}`)],
    apply: (s) => ({ ...s, phase: 8, t: NOBODY }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const pop = s.pop!, cm = cmPop(pop, T_COST), cur = curveOf(pop), n = pop.n, a = anchors();
      const perCost = costOf(cm) / n;
      return `Bonus wysyłamy graczom z szansą odejścia ≥ ${fmtT(T_COST)}. W tym losowaniu wskazujemy ${fmtInt(flagged(cm))} z ${fmtInt(n)} graczy (${fmtPct(flagged(cm) / n)}), łapiemy ${fmtInt(cm.tp)} z ${fmtInt(cm.tp + cm.fn)} odchodzących (${fmtPct(recallOf(cm))}), a koszt to ${fmtInt(costOf(cm))} / ${fmtInt(n)} = ${fmtPerPlayer(perCost)} na gracza wobec ${fmtPerPlayer(cur.all / n)} („wszystkim”), ${fmtPerPlayer(costOf(cmPop(pop, T_LIB)) / n)} (próg ${fmtT(T_LIB)}) i ${fmtPerPlayer(cur.none / n)} („nikomu”).\n\nBez losowania odejść (koszt oczekiwany na ${fmtInt(ANCHOR_N)} graczach): ${fmtPerPlayer(a.costAt(T_COST))} przy progu ${fmtT(T_COST)}, ${fmtPerPlayer(a.costAll)} wszystkim, ${fmtPerPlayer(a.costAt(T_LIB))} przy ${fmtT(T_LIB)}, ${fmtPerPlayer(a.costNone)} nikomu; wskazujemy wtedy ${fmtPct(a.flaggedAt(T_COST))} graczy i łapiemy ${fmtPct(a.recallAt(T_COST))} odchodzących.`;
    },
    formulas: (s) => {
      const pop = s.pop!, cm = cmPop(pop, T_COST), c = costOf(cm);
      return [{ result: term('koszt na gracza', c / pop.n, fmtPerPlayer(c / pop.n), 'koszt'), expr: [term('koszt łączny', c, fmtInt(c), 'koszt'), '/', term('liczba graczy', pop.n, fmtInt(pop.n))] }];
    },
    why: 'Warunki: szanse z modelu muszą znaczyć to, co mówią (kalibracja — lekcja 14.13), a koszty bonusu i utraty muszą być prawdziwe. Zmienia się cena bonusu — zmienia się próg.',
    apply: (s) => ({ ...s, phase: 9, t: T_COST }),
  },
];

const lesson: Lesson<State> = {
  id: '14.11', title: 'Komu wysłać bonus, żeby nie odszedł?', part: 14, level: 'rdzeń', requires: ['2.7', '9.8'], defaultSeed: DEFAULT_SEED_X,
  question: `Model odejść ([[regresja logistyczna]] z lekcji 9.8) daje każdemu graczowi Stacji szansę, że w przyszłym miesiącu przestanie grać. Dział retencji może wysłać bonus za ${fmtZl(BONUS)} (koszt dla Stacji); gracz, który odejdzie, to utracone ${fmtZl(LOSS)} przychodu. Załóżmy, że bonus zatrzymuje gracza, który chciał odejść. **Od jakiej szansy odejścia wysyłać bonus — i ile zaoszczędzimy w porównaniu z „wszystkim” i „nikomu”?**`,
  params: [{ id: 'prog', label: 'Próg', kind: 'slider', default: T_LOW, min: 0, max: 1, step: 0.01, format: fmtT }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
