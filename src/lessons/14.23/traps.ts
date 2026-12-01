/**
 * Pułapki 14.23: MAPE przy małych wartościach, ocena na kilku dobach, pas „z modelu” bez sprawdzenia pokrycia.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtP, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { C_BAND, C_MULT_MAX, DEFAULT_OPTIONS, EVAL_DAYS, HOURS, LEVEL, METHODS, SESSIONS_PER_DAY, SIX_TRUTH, mape6, worldEval, type MethodId } from './model';
import { summarize, summarizeWindow, type Summary } from './sandbox';
import { barsScene, coverageScene, fmtMae, fmtPctPts } from './scene';
import { Z6_SPD } from './tasks';

/** Najmniejsza liczba dób oceny w pułapce 2 (domyślne ustawienie suwaka). */
export const FEW_DAYS = 3;

const order = (v: Record<MethodId, number>): string => [...METHODS].sort((a, b) => v[a] - v[b]).join(' < ');
const finite = (v: Record<MethodId, number>): Record<MethodId, number> => ({ A: Number.isFinite(v.A) ? v.A : 0, B: Number.isFinite(v.B) ? v.B : 0, C: Number.isFinite(v.C) ? v.C : 0 });
const top = (v: Record<MethodId, number>, floor: number): number => Math.max(floor, ...METHODS.map((m) => v[m])) * 1.15;

// ─── 1. MAPE ───
export function mapeTrapSummary(seedEnv: Parameters<typeof worldEval>[0], spd: number): Summary {
  return summarize(worldEval(seedEnv, { ...DEFAULT_OPTIONS, spd }), EVAL_DAYS, true, HOURS);
}
const mapeDemo: Demo<Record<string, never>> = {
  params: [{ id: 'spd', label: 'sesje na dobę', kind: 'slider', default: SESSIONS_PER_DAY, min: 100, max: 5000, step: 100, scale: 'log', format: (v) => fmtInt(v) }],
  init: () => ({}),
  view: (_d, env) => {
    const s = mapeTrapSummary(env, Number(env.params.spd ?? SESSIONS_PER_DAY));
    const mape = finite(s.values.mape);
    const warn = s.nearZero > 0 ? ` ${fmtCount(s.nearZero, 'godzina', 'godziny', 'godzin')} z prawdą bliską zera${s.zeros > 0 ? `, w tym ${fmtInt(s.zeros)} z zerem (MAPE ich nie liczy)` : ''}.` : ' Brak godzin z prawdą bliską zera.';
    return barsScene([
      { title: 'MAPE (%)', values: mape, text: (v) => fmtPctPts(v), max: top(mape, 10) },
      { title: 'względem naiwnej', values: s.values.rel, text: (v) => fmtFixed(v, 2), max: 1.3 },
    ], 'C', `Kolejność według MAPE: ${order(mape)}; według MAE: ${order(s.values.mae)}.${warn}`);
  },
};

// ─── 2. kilka dób ───
export interface FewDaysState { offset: number }
export const fewDaysSummary = (env: Parameters<typeof worldEval>[0], offset: number, days: number): Summary => summarizeWindow(worldEval(env), offset, offset + days, true, HOURS);
const daysOf = (v: unknown): number => Math.max(FEW_DAYS, Math.min(EVAL_DAYS, Number(v ?? FEW_DAYS)));
const fewDaysDemo: Demo<FewDaysState> = {
  params: [{ id: 'dni', label: 'liczba dób oceny', kind: 'slider', default: FEW_DAYS, min: FEW_DAYS, max: EVAL_DAYS, step: 1, format: (v) => fmtInt(v) }],
  init: () => ({ offset: 0 }),
  view: (d, env) => {
    const n = daysOf(env.params.dni), off = Math.min(d.offset, EVAL_DAYS - n);
    const s = fewDaysSummary(env, off, n), t = s.dm.C;
    const test = t ? `C wobec A: z = ${fmtFixed(t.z, 2)}, p ${t.p < 0.001 ? '' : '= '}${fmtP(t.p)}, ${t.p < 0.05 ? 'mało prawdopodobne, że to przypadek' : 'nie do odróżnienia'}` : 'C wobec A: za mało godzin';
    return barsScene([{ title: `MAE na dobach ${fmtInt(off + 1)}–${fmtInt(off + n)} oceny`, values: s.values.mae, text: (v) => fmtMae(v), max: top(s.values.mae, 1) }], 'C', `Kolejność: ${order(s.values.mae)}. ${test}.`);
  },
  actions: [{
    id: 'powtorz', label: 'Powtórz na innych dobach',
    // eslint-disable-next-line require-yield
    run: function* (d, env) {
      const n = daysOf(env.params.dni), next = d.offset + n;
      return { offset: next > EVAL_DAYS - n ? 0 : next };
    },
  }],
};

// ─── 3. pas ───
export const bandRows = (env: Parameters<typeof worldEval>[0], mult: number) => {
  const s = summarize(worldEval(env, { ...DEFAULT_OPTIONS, cMult: mult }), EVAL_DAYS, true, HOURS);
  return s.cover;
};
const bandDemo: Demo<Record<string, never>> = {
  params: [{ id: 'cMult', label: 'mnożnik pasa C', kind: 'slider', default: C_BAND, min: 0.3, max: C_MULT_MAX, step: 0.05, format: (v) => fmtFixed(v, 2) }],
  init: () => ({}),
  view: (_d, env) => {
    const mult = Number(env.params.cMult ?? C_BAND), rows = bandRows(env, mult), c = rows.C;
    return coverageScene(rows, 'C', `Mnożnik ${fmtFixed(mult, 2)}: pas C obejmuje ${fmtPctPts((100 * c.inside) / c.n)} godzin; prawda nad pasem w ${fmtCountCase(c.above, 'godzinie', 'godzinach')}, pod pasem w ${fmtCountCase(c.below, 'godzinie', 'godzinach')}.`);
  },
};

const ratio = Math.max(...SIX_TRUTH) / Math.min(...SIX_TRUTH);

export const traps: Trap[] = [
  {
    id: 'mape-wygrywa', title: 'Najmniejszy błąd procentowy wygrywa',
    claim: `„Model C ma błąd ${fmtPctPts(mape6('C'))}, B — ${fmtPctPts(mape6('B'))}, więc C jest lepszy.”`,
    body: `Kusi, bo procent wydaje się porównywalny między godzinami i serwerami. Ale MAPE dzieli przez prawdę, więc godzina z ${fmtCount(Math.min(...SIX_TRUTH), 'sesją', 'sesjami', 'sesjami')} waży w nim ${krotnie(ratio)} więcej niż godzina ze ${fmtInt(Math.max(...SIX_TRUTH))}. Wygrywa prognoza, która trafia w nocy, gdzie pomyłka nic nie kosztuje. Przy zerze MAPE w ogóle nie istnieje, a narzędzia po cichu pomijają takie godziny.`,
    watch: `Ustaw „sesje na dobę” na ${fmtInt(Z6_SPD)}. Słupki MAPE wszystkich prognoz rosną, a w podpisie pojawiają się godziny z zerem, których MAPE nie liczy. Zestaw to z MAE i błędem względem naiwnej, które mierzą w sesjach.`,
    demo: mapeDemo,
    fix: { lessonId: '12.8', text: 'uśredniaj wielkość w jednostkach decyzji' },
  },
  {
    id: 'trzy-doby', title: 'Wygrała na trzech dobach',
    claim: '„Oceniliśmy na trzech dobach i B wygrała, wybieramy B.”',
    body: 'Kusi, bo „wygrała”. Ale na kilku dobach kolejność zależy od szczęścia, zwłaszcza między podobnymi prognozami. Do tego sąsiednie doby i godziny mają podobne błędy ([[autokorelacja]]), więc nieprzerwany ciąg dób daje mniej niezależnych porównań, niż się wydaje.',
    watch: `Zostaw „liczba dób oceny” na ${fmtInt(FEW_DAYS)} i klikaj „Powtórz na innych dobach”. Patrz, jak skacze MAE prognoz A i C i co mówi test porównania. Potem zwiększ liczbę dób do ${fmtInt(EVAL_DAYS)}.`,
    demo: fewDaysDemo,
    fix: { lessonId: '10.2', text: 'autokorelacja i mniej niezależnych obserwacji' },
  },
  {
    id: 'pas-z-modelu', title: 'Pas z modelu ma swoje 95%',
    claim: `„Pas wyszedł z modelu, więc ma ${fmtPct(LEVEL)}.”`,
    body: 'Kusi, bo poziom ustawiliśmy w kodzie. Ale pas jest dobry tylko wtedy, gdy model dobrze opisuje szum i nie myli się systematycznie. Za mało niepewności (pas z reszt na danych uczących, pominięta niepewność parametrów, źle opisany rytm) daje pas za wąski, a prognoza przesunięta w jedną stronę daje pas, który pęka z jednej strony. Sprawdza to tylko pokrycie na przyszłości, osobno nad pasem i pod nim.',
    watch: 'Ustaw „mnożnik pasa C” na 1: pas C jest wtedy tak szeroki jak pas B, a pokrycie i tak zostaje wyraźnie poniżej 95%. Pasek „powyżej” pokazuje dlaczego: prognoza C jest przesunięta w dół, więc pas pęka u góry, tam, gdzie autoskalowanie płaci. Do 95% dochodzi dopiero bardzo szeroki pas, pod który prawda prawie nigdy nie spada.',
    demo: bandDemo,
    fix: { lessonId: '6.14', text: 'przedział predykcji' },
  },
];
