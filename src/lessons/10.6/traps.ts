// Lekcja 10.6 — pułapki: pamięć szumu a budżet, rozrzut osobno dla każdej godziny, częstość bazowa.
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, FormulaTerm, Readout, Trap } from '../../engine/types';
import {
  BASE_WEEKS, CUSUM_H, CUSUM_K, H_WEEK, K_BUDGET, K_FINAL, K_OLD, NO_EVENTS, PROBLEMS, SENSITIVITY, SIM_PER_HOUR_MAD, SIM_PER_HOUR_SD,
  SIM_RUNS, TRAP2_WEEKS, cusumArl, expectedShown, roundTo,
} from './model';
import { boardOf, boardScene, initBoard, runBoard, simAction, simReadouts, type Board, type BoardState } from './sandbox';
import { counter, shareScene } from './scene';

const CUS_WEEK = roundTo(H_WEEK / Math.round(cusumArl(0)), 3), E_BUDGET = roundTo(expectedShown(K_BUDGET), 3);
const MEMORY_SHOWN = 0.6;
const promised = (): Readout[] => [
  { label: 'obiecane przez wzór: karta progowa na tydzień', text: fmtFixed(E_BUDGET, 3), value: E_BUDGET },
  { label: 'obiecane przez wzór: karta CUSUM na tydzień', text: fmtFixed(CUS_WEEK, 3), value: CUS_WEEK },
];
const SIM_LABEL = `${fmtInt(SIM_RUNS)} tygodni bez zmian`;

// ───────────── 1. pamięć szumu ─────────────
const memFixed: Partial<Board> = { spread: 'sd', mode: 'sezonowe', k: K_BUDGET, ck: CUSUM_K, ch: CUSUM_H, baseWeeks: BASE_WEEKS, ev: NO_EVENTS };
const memDemo: Demo<BoardState> = {
  params: [{ id: 'pamiec', label: 'pamięć szumu (korelacja sąsiednich godzin)', kind: 'slider', default: 0, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) }],
  init: (env) => initBoard(env, boardOf(env, memFixed)),
  view: (s, env) => boardScene(s, boardOf(env, memFixed), 'Tydzień bez żadnej zmiany. Na dole: sumy CUSUM.', { flat: true, mini: false }),
  readouts: (s) => [...promised(), ...simReadouts(s)],
  actions: [simAction('bez-zmian', SIM_LABEL, 'sim0', memFixed)],
  intro: `Przesuń „pamięć szumu” i uruchom „${SIM_LABEL}”.`,
};

// ───────────── 2. rozrzut osobno dla każdej godziny ─────────────
const hourFixed = (on: boolean): Partial<Board> => ({ mode: on ? 'osobno' : 'sezonowe', k: K_BUDGET, baseWeeks: TRAP2_WEEKS, memory: 0, ev: NO_EVENTS });
const hourDemo: Demo<BoardState> = {
  params: [
    { id: 'osobno', label: 'rozrzut osobno dla każdej godziny', kind: 'toggle', default: true },
    { id: 'rozrzut', label: 'rozrzut liczony z', kind: 'choice', default: 'sd', options: [{ value: 'sd', label: 'odchylenia' }, { value: 'mad', label: 'MAD' }] },
  ],
  init: (env) => initBoard(env, boardOf(env, hourFixed(env.params.osobno !== false))),
  view: (s, env) => boardScene(s, boardOf(env, hourFixed(env.params.osobno !== false)), `Okres bazowy: ${fmtCount(TRAP2_WEEKS, 'tydzień', 'tygodnie', 'tygodni')}. ${env.params.osobno !== false ? 'Każda godzina doby ma własny rozrzut.' : 'Rozrzut wspólny dla całej doby.'}`, { flat: true, mini: false, cusum: false }),
  readouts: (s, env) => {
    const { a } = runBoard(s, boardOf(env, hourFixed(env.params.osobno !== false)));
    const lo = Math.min(...a.lim.spread), hi = Math.max(...a.lim.spread);
    return [
      promised()[0],
      { label: 'rozrzut z okresu bazowego (ms)', text: hi - lo < 1e-9 ? fmtFixed(lo, 2) : `od ${fmtFixed(lo, 2)} do ${fmtFixed(hi, 2)}` },
      ...simReadouts(s),
    ];
  },
  actions: [simAction('bez-zmian', SIM_LABEL, 'sim0', (env) => hourFixed(env.params.osobno !== false))],
  intro: `Uruchom „${SIM_LABEL}” z przełącznikiem włączonym i wyłączonym; porównaj z obiecanym ${fmtFixed(E_BUDGET, 3)}.`,
};

// ───────────── 3. częstość bazowa ─────────────
const T = (label: string, value: number, d: number, pct = false): FormulaTerm => ({ label, value: roundTo(value, pct ? d + 2 : d), text: pct ? fmtPct(value, d) : fmtFixed(value, d) });
function shares(problems: number, k: number): { tru: number; fal: number; all: number; share: number } {
  const tru = roundTo(problems * SENSITIVITY, 4), fal = roundTo(expectedShown(k), 4), all = roundTo(tru + fal, 4);
  return { tru, fal, all, share: tru / all };
}
const paramsOf = (env: { params: Record<string, unknown> }): { p: number; k: number } => ({
  p: Math.min(2, Math.max(0.1, Number(env.params.problemy ?? PROBLEMS))), k: Math.min(4, Math.max(2, Number(env.params.k ?? K_OLD))),
});
const baseDemo: Demo<Record<string, never>> = {
  params: [
    { id: 'problemy', label: 'prawdziwe problemy na tydzień', kind: 'slider', default: PROBLEMS, min: 0.1, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'k', label: 'próg k', kind: 'slider', default: K_OLD, min: 2, max: 4, step: 0.1, format: (v) => fmtFixed(v, 1) },
  ],
  init: () => ({}),
  view: (_s, env) => {
    const { p, k } = paramsOf(env), x = shares(p, k);
    return shareScene(x.tru, x.fal, counter([['prawdziwe alarmy na tydzień', fmtFixed(x.tru, 4)], ['fałszywe alarmy na tydzień', fmtFixed(x.fal, 4)], ['odsetek prawdziwych', fmtPct(x.share, 1), true]], 'Alarmy w tygodniu'),
      `Karta łapie ${fmtPct(SENSITIVITY)} prawdziwych problemów. Słupki: alarmy oczekiwane na tydzień.`);
  },
  formulas: (_s, env) => {
    const { p, k } = paramsOf(env), x = shares(p, k);
    return [
      { result: T('prawdziwe alarmy na tydzień', x.tru, 4), expr: [T('problemy na tydzień', p, 1), '×', T('czułość', SENSITIVITY, 1)] },
      { result: T('wszystkie alarmy na tydzień', x.all, 4), expr: [T('prawdziwe', x.tru, 4), '+', T('fałszywe', x.fal, 4)] },
      { result: T('odsetek prawdziwych', x.share, 1, true), expr: [T('prawdziwe', x.tru, 4), '/', T('wszystkie', x.all, 4)] },
    ];
  },
  intro: 'Zmieniaj próg i częstość prawdziwych problemów. Patrz na odsetek prawdziwych wśród wszystkich alarmów.',
};
const S2 = shares(PROBLEMS, K_OLD), S3 = shares(PROBLEMS, K_FINAL);

export const traps: Trap[] = [
  {
    id: 'pamiec', title: 'Wzór na budżet przy szumie z pamięcią',
    claim: '„Rachunek na jeden fałszywy alarm tygodniowo działa zawsze.”',
    body: `Kusi, bo wzór był prosty. Ale wzór zakłada, że godziny są niezależne. Gdy szum ma pamięć (sąsiednie godziny są do siebie podobne, lekcja 10.2), karta progowa daje średnio mniej więcej tyle samo alarmów, tylko w seriach, kilka godzin z rzędu: rośnie wariancja ich liczby. Karta CUSUM, która sumuje odchylenia, myli wspólną falę z przesunięciem: przy korelacji sąsiednich godzin ${fmtNum(MEMORY_SHOWN)} daje wielokrotnie więcej fałszywych alarmów niż obiecane ${fmtFixed(CUS_WEEK, 3)} tygodniowo.\n\nPrzed kartą CUSUM usuń pamięć (progi na resztach modelu autoregresyjnego z lekcji 10.5) albo podnieś próg sumy i sprawdź budżet symulacją.`,
    watch: `Uruchom „${SIM_LABEL}” przy pamięci 0, potem ustaw ${fmtNum(MEMORY_SHOWN)} i uruchom ponownie. Porównaj fałszywe alarmy karty CUSUM i wariancję liczby alarmów karty progowej.`,
    demo: memDemo,
    fix: { lessonId: '10.5', text: 'Model autoregresyjny i reszty' },
  },
  {
    id: 'osobno', title: 'Rozrzut osobno dla każdej godziny',
    claim: `„Progi osobno dla każdej godziny z ${fmtInt(TRAP2_WEEKS)} tygodni to najdokładniejsza wersja.”`,
    body: `Kusi, bo każda godzina dostaje własny rozrzut. Ale z ${fmtInt(TRAP2_WEEKS)} tygodni każda godzina ma tylko ${fmtInt(TRAP2_WEEKS * 7)} wartości, a rozrzut z ${fmtInt(TRAP2_WEEKS * 7)} wartości jest bardzo niepewny. W godzinach, w których przypadkiem wyszedł mały, próg jest za niski, i to one zbierają fałszywe alarmy. Przy k = ${fmtFixed(K_BUDGET, 2)} wychodzi w symulacji ok. ${fmtNum(SIM_PER_HOUR_SD, 1)} alarmu tygodniowo z odchylenia i ok. ${fmtNum(SIM_PER_HOUR_MAD, 1)} z MAD zamiast obiecanego ${fmtNum(1)}.\n\nŚrodek licz osobno dla każdej godziny, a rozrzut wspólny dla całej doby (albo z dłuższego okresu bazowego). Budżet sprawdź symulacją.`,
    watch: `Uruchom „${SIM_LABEL}”, potem wyłącz „rozrzut osobno dla każdej godziny” i powtórz. Spróbuj też MAD.`,
    demo: hourDemo,
    fix: { lessonId: '6.2', text: 'Niepewność oszacowania z małej próby' },
  },
  {
    id: 'pewny-alarm', title: 'Alarm to jeszcze nie problem',
    claim: '„Alarm zadzwonił, więc coś na pewno jest nie tak.”',
    body: `Kusi, bo próg jest „wysoki”. Ale przy rzadkich prawdziwych problemach nawet nieliczne fałszywe alarmy stanowią dużą część wszystkich alarmów: to [[częstość bazowa]] z lekcji 2.7. Przy k = ${fmtNum(K_OLD)}, ${fmtNum(PROBLEMS)} problemu tygodniowo i wykrywaniu ${fmtPct(SENSITIVITY)} prawdziwych odsetek prawdziwych alarmów = ${fmtFixed(S2.tru, 4)} / ${fmtFixed(S2.all, 4)} = ${fmtPct(S2.share, 1)}. Przy k = ${fmtNum(K_FINAL)}: ${fmtFixed(S3.tru, 4)} / ${fmtFixed(S3.all, 4)} = ${fmtPct(S3.share, 1)}.`,
    watch: `Ustaw k = ${fmtNum(K_OLD)}, potem ${fmtNum(K_FINAL)}. Potem zmieniaj liczbę prawdziwych problemów na tydzień.`,
    demo: baseDemo,
    fix: { lessonId: '2.7', text: 'Wzór Bayesa i częstość bazowa' },
  },
];
