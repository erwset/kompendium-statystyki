/**
 * Zadania 10.1: studium na 21 dniach (stałe), manipulacja „złóż szereg”, kolejność kroków, wybór o rekordzie, znajdź błąd.
 */
import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, Env, FindErrorTask, ManipulationTask, NumericTask, OrderTask, Task } from '../../engine/types';
import { mean, variance } from '../../stats/describe';
import { DAILY_PATTERN, WEEKLY_PATTERN } from '../../world';
import {
  CUT_TRUTH, DAILY_AMP, NOISE_SD, DAY_H, LEVEL, PEAK_H, SAT, SLOPE, TRUTH, WEEKLY_AMP, WEEK_D, WEEK_H, dayOf, drawSeries, hourOf, r1, weekdayOf,
} from './model';
import { F_TASK, flatScene } from './scene';

// ───────────── studium: 21 dni sesji na dobę ─────────────

export const DAILY21 = [2230, 2180, 2250, 2240, 2520, 2870, 2930, 2330, 2380, 2350, 2440, 2620, 3070, 3010, 2500, 2490, 2500, 2570, 2720, 3190, 3200] as const;
const HW = 3, WIN7 = 2 * HW + 1;   // okno 7 dni
const win = (center: number): number[] => DAILY21.slice(center - HW, center + HW + 1);
const trend7 = (d: number): number => mean(win(d));
const sumOf = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
export const D_TREND = 10, SAT1 = 5, SAT2 = 12, SAT3 = 19;
export const Z1_ANSWER = trend7(D_TREND);
const Z1_BACK = mean(DAILY21.slice(D_TREND - 2 * HW, D_TREND + 1)), Z1_SHIFT = trend7(D_TREND + 1);
const TR5 = r1(trend7(SAT1)), TR12 = r1(trend7(SAT2));
const DEV5 = r1(DAILY21[SAT1] - TR5), DEV12 = r1(DAILY21[SAT2] - TR12);
export const Z2_ANSWER = (DAILY21[SAT1] - trend7(SAT1) + DAILY21[SAT2] - trend7(SAT2)) / 2;
const Z2_SHOWN = r1((DEV5 + DEV12) / 2);
const Z2_NOTREND = mean([DAILY21[SAT1], DAILY21[SAT2], DAILY21[SAT3]]) - mean(DAILY21);
export const Z3_ANSWER = r1(DAILY21[SAT2] - TR12 - Z2_SHOWN);
/** Typowy rozrzut reszty w dniach z trendem (rytm = średnie odchylenia dni tygodnia, przez liczbę dni). */
const RESID_SD = (() => {
  const days = Array.from({ length: DAILY21.length - 2 * HW }, (_, i) => i + HW);
  const dev = new Map(days.map((d) => [d, DAILY21[d] - trend7(d)]));
  const wk = Array.from({ length: WEEK_D }, (_, k) => mean(days.filter((d) => d % WEEK_D === k).map((d) => dev.get(d)!)));
  return Math.sqrt(variance(days.map((d) => dev.get(d)! - wk[d % WEEK_D]), 0));
})();
const listDays = (xs: readonly number[]): string => xs.map((v) => fmtInt(v)).join(', ');

const stage1: NumericTask = {
  kind: 'liczbowe', id: '10.1-z1a', title: `Trend dnia ${D_TREND}`,
  prompt: `Policz trend dla dnia ${D_TREND} (czwartek drugiego tygodnia; dni numerujemy od 0, jak na osi sceny) jako średnią z ${WIN7} dni wokół niego.`,
  answer: Z1_ANSWER, tolerance: 1, answerText: fmtInt(Z1_ANSWER),
  mistakes: [
    { value: Z1_BACK, tolerance: 1, message: `To okno wsteczne: sam dzień i ${WIN7 - 1} dni przed nim. Okno ma być wyśrodkowane.` },
    { value: Z1_SHIFT, tolerance: 1, message: 'Okno jest przesunięte o dzień. Dzień, dla którego liczysz trend, ma stać w środku okna.' },
  ],
  hints: [`Weź ${HW} dni przed dniem ${D_TREND}, sam dzień ${D_TREND} i ${HW} dni po nim.`, `Dni ${D_TREND - HW}–${D_TREND + HW}: ${listDays(win(D_TREND))}; ich suma to ${fmtInt(sumOf(win(D_TREND)))}.`,
    `trend = (${win(D_TREND).map((v) => fmtInt(v)).join(' + ')}) / ${WIN7} = ${fmtInt(sumOf(win(D_TREND)))} / ${WIN7} = ${fmtInt(Z1_ANSWER)}`],
  solution: [`trend dnia ${D_TREND} = suma dni ${D_TREND - HW}–${D_TREND + HW} / ${WIN7} = ${fmtInt(sumOf(win(D_TREND)))} / ${WIN7} = ${fmtInt(Z1_ANSWER)}`],
  explanation: `Okno ${WIN7} dni zawiera każdy dzień tygodnia dokładnie raz, więc rytm tygodniowy znosi się w średniej. Zostaje poziom w okolicy dnia ${D_TREND}.`,
  samples: { correct: fmtInt(Z1_ANSWER), wrong: fmtNum(Z1_BACK, 1) },
};
const stage2: NumericTask = {
  kind: 'liczbowe', id: '10.1-z1b', title: 'Składnik tygodniowy soboty',
  prompt: `Trend w sobotę dnia ${SAT1} wynosi ${fmtFixed(TR5, 1)}, w sobotę dnia ${SAT2} — ${fmtFixed(TR12, 1)}. Ile wynosi składnik tygodniowy soboty?`,
  answer: Z2_ANSWER, tolerance: 1.5, answerText: fmtFixed(Z2_SHOWN, 1),
  mistakes: [
    { value: DAILY21[SAT2] - TR12, tolerance: 1, message: 'To odchylenie tylko jednej soboty. Rytm to średnia odchyleń ze wszystkich sobót, które mają trend.' },
    { value: Z2_NOTREND, tolerance: 1.5, message: 'Ruch rośnie, więc późna sobota zawyża wynik. Odchylenie licz od trendu w tym samym dniu, nie od średniej całości.' },
  ],
  hints: ['Policz, o ile każda sobota leży nad trendem swojego dnia.', `Sobota dnia ${SAT1}: ${fmtInt(DAILY21[SAT1])} − ${fmtFixed(TR5, 1)} = ${fmtFixed(DEV5, 1)}; sobota dnia ${SAT2}: ${fmtInt(DAILY21[SAT2])} − ${fmtFixed(TR12, 1)} = ${fmtFixed(DEV12, 1)}. Sobota dnia ${SAT3} nie ma trendu (brzeg).`,
    `rytm soboty = (${fmtFixed(DEV5, 1)} + ${fmtFixed(DEV12, 1)}) / 2 = ${fmtFixed(Z2_SHOWN, 1)}`],
  solution: [`rytm soboty = ((${fmtInt(DAILY21[SAT1])} − ${fmtFixed(TR5, 1)}) + (${fmtInt(DAILY21[SAT2])} − ${fmtFixed(TR12, 1)})) / 2 = (${fmtFixed(DEV5, 1)} + ${fmtFixed(DEV12, 1)}) / 2 = ${fmtFixed(Z2_SHOWN, 1)}`],
  explanation: `Odchylenia liczymy od trendu w tym samym dniu, bo ruch rośnie. Sobota dnia ${SAT3} odpada: trend z okna ${WIN7} dni istnieje tylko do dnia ${DAILY21.length - 1 - HW}.`,
  samples: { correct: fmtFixed(Z2_SHOWN, 1), wrong: fmtInt(DAILY21[SAT2] - TR12) },
};
const stage3: NumericTask = {
  kind: 'liczbowe', id: '10.1-z1c', title: `Reszta w sobotę dnia ${SAT2}`,
  prompt: `Ile wynosi reszta w sobotę dnia ${SAT2}? Weź trend ${fmtFixed(TR12, 1)} i składnik tygodniowy soboty ${fmtFixed(Z2_SHOWN, 1)}.`,
  answer: Z3_ANSWER, tolerance: 1.5, answerText: fmtFixed(Z3_ANSWER, 1),
  mistakes: [
    { value: DAILY21[SAT2] - TR12, tolerance: 1, message: 'To odchylenie od trendu. Reszta to to, co zostaje po odjęciu także składnika tygodniowego.' },
    { value: -Z3_ANSWER, tolerance: 1, message: 'Znak odwrotny: reszta = wartość − trend − rytm, nie odwrotnie.' },
  ],
  hints: ['Reszta = wartość − trend − składnik tygodniowy.', `Odchylenie od trendu: ${fmtInt(DAILY21[SAT2])} − ${fmtFixed(TR12, 1)} = ${fmtFixed(DEV12, 1)}.`,
    `reszta = ${fmtInt(DAILY21[SAT2])} − ${fmtFixed(TR12, 1)} − ${fmtFixed(Z2_SHOWN, 1)} = ${fmtFixed(Z3_ANSWER, 1)}`],
  solution: [`reszta = ${fmtInt(DAILY21[SAT2])} − ${fmtFixed(TR12, 1)} − ${fmtFixed(Z2_SHOWN, 1)} = ${fmtFixed(Z3_ANSWER, 1)}`],
  explanation: `Reszta ok. ${fmtInt(Z3_ANSWER)} przy typowym rozrzucie reszty w tych danych ok. ${fmtInt(RESID_SD)}: ta sobota nie była wyjątkowa. Wyśrodkowanie rytmu (średnie dni tygodnia sumują się tu prawie do zera) zmienia wynik o ułamek sesji.`,
  samples: { correct: fmtFixed(Z3_ANSWER, 1), wrong: fmtFixed(DEV12, 1) },
};
const study: CaseStudyTask = {
  kind: 'studium', id: '10.1-z1', title: 'Rozłóż szereg liczby sesji',
  intro: `Liczba sesji na dobę przez ${DAILY21.length} dni (od poniedziałku, dni numerowane od 0): ${listDays(DAILY21.slice(0, WEEK_D))} | ${listDays(DAILY21.slice(WEEK_D, 2 * WEEK_D))} | ${listDays(DAILY21.slice(2 * WEEK_D))}. Szereg ma rytm tygodniowy (okres ${WIN7} dni) i powoli rośnie. Rozłożysz go ręcznie: trend, rytm soboty, reszta.`,
  prompt: 'Rozłóż szereg dobowy na trend, rytm tygodniowy i resztę.',
  hints: ['Zacznij od trendu: średnia z pełnego okresu wokół dnia.', 'Rytm soboty = średnie odchylenie sobót od trendu.', 'Reszta = wartość − trend − rytm.'],
  explanation: `Ten sam przepis co w krokach, tylko z jednym rytmem: okno ${WIN7} dni, odchylenia od trendu, średnie po dniu tygodnia, reszta.`,
  stages: [stage1, stage2, stage3],
};

// ───────────── manipulacja: złóż szereg ─────────────

interface M { y: number[]; slope: number; weekly: number; daily: number; resid: number[] }
const P = (env: Env, id: string): number => Number(env.params[id]);
function leftovers(m: M): { evening: number; saturday: number; slope: number; sd: number } {
  const all = mean(m.resid), at = (f: (t: number) => boolean): number => mean(m.resid.filter((_, t) => f(t))) - all;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  m.resid.forEach((v, t) => { const x = dayOf(t); sx += x; sy += v; sxx += x * x; sxy += x * v; });
  const n = m.resid.length;
  return { evening: at((t) => hourOf(t) === PEAK_H), saturday: at((t) => weekdayOf(t) === SAT), slope: (n * sxy - sx * sy) / (n * sxx - sx * sx), sd: Math.sqrt(variance(m.resid, 0)) };
}
const manipDemo: Demo<M> = {
  params: [
    { id: 'nachylenie', label: 'Nachylenie trendu [sesje/h na dzień]', kind: 'slider', default: 0, min: 0, max: 2, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'tydzien', label: 'Amplituda tygodniowa', kind: 'slider', default: 0, min: 0, max: 40, step: 10, format: (v) => fmtInt(v) },
    { id: 'doba', label: 'Amplituda dobowa', kind: 'slider', default: 0, min: 0, max: 80, step: 10, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const y = drawSeries(env), slope = P(env, 'nachylenie'), weekly = P(env, 'tydzien'), daily = P(env, 'doba');
    return { y, slope, weekly, daily, resid: y.map((v, t) => v - LEVEL - slope * dayOf(t) - weekly * WEEKLY_PATTERN[weekdayOf(t)] - daily * DAILY_PATTERN[hourOf(t)]) };
  },
  view: (m) => {
    const l = leftovers(m);
    return flatScene({
      f: F_TASK, caption: `Reszta = szereg − ${fmtInt(LEVEL)} − Twój trend − Twoje rytmy. Szukaj ustawień, przy których nie ma w niej wzoru.`,
      panels: [{ domain: [-100, 150], ticks: 5, zero: true, title: 'reszta [sesje/h]', lines: [{ key: 'reszta', values: m.resid, color: 'neutral', width: 1.5 }] }],
      labels: (g) => [{ key: 'stan', pos: [g.x0 + 0.3, g.top(0) - 0.4, 0.2], text: `o ${PEAK_H}:00 ${fmtSigned(l.evening, 1)} · sobota ${fmtSigned(l.saturday, 1)} · nachylenie ${fmtSigned(l.slope, 2)} na dzień`, anchor: 'left', style: 'muted' }],
    });
  },
};
const manip: ManipulationTask = {
  kind: 'manipulacja', id: '10.1-z2', title: 'Złóż szereg',
  prompt: `Na scenie: reszta po odjęciu od szeregu poziomu ${fmtInt(LEVEL)} oraz trendu i rytmów z Twoich suwaków. Ustaw nachylenie trendu, amplitudę tygodniową i dobową tak, żeby w reszcie nie został żaden wzór.`,
  demo: manipDemo,
  check: (state) => {
    const m = state as M, l = leftovers(m), ok = m.slope === SLOPE && m.weekly === WEEKLY_AMP && m.daily === DAILY_AMP;
    if (ok) return { ok, status: `W reszcie nie został żaden wzór: o ${PEAK_H}:00 średnio ${fmtSigned(l.evening, 1)}, sobota ${fmtSigned(l.saturday, 1)}, nachylenie ${fmtSigned(l.slope, 2)} na dzień — to już tylko szum (odchylenie reszty ${fmtFixed(l.sd, 1)}).` };
    return { ok, status: `W reszcie zostało: rytm dobowy (o ${PEAK_H}:00 średnio ${fmtSigned(l.evening, 1)}), rytm tygodniowy (sobota ${fmtSigned(l.saturday, 1)}), nachylenie ${fmtSigned(l.slope, 2)} na dzień; odchylenie reszty ${fmtFixed(l.sd, 1)}.` };
  },
  hints: ['Zacznij od największego składnika — doby.', `Gdy reszta o ${PEAK_H}:00 jest blisko zera, przejdź do weekendu.`, 'Na koniec trend: ile sesji na godzinę przybywa z każdym dniem.'],
  explanation: `Prawda generatora: nachylenie ${fmtInt(SLOPE)}, amplituda tygodniowa ${fmtInt(WEEKLY_AMP)}, dobowa ${fmtInt(DAILY_AMP)}. Przy tych ustawieniach w reszcie zostaje sam szum.`,
  samples: { correct: { nachylenie: SLOPE, tydzien: WEEKLY_AMP, doba: DAILY_AMP }, wrong: { nachylenie: SLOPE, tydzien: WEEKLY_AMP, doba: DAILY_AMP - 10 } },
};

// ───────────── kolejność ─────────────

const order: OrderTask = {
  kind: 'kolejnosc', id: '10.1-z3', title: 'Kroki rozkładu',
  prompt: 'Ułóż kroki rozkładu szeregu godzinowego na trend, dwa rytmy i resztę.',
  items: [
    { id: 'okres', text: `Wybierz okres: tydzień = ${fmtInt(WEEK_H)} godzin.`, why: 'Okno musi znieść oba rytmy naraz.' },
    { id: 'trend', text: 'Trend = wyśrodkowana średnia krocząca z okresu.', why: 'Najpierw to, co najwolniejsze; okno usuwa rytmy.' },
    { id: 'odchylenie', text: 'Odchylenie = szereg − trend.', why: 'Rytmy mierzymy względem trendu.' },
    { id: 'dobowy', text: 'Rytm dobowy = średnie odchylenia po godzinie doby, wyśrodkowane.', why: 'Największy rytm; każda godzina występuje we wszystkich dniach tygodnia po równo.' },
    { id: 'tygodniowy', text: 'Rytm tygodniowy = średnie (odchylenie − rytm dobowy) po dniu tygodnia, wyśrodkowane.', why: 'Po odjęciu doby średnia z dnia mówi tylko o dniu tygodnia.' },
    { id: 'reszta', text: 'Reszta = szereg − trend − rytmy.', why: 'To, czego nie wyjaśnia żaden składnik.' },
    { id: 'kontrola', text: 'Sprawdź, że w reszcie nie ma wzoru i że składniki sumują się do szeregu.', why: 'Kontrola, że rozkład niczego nie przeoczył.' },
  ],
  hints: ['Najpierw to, co najwolniejsze.', 'Rytmy mierzymy względem trendu, a tygodniowy po odjęciu dobowego.', 'Okres → trend → odchylenie → rytm dobowy → rytm tygodniowy → reszta → kontrola.'],
  explanation: 'Każdy krok korzysta z poprzedniego: okno wymaga okresu, odchylenie wymaga trendu, rytm tygodniowy liczymy z tego, co zostało po dobowym, reszta jest tym, co zostało na końcu.',
  samples: { correct: ['okres', 'trend', 'odchylenie', 'dobowy', 'tygodniowy', 'reszta', 'kontrola'], wrong: ['trend', 'okres', 'odchylenie', 'dobowy', 'tygodniowy', 'reszta', 'kontrola'] },
};

// ───────────── wybór: rekord ─────────────

export const RECORD = 215;
const rT = r1(TRUTH.trend[CUT_TRUTH]), rW = r1(TRUTH.weekly[CUT_TRUTH]), rD = r1(TRUTH.daily[CUT_TRUTH]), rE = r1(rT + rW + rD);
const choice: ChoiceTask = {
  kind: 'wybor', id: '10.1-z4', title: 'Rekord w sobotę wieczorem',
  prompt: `Inne losowanie tego samego generatora: w sobotę dnia ${Math.floor(CUT_TRUTH / DAY_H)} o ${PEAK_H}:00 było ${fmtInt(RECORD)} sesji na godzinę — najwięcej w całym okresie. Składniki z generatora (prawda) dla tej godziny: trend ${fmtFixed(rT, 1)}, rytm tygodniowy soboty ${fmtSigned(rW, 1)}, rytm dobowy o ${PEAK_H}:00 ${fmtSigned(rD, 1)}. (Rozkład z kroków nie poda tu trendu: to ostatnie ${fmtFixed(WEEK_H / 2 / DAY_H, 1)} dnia). Co znaczy ten rekord?`,
  options: [
    { id: 'zwykla', text: `To zwykła sobota wieczorem: ${fmtFixed(rT, 1)} + ${fmtFixed(rW, 1)} + ${fmtFixed(rD, 1)} = ${fmtFixed(rE, 1)}, reszta prawie zero.`, correct: true, why: 'Rekord wypada tam, gdzie spotykają się trend pod koniec okresu, weekend i wieczorny szczyt. Część przewidywalna wyjaśnia go w całości.' },
    { id: 'zainteresowanie', text: 'Nagły wzrost zainteresowania Stacją.', correct: false, why: `Kusi, bo to rekord. Ale zanim nazwiesz coś nagłym wzrostem, odejmij to, czego się spodziewasz w sobotę o ${PEAK_H}:00 przy tym trendzie.` },
    { id: 'wdrozenie', text: 'Skutek wdrożenia z tego tygodnia.', correct: false, why: 'Kusi, bo wysoka liczba przyszła niedawno. Ale wdrożenie zostawiłoby skok w trendzie albo dużą resztę; sprawdź, ile zostaje po odjęciu składników.' },
    { id: 'szum', text: 'Szum — trzeba odrzucić jako wartość odstającą.', correct: false, why: 'Kusi, bo wartość jest skrajna. Ale odstająca jest wartość z dużą resztą, a nie po prostu wysoka; policz resztę.' },
  ],
  hints: ['Policz część przewidywalną, czyli składniki z generatora: trend + oba rytmy.', `${fmtFixed(rT, 1)} + ${fmtFixed(rW, 1)} + ${fmtFixed(rD, 1)}.`, `reszta = ${fmtInt(RECORD)} − ${fmtFixed(rE, 1)} = ${fmtFixed(RECORD - rE, 1)}`],
  explanation: `Część przewidywalna to ${fmtFixed(rE, 1)}, więc reszta wynosi ${fmtFixed(RECORD - rE, 1)}: nic niezwykłego. Rekordy w szeregu z trendem i rytmami pojawiają się same, gdy składniki się nałożą.`,
  samples: { correct: ['zwykla'], wrong: ['zainteresowanie'] },
};

// ───────────── znajdź błąd ─────────────

const findError: FindErrorTask = {
  kind: 'znajdz-blad', id: '10.1-z5', title: 'Notatka po rozkładzie',
  prompt: 'Analityk rozłożył szereg liczby sesji i napisał notatkę. Wskaż błędne zdania.',
  context: `Rozkład z tej lekcji: trend z wyśrodkowanego okna tygodnia (${fmtInt(WEEK_H + 1)} godzin, dwie skrajne z wagą ½), rytm dobowy, rytm tygodniowy, reszta.`,
  segments: [
    { id: 's1', text: 'Rytm dobowy wyjaśnia większość falowania, więc porównania dzień do dnia trzeba robić o tej samej godzinie.', isError: false, why: 'Dobrze: przy tak dużym rytmie dobowym porównanie różnych godzin mierzy głównie rytm.' },
    { id: 's2', text: 'Trend w ostatnich trzech dniach, dociągnięty średnią wsteczną, rośnie szybciej — ruch przyspiesza.', isError: true, why: 'Wyśrodkowana średnia nie istnieje na końcu; końcówka z niepełnego okna faluje od rytmu i się spóźnia (pułapka „Końcówka trendu”).' },
    { id: 's3', text: 'W dniu wdrożenia trend spadł o połowę skoku, więc wdrożenie dało połowę efektu.', isError: true, why: 'Okno tygodnia rozmazuje skok na rampę: w dniu wdrożenia trend jest w połowie drogi, a pełny efekt widać dopiero po pół tygodnia (pułapka „Skok w trendzie”).' },
    { id: 's4', text: `Reszta ma odchylenie ok. ${fmtInt(NOISE_SD)} i nie ma wzoru dobowego.`, isError: false, why: 'Dobrze: tak wygląda reszta, gdy rozkład niczego nie przeoczył.' },
  ],
  correctReasoning: 'O świeżym trendzie mówi prognoza z pasem, nie końcówka rozkładu. Wielkość wdrożenia szacuje się metodą punktu zmiany, nie z rampy trendu. Zdania o rytmie dobowym i o reszcie są poprawne.',
  hints: ['Ile godzin „z przyszłości” potrzebuje trend w ostatniej godzinie?', 'Co średnia z tygodnia robi ze skokiem o stałą liczbę sesji?', 'Błędne są zdania o końcówce trendu i o połowie efektu.'],
  explanation: 'Dwa błędy to dwie pułapki lekcji: końcówka trendu z niepełnego okna i skok rozmazany przez okno.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [study, manip, order, choice, findError];
