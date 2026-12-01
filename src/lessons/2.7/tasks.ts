/**
 * Lekcja 2.7 — pięć zadań z rozdz. 4.3 planu, w podanych rodzajach:
 *   1 liczbowe, 2 manipulacja, 3 wybór, 4 znajdź błąd, 5 studium.
 * Klucze i liczby w treściach są liczone funkcjami ze src/stats (bayes, naturalFrequencies, probAtLeastOnce)
 * albo generatorem Stacji — nic nie jest przepisane ręcznie.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { linearScale } from '../../engine/scales';
import type { BlockItem, Demo, LabelItem, LiveFormula, Readout, Task } from '../../engine/types';
import { probAtLeastOnce } from '../../stats/prob';
import { FPR, RATE, REF_RATES, SENS, SESSIONS, STREAM_TASK, Z5, blocksTheory, drawWorld, posterior, stepNo, tally, theory } from './model';
import { BAR, FLAT, alarmow, alarmowDop, barLabels, krotnie, sesji, splitBar } from './scene';

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

// ───────────────────────────── zadanie 1: liczbowe ─────────────────────────────

/** Inne liczby niż w lekcji (plan): problem 2%, czułość 90%, fałszywe alarmy 3%. */
export const Z1 = { rate: 0.02, sens: 0.9, fpr: 0.03, n: 10_000 };
const Z1_T = theory(Z1.rate, Z1.sens, Z1.fpr);
const Z1_NF = blocksTheory(Z1.n, Z1.rate, Z1.sens, Z1.fpr);
const Z1_ANSWER = Z1_T.posterior;

// ───────────────────────────── zadanie 2: manipulacja ─────────────────────────────

/** Cel: tyle alarmów na `of` ma być prawdziwych (4 na 5). */
export const Z2_TARGET = { good: 4, of: 5 };
/** Suwak odsetka fałszywych alarmów: co 0,1 punktu procentowego — odpowiedź jest wtedy jednoznaczna. */
export const Z2_SLIDER = { min: 0.001, max: 0.05, step: 0.001 };
/** Dokładny próg (bez zaokrągleń): odsetek ≤ częstość × czułość × (of − good) / (good × (1 − częstość)). */
export const Z2_THRESHOLD = (RATE * SENS * (Z2_TARGET.of - Z2_TARGET.good)) / (Z2_TARGET.good * (1 - RATE));

/** Wszystkie ustawienia suwaka, rosnąco (liczone na liczbach całkowitych, bez sumowania ułamków). */
export const Z2_SETTINGS: number[] = (() => {
  const out: number[] = [];
  const k0 = Math.round(Z2_SLIDER.min / Z2_SLIDER.step);
  const k1 = Math.round(Z2_SLIDER.max / Z2_SLIDER.step);
  for (let k = k0; k <= k1; k++) out.push(Number((k * Z2_SLIDER.step).toFixed(6)));
  return out;
})();

export interface Z2State {
  fpr: number;
  /** Sesje i alarmy przy bieżącym ustawieniu (do rysowania). */
  problem: Uint8Array;
  alarm: Uint8Array;
  /** Dla KAŻDEGO ustawienia suwaka: prawdziwe alarmy i fałszywe z generatora (ta sama kolejka sesji). */
  tpBySetting: number[];
  fpBySetting: number[];
}

/** Czy przy danych liczbach co najmniej 4 na 5 alarmów są prawdziwe — porównanie na liczbach całkowitych. */
export const z2Enough = (tp: number, fp: number): boolean => tp + fp > 0 && tp * Z2_TARGET.of >= Z2_TARGET.good * (tp + fp);

/** Indeks ustawienia suwaka najbliższego podanej wartości. */
const settingIndex = (fpr: number): number => {
  let best = 0;
  Z2_SETTINGS.forEach((v, k) => {
    if (Math.abs(v - fpr) < Math.abs(Z2_SETTINGS[best] - fpr)) best = k;
  });
  return best;
};

const Z2_ROW = { y0: 5.6, pitch: 0.5, gap: 0.6, label: 0.95 };
const Z2_BAR_Y = -3.4;

function z2Squares(s: Z2State): BlockItem[] {
  const out: BlockItem[] = [];
  const groups: number[][] = [[], []];
  for (let i = 0; i < s.problem.length; i++) if (s.alarm[i]) groups[s.problem[i] ? 0 : 1].push(i);
  groups.forEach((members, g) => {
    const cols = Math.max(1, Math.ceil(Math.sqrt(members.length)));
    members.forEach((i, k) => {
      const col = k % cols;
      const row = Math.floor(k / cols);
      const x = g === 0 ? -Z2_ROW.gap - Z2_ROW.pitch / 2 - (cols - 1 - col) * Z2_ROW.pitch : Z2_ROW.gap + Z2_ROW.pitch / 2 + col * Z2_ROW.pitch;
      out.push({
        key: i,
        pos: [x, Z2_ROW.y0 - row * Z2_ROW.pitch, 0],
        size: Z2_ROW.pitch * 0.8,
        color: g === 0 ? 'orange' : 'blueSoft',
        glow: true,
        tags: g === 0 ? ['alarm-prawdziwy'] : ['alarm-falszywy'],
        info: `sesja ${fmtInt(i + 1)}: ${g === 0 ? 'prawdziwy alarm' : 'fałszywy alarm'}`,
      });
    });
  });
  return out;
}

const z2Demo: Demo<Z2State> = {
  params: [
    {
      id: 'fpr',
      label: 'Odsetek fałszywych alarmów',
      kind: 'slider',
      default: FPR,
      min: Z2_SLIDER.min,
      max: Z2_SLIDER.max,
      step: Z2_SLIDER.step,
      format: (v) => fmtPct(v, 1),
    },
  ],
  intro: `${sesji(SESSIONS)}, problem ma ${fmtPct(RATE)}, czułość ${fmtPct(SENS)}. Suwak zmienia tylko odsetek fałszywych alarmów. Na scenie same sesje z alarmem: z lewej prawdziwe, z prawej fałszywe.`,
  init(env) {
    const fpr = Z2_SETTINGS[settingIndex(num(env.params.fpr, FPR))];
    const tpBySetting: number[] = [];
    const fpBySetting: number[] = [];
    let current: { problem: Uint8Array; alarm: Uint8Array } | null = null;
    for (const v of Z2_SETTINGS) {
      const w = drawWorld(env, { n: SESSIONS, rate: RATE, sens: SENS, fpr: v }, STREAM_TASK);
      const c = tally(w.problem, w.alarms[0]);
      tpBySetting.push(c.tp);
      fpBySetting.push(c.fp);
      if (v === fpr) current = { problem: w.problem, alarm: w.alarms[0] };
    }
    return { fpr, problem: current!.problem, alarm: current!.alarm, tpBySetting, fpBySetting };
  },
  view(s) {
    const c = tally(s.problem, s.alarm);
    const share = posterior(c);
    const x = linearScale([0, 1], [BAR.x0, BAR.x0 + BAR.w]);
    const goal = Z2_TARGET.good / Z2_TARGET.of;
    const labels: LabelItem[] = [
      // nad lampkami pierwszego rzędu (przy + 0,6 podpis wchodził na kwadraty)
      { key: 'g0', pos: [-Z2_ROW.gap, Z2_ROW.y0 + Z2_ROW.label, 0], text: `prawdziwe alarmy: ${fmtInt(c.tp)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['alarm-prawdziwy'] },
      { key: 'g1', pos: [Z2_ROW.gap, Z2_ROW.y0 + Z2_ROW.label, 0], text: `fałszywe alarmy: ${fmtInt(c.fp)}`, style: 'value', color: 'blue', anchor: 'left', tags: ['alarm-falszywy'] },
      ...barLabels('udzial', Z2_BAR_Y, `prawdziwe wśród ${alarmowDop(c.alarms)}`, fmtPct(share, 1), ['alarm']),
      { key: 'cel', pos: [x(goal), Z2_BAR_Y - 0.95, 0], text: `cel: ${fmtInt(Z2_TARGET.good)} na ${fmtInt(Z2_TARGET.of)} = ${fmtPct(goal)}`, style: 'muted', color: 'accent', anchor: 'top', tags: ['cel'] },
    ];
    return {
      camera: { ...FLAT, viewHeight: 15.4 },
      actors: [
        { kind: 'blocks', id: 'alarmy', shape: 'box', items: z2Squares(s) },
        {
          kind: 'blocks',
          id: 'pasek',
          shape: 'box',
          items: splitBar('udzial', Z2_BAR_Y, c.tp, c.fp, 'orange', 'blue', ['alarm-prawdziwy'], ['alarm-falszywy'], `${fmtInt(c.tp)} prawdziwych alarmów`, `${fmtInt(c.fp)} fałszywych alarmów`),
        },
        {
          kind: 'lines',
          id: 'linie',
          series: [
            {
              key: 'cel',
              points: [
                [x(goal), Z2_BAR_Y - 0.65, 0.4],
                [x(goal), Z2_BAR_Y + 0.65, 0.4],
              ],
              color: 'accent',
              width: 3,
              tags: ['cel'],
            },
          ],
        },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Odsetek fałszywych alarmów ${fmtPct(s.fpr, 1)}. Pasek: jaka część alarmów jest prawdziwa; fioletowa kreska — cel.`,
    };
  },
  readouts(s): Readout[] {
    const c = tally(s.problem, s.alarm);
    return [
      { label: 'prawdziwe / fałszywe alarmy', text: `${fmtInt(c.tp)} / ${fmtInt(c.fp)}`, tag: 'alarm' },
      { label: 'prawdziwe wśród wszystkich alarmów', text: fmtPct(posterior(c), 1), value: posterior(c), tag: 'alarm-prawdziwy', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = tally(s.problem, s.alarm);
    const exact = c.healthy * s.fpr;
    return [
      {
        result: { label: 'prawdziwe wśród wszystkich alarmów', value: posterior(c), text: fmtPct(posterior(c), 1), tag: 'alarm-prawdziwy' },
        expr: [
          { label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
          '/',
          '(',
          { label: 'prawdziwe alarmy', value: c.tp, text: fmtInt(c.tp), tag: 'alarm-prawdziwy' },
          '+',
          { label: 'fałszywe alarmy', value: c.fp, text: fmtInt(c.fp), tag: 'alarm-falszywy' },
          ')',
        ],
      },
      {
        result: { label: 'fałszywe alarmy', value: c.fp, text: fmtInt(c.fp), tag: 'alarm-falszywy' },
        expr: [{ label: 'sesje bez problemu', value: c.healthy, text: fmtInt(c.healthy) }, '×', { label: 'odsetek fałszywych alarmów', value: s.fpr, text: fmtNum(s.fpr, 3) }],
        ...(Math.abs(exact - Math.round(exact)) < 1e-9 ? {} : { note: `Dokładnie ${fmtNum(exact, 2)}; sesji nie da się dzielić, więc ${fmtInt(c.fp)}.` }),
      },
    ];
  },
};

/** Stan zadania 2 przy ustawieniu numer k (do sprawdzenia „największy, który jeszcze wystarcza"). */
function z2Check(s: Z2State): { now: boolean; largerOk: number | null; k: number } {
  const k = settingIndex(s.fpr);
  const now = z2Enough(s.tpBySetting[k], s.fpBySetting[k]);
  let largerOk: number | null = null;
  for (let j = k + 1; j < Z2_SETTINGS.length; j++) if (z2Enough(s.tpBySetting[j], s.fpBySetting[j])) largerOk = Z2_SETTINGS[j];
  return { now, largerOk, k };
}

const Z2_NF_TP = blocksTheory(SESSIONS, RATE).truePositives;
const Z2_NF_HEALTHY = blocksTheory(SESSIONS, RATE).healthy;
/** Najwięcej fałszywych alarmów, przy których 4 na 5 są prawdziwe: prawdziwe alarmy × 1 / 4. */
const Z2_MAX_FP = (Z2_NF_TP * (Z2_TARGET.of - Z2_TARGET.good)) / Z2_TARGET.good;
/** Odpowiedź wzorcowa: największe ustawienie suwaka, przy którym zaokrąglona liczba fałszywych nie przekracza progu. */
const Z2_ANSWER = [...Z2_SETTINGS].reverse().find((v) => Math.floor(Z2_NF_HEALTHY * v + 0.5 + 1e-9) <= Z2_MAX_FP)!;
const Z2_NEXT = Z2_SETTINGS[Z2_SETTINGS.indexOf(Z2_ANSWER) + 1];
const z2Fp = (v: number): number => Math.floor(Z2_NF_HEALTHY * v + 0.5 + 1e-9);

// ───────────────────────────── zadanie 3: wybór ─────────────────────────────

const Z3_N = 10_000;
const Z3_SENS = 0.99;
const Z3_FPR = 0.01;
const Z3_BASE = blocksTheory(Z3_N, RATE);
const Z3_A = blocksTheory(Z3_N, RATE, Z3_SENS, FPR);
const Z3_B = blocksTheory(Z3_N, RATE, SENS, Z3_FPR);

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const Z4 = blocksTheory(SESSIONS, RATE);
const Z4_WRONG = SENS * Z4.alarms;
/** Częsty problem do porównania — najwyższa częstość z kroku 7. */
const Z4_HIGH = REF_RATES[REF_RATES.length - 1];

// ───────────────────────────── zadanie 5: studium ─────────────────────────────

const Z5_CHECKS = Z5.zones * Z5.hours;
const Z5_FALSE = Z5_CHECKS * FPR;
const Z5_HOUR = probAtLeastOnce(FPR, Z5.zones);
/** Liczba alarmów w porannym raporcie (etap 4): trochę mniej, niż średnio daje sam szum. */
const Z5_SEEN = Math.round(Z5_FALSE * 0.95);

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '2.7-z1',
    title: 'Inny detektor, inny świat',
    prompt: `Inny detektor problemów z wydajnością łapie **${fmtPct(Z1.sens)}** sesji z prawdziwym problemem i alarmuje przy **${fmtPct(Z1.fpr)}** zdrowych. Problem ma **${fmtPct(Z1.rate)}** sesji.\n\n**Alarm zadzwonił. Jaka jest szansa, że problem jest prawdziwy?** Wpisz ułamek, procent albo dzielenie.`,
    answer: Z1_ANSWER,
    tolerance: 0.005,
    answerText: `${fmtFixed(Z1_ANSWER, 2)} (czyli ${fmtPct(Z1_ANSWER)})`,
    solution: [
      `Wyobraź sobie ${sesji(Z1.n)}. Z problemem: ${fmtInt(Z1.n)} × ${fmtNum(Z1.rate)} = ${fmtInt(Z1_NF.sick)}, bez problemu: ${fmtInt(Z1_NF.healthy)}.`,
      `prawdziwe alarmy = sesje z problemem × czułość = ${fmtInt(Z1_NF.sick)} × ${fmtNum(Z1.sens)} = ${fmtInt(Z1_NF.truePositives)}`,
      `fałszywe alarmy = sesje bez problemu × odsetek fałszywych alarmów = ${fmtInt(Z1_NF.healthy)} × ${fmtNum(Z1.fpr)} = ${fmtInt(Z1_NF.falsePositives)}`,
      `szansa problemu pod warunkiem alarmu = prawdziwe alarmy / wszystkie alarmy = ${fmtInt(Z1_NF.truePositives)} / ${fmtInt(Z1_NF.alarms)} = ${fmtFixed(Z1_NF.posterior, 2)}`,
    ],
    hints: [
      `Nie mnóż procentów w głowie. Wyobraź sobie konkretną liczbę sesji — na przykład ${fmtInt(Z1.n)} — i policz klocki, jak w krokach lekcji.`,
      `Z ${fmtInt(Z1.n)} sesji problem ma ${fmtInt(Z1_NF.sick)}, a ${fmtInt(Z1_NF.healthy)} jest zdrowych. Policz alarmy osobno w każdej grupie, potem zostaw tylko sesje z alarmem.`,
      `prawdziwe alarmy = ${fmtInt(Z1_NF.sick)} × ${fmtNum(Z1.sens)} = ${fmtInt(Z1_NF.truePositives)}. fałszywe alarmy = ${fmtInt(Z1_NF.healthy)} × ${fmtNum(Z1.fpr)} = ${fmtInt(Z1_NF.falsePositives)}. wszystkie alarmy = ${fmtInt(Z1_NF.truePositives)} + ${fmtInt(Z1_NF.falsePositives)} = ${fmtInt(Z1_NF.alarms)}. szansa problemu pod warunkiem alarmu = ${fmtInt(Z1_NF.truePositives)} / ${fmtInt(Z1_NF.alarms)} = ${fmtFixed(Z1_NF.posterior, 3)}, czyli około ${fmtPct(Z1_NF.posterior)}.`,
    ],
    explanation: `Ten detektor ma niższą czułość niż w lekcji (${fmtPct(Z1.sens)} zamiast ${fmtPct(SENS)}), a mimo to jego alarm jest wiarygodniejszy: ${fmtPct(Z1_ANSWER)} zamiast ${fmtPct(theory(RATE).posterior)}. Pomogły dwie rzeczy: problem jest ${fmtInt(Z1.rate / RATE)} razy częstszy, a fałszywych alarmów jest mniej (${fmtPct(Z1.fpr)} zamiast ${fmtPct(FPR)}). Wiarygodność alarmu zależy od całego świata, nie od samej czułości.`,
    samples: { correct: fmtFixed(Z1_ANSWER, 2), wrong: `${fmtInt(Z1.sens * 100)}%` },
  },
  {
    kind: 'manipulacja',
    id: '2.7-z2',
    title: 'Ile fałszywych alarmów wolno',
    prompt: `Detektor z lekcji: problem ma ${fmtPct(RATE)} sesji, czułość ${fmtPct(SENS)}. Zespół chce, żeby **co najmniej ${fmtInt(Z2_TARGET.good)} na ${fmtInt(Z2_TARGET.of)} alarmów były prawdziwe**. Zbijanie fałszywych alarmów kosztuje, więc nie chcesz robić tego bardziej, niż trzeba.\n\n**Znajdź największy odsetek fałszywych alarmów, przy którym warunek jest jeszcze spełniony.** Suwak zmienia odsetek co ${fmtNum(Z2_SLIDER.step * 100, 1)} punktu procentowego.`,
    demo: z2Demo,
    hints: [
      `Zacznij od ${fmtPct(FPR)} i zmniejszaj odsetek. Patrz na pasek: kiedy pomarańczowa część przekroczy fioletową kreskę? Potem sprawdź, czy o stopień wyżej warunek dalej działa.`,
      `Alarmów prawdziwych jest zawsze ${fmtInt(Z2_NF_TP)} — suwak ich nie zmienia. Żeby ${fmtInt(Z2_TARGET.good)} na ${fmtInt(Z2_TARGET.of)} alarmów było prawdziwych, na każde ${fmtInt(Z2_TARGET.good)} prawdziwe może przypadać najwyżej ${fmtInt(Z2_TARGET.of - Z2_TARGET.good)} fałszywy. Ile to fałszywych przy ${fmtInt(Z2_NF_TP)} prawdziwych?`,
      `fałszywe alarmy ≤ prawdziwe alarmy / ${fmtInt(Z2_TARGET.good)} = ${fmtInt(Z2_NF_TP)} / ${fmtInt(Z2_TARGET.good)} = ${fmtNum(Z2_MAX_FP, 2)}, czyli najwyżej ${fmtInt(Math.floor(Z2_MAX_FP))}. fałszywe alarmy = sesje bez problemu × odsetek = ${fmtInt(Z2_NF_HEALTHY)} × odsetek. Przy ${fmtPct(Z2_ANSWER, 1)}: ${fmtInt(Z2_NF_HEALTHY)} × ${fmtNum(Z2_ANSWER, 3)} = ${fmtNum(Z2_NF_HEALTHY * Z2_ANSWER, 2)}, czyli ${fmtInt(z2Fp(Z2_ANSWER))} — dobrze (${fmtInt(Z2_NF_TP)} / ${fmtInt(Z2_NF_TP + z2Fp(Z2_ANSWER))} = ${fmtPct(Z2_NF_TP / (Z2_NF_TP + z2Fp(Z2_ANSWER)), 1)}). Przy ${fmtPct(Z2_NEXT, 1)}: ${fmtInt(Z2_NF_HEALTHY)} × ${fmtNum(Z2_NEXT, 3)} = ${fmtNum(Z2_NF_HEALTHY * Z2_NEXT, 2)}, czyli ${fmtInt(z2Fp(Z2_NEXT))} — za dużo (${fmtInt(Z2_NF_TP)} / ${fmtInt(Z2_NF_TP + z2Fp(Z2_NEXT))} = ${fmtPct(Z2_NF_TP / (Z2_NF_TP + z2Fp(Z2_NEXT)), 1)}). Odpowiedź: ${fmtPct(Z2_ANSWER, 1)}.`,
    ],
    explanation: `Przy rzadkim problemie odsetek fałszywych alarmów trzeba zbić z ${fmtPct(FPR)} do ${fmtPct(Z2_ANSWER, 1)} — ${fmtInt(Math.round(FPR / Z2_ANSWER))} razy — żeby ${fmtInt(Z2_TARGET.good)} na ${fmtInt(Z2_TARGET.of)} alarmów były prawdziwe. Rachunek bez zaokrągleń do całych sesji daje próg: odsetek ≤ częstość problemu × czułość / (${fmtInt(Z2_TARGET.good)} × (1 − częstość problemu)) = ${fmtNum(RATE, 3)} × ${fmtNum(SENS, 3)} / (${fmtInt(Z2_TARGET.good)} × ${fmtNum(1 - RATE, 3)}) = ${fmtNum(RATE * SENS, 4)} / ${fmtNum(Z2_TARGET.good * (1 - RATE), 2)} = ${fmtFixed(Z2_THRESHOLD, 4)}, czyli ${fmtPct(Z2_THRESHOLD, 2)}. Na suwaku co ${fmtNum(Z2_SLIDER.step * 100, 1)} punktu procentowego największa wartość poniżej progu to ${fmtPct(Z2_ANSWER, 1)}.`,
    check(state) {
      const s = state as Z2State;
      const { now, largerOk, k } = z2Check(s);
      const tp = s.tpBySetting[k];
      const fp = s.fpBySetting[k];
      const all = tp + fp;
      const head = `Przy ${fmtPct(s.fpr, 1)} fałszywych alarmów: **${fmtInt(tp)} prawdziwych na ${alarmow(all)}**, czyli ${fmtPct(posterior({ tp, alarms: all }), 1)}`;
      if (!now) {
        return {
          ok: false,
          status: `${head} — za mało, potrzeba co najmniej ${fmtInt(Z2_TARGET.good)} na ${fmtInt(Z2_TARGET.of)} (${fmtPct(Z2_TARGET.good / Z2_TARGET.of)}). ${largerOk === null ? 'Zmniejsz odsetek fałszywych alarmów.' : 'Przy większym odsetku warunek już był spełniony — szukaj tam.'}`,
        };
      }
      if (largerOk !== null) {
        return { ok: false, status: `${head}. Warunek jest spełniony, ale za dużym kosztem: przy większym odsetku fałszywych alarmów też by wystarczyło. Przesuń suwak wyżej.` };
      }
      return { ok: true, status: `${head}. To największy odsetek na suwaku, przy którym co najmniej ${fmtInt(Z2_TARGET.good)} na ${fmtInt(Z2_TARGET.of)} alarmów są prawdziwe.` };
    },
    samples: { correct: { fpr: Z2_ANSWER }, wrong: { fpr: Z2_SETTINGS[0] } },
  },
  {
    kind: 'wybor',
    id: '2.7-z3',
    title: 'Co bardziej pomoże',
    prompt: `Detektor z lekcji (problem ${fmtPct(RATE)}, czułość ${fmtPct(SENS)}, fałszywe alarmy ${fmtPct(FPR)}): prawdziwych jest tylko ${fmtPct(Z3_BASE.posterior)} jego alarmów. Masz budżet na jedną poprawkę.\n\n**Która bardziej podniesie szansę, że alarm oznacza prawdziwy problem?**`,
    options: [
      {
        id: 'czulosc',
        text: `Podnieść czułość z ${fmtPct(SENS)} do ${fmtPct(Z3_SENS)}.`,
        correct: false,
        why: `Kusi, bo detektor przestanie przeoczać problemy i „${fmtPct(Z3_SENS)} skuteczności” brzmi świetnie. Ale czułość działa tylko na ${fmtInt(Z3_A.sick)} chorych z ${fmtInt(Z3_N)} sesji: prawdziwych alarmów przybywa z ${fmtInt(Z3_BASE.truePositives)} do ${fmtInt(Z3_A.truePositives)}, a fałszywych dalej jest ${fmtInt(Z3_A.falsePositives)}. Wynik: ${fmtInt(Z3_A.truePositives)} / ${fmtInt(Z3_A.alarms)} = ${fmtPct(Z3_A.posterior, 1)} zamiast ${fmtPct(Z3_BASE.posterior, 1)}.`,
      },
      {
        id: 'falszywe',
        text: `Zbić fałszywe alarmy z ${fmtPct(FPR)} do ${fmtPct(Z3_FPR)}.`,
        correct: true,
        why: `Ta poprawka działa na ${fmtInt(Z3_B.healthy)} zdrowych sesji: fałszywych alarmów ubywa z ${fmtInt(Z3_BASE.falsePositives)} do ${fmtInt(Z3_B.falsePositives)}. Wynik: ${fmtInt(Z3_B.truePositives)} / ${fmtInt(Z3_B.alarms)} = ${fmtPct(Z3_B.posterior, 1)} — ${krotnie(Z3_B.posterior / Z3_BASE.posterior)} więcej niż przed poprawką.`,
      },
      {
        id: 'tak-samo',
        text: `Obie tak samo — każda zmienia detektor o ${fmtCount((Z3_SENS - SENS) * 100, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}.`,
        correct: false,
        why: `Kusi, bo różnica w punktach procentowych jest taka sama. Ale te punkty liczą się od różnych grup: ${fmtCount((Z3_SENS - SENS) * 100, 'punkt', 'punkty', 'punktów')} czułości dotyczą ${fmtInt(Z3_A.sick)} chorych sesji (+${fmtCount(Z3_A.truePositives - Z3_BASE.truePositives, 'prawdziwy alarm', 'prawdziwe alarmy', 'prawdziwych alarmów')}), a ${fmtCount((FPR - Z3_FPR) * 100, 'punkt', 'punkty', 'punktów')} fałszywych alarmów — ${fmtInt(Z3_B.healthy)} zdrowych (−${fmtInt(Z3_BASE.falsePositives - Z3_B.falsePositives)} fałszywych). Do tego ${fmtPct(FPR)} → ${fmtPct(Z3_FPR)} to spadek ${krotnie(FPR / Z3_FPR, 1)}.`,
      },
      {
        id: 'zadna',
        text: `Żadna wyraźnie — przy problemie w ${fmtPct(RATE)} sesji alarm zawsze będzie mało wiarygodny.`,
        correct: false,
        why: `Kusi, bo lekcja pokazała, że rzadki problem psuje wiarygodność alarmu. Ale to dotyczy detektora z dużą liczbą fałszywych alarmów. Po zbiciu ich do ${fmtPct(Z3_FPR)} prawdziwych jest ${fmtPct(Z3_B.posterior)} alarmów — mniej więcej jeden na ${fmtInt(Math.round(1 / Z3_B.posterior))}, a nie jeden na ${fmtInt(Math.round(1 / Z3_BASE.posterior))}.`,
      },
    ],
    hints: [
      `Policz obie wersje na ${fmtInt(Z3_N)} sesjach, tak jak klocki w lekcji. Zacznij od tego, ile jest sesji chorych, a ile zdrowych.`,
      `Chorych jest ${fmtInt(Z3_BASE.sick)}, zdrowych ${fmtInt(Z3_BASE.healthy)}. Czułość zmienia liczbę prawdziwych alarmów, odsetek fałszywych — liczbę fałszywych. Która grupa jest większa?`,
      `Teraz: ${fmtInt(Z3_BASE.truePositives)} prawdziwych, ${fmtInt(Z3_BASE.falsePositives)} fałszywych, ${fmtInt(Z3_BASE.truePositives)} / ${fmtInt(Z3_BASE.alarms)} = ${fmtPct(Z3_BASE.posterior, 1)}. Czułość ${fmtPct(Z3_SENS)}: ${fmtInt(Z3_BASE.sick)} × ${fmtNum(Z3_SENS)} = ${fmtInt(Z3_A.truePositives)} prawdziwych, fałszywych dalej ${fmtInt(Z3_A.falsePositives)}, ${fmtInt(Z3_A.truePositives)} / ${fmtInt(Z3_A.alarms)} = ${fmtPct(Z3_A.posterior, 1)}. Fałszywe ${fmtPct(Z3_FPR)}: ${fmtInt(Z3_B.healthy)} × ${fmtNum(Z3_FPR)} = ${fmtInt(Z3_B.falsePositives)} fałszywych, prawdziwych ${fmtInt(Z3_B.truePositives)}, ${fmtInt(Z3_B.truePositives)} / ${fmtInt(Z3_B.alarms)} = ${fmtPct(Z3_B.posterior, 1)}. Wygrywa zbicie fałszywych alarmów.`,
    ],
    explanation: `Przy rzadkim problemie alarmy psują się przez fałszywe alarmy z ogromnej grupy zdrowych sesji. Dlatego najwięcej daje poprawka, która działa na tę grupę: ${fmtPct(Z3_B.posterior, 1)} zamiast ${fmtPct(Z3_BASE.posterior, 1)}, podczas gdy wyższa czułość daje ${fmtPct(Z3_A.posterior, 1)}. Czułość jest ważna z innego powodu — mniej przeoczonych problemów — ale wiarygodności alarmu prawie nie zmienia.`,
    samples: { correct: ['falszywe'], wrong: ['czulosc'] },
  },
  {
    kind: 'znajdz-blad',
    id: '2.7-z4',
    title: `${fmtPct(SENS)} skuteczności`,
    prompt: 'Analityk napisał poniższy wniosek. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Detektor problemów z wydajnością łapie ${fmtPct(SENS)} sesji z prawdziwym problemem i alarmuje przy ${fmtPct(FPR)} zdrowych. Problem ma ${fmtPct(RATE)} sesji. Wczoraj było ${sesji(SESSIONS)}.`,
    segments: [
      { id: 's1', text: `Wczoraj detektor zadzwonił ${fmtInt(Z4.alarms)} razy.`, isError: false, why: `To zgadza się z danymi: ${fmtInt(Z4.truePositives)} prawdziwych alarmów + ${fmtInt(Z4.falsePositives)} fałszywych = ${fmtInt(Z4.alarms)}.` },
      {
        id: 's2',
        text: `Detektor ma ${fmtPct(SENS)} skuteczności, więc ${fmtPct(SENS)} alarmów to prawdziwe problemy`,
        isError: true,
        why: `„${fmtPct(SENS)} skuteczności” to czułość: szansa alarmu *pod warunkiem* problemu. Wniosek dotyczy odwrotnego warunku — szansy problemu pod warunkiem alarmu. To dwie różne liczby: ${fmtPct(SENS)} i ${fmtPct(Z4.posterior)}.`,
      },
      {
        id: 's3',
        text: `— czyli około ${fmtInt(Z4_WRONG)} z tych ${fmtInt(Z4.alarms)} sesji naprawdę ma problem.`,
        isError: true,
        why: `Ta liczba wynika z błędu wyżej. Na dodatek jest niemożliwa: przy ${fmtPct(RATE)} z ${fmtInt(SESSIONS)} problem ma tylko ${fmtInt(Z4.sick)} sesji, więc prawdziwych alarmów może być najwyżej ${fmtInt(Z4.sick)}. Było ich ${fmtInt(Z4.truePositives)}.`,
      },
      {
        id: 's4',
        text: 'Częstość problemu nie ma tu znaczenia, bo o wyniku decyduje jakość detektora.',
        isError: true,
        why: `Ma ogromne znaczenie. Ten sam detektor przy problemie w ${fmtPct(RATE)} sesji daje ${fmtPct(theory(RATE).posterior)} prawdziwych alarmów, a przy problemie w ${fmtPct(Z4_HIGH)} sesji — ${fmtPct(theory(Z4_HIGH).posterior)}. To ignorowanie częstości bazowej.`,
      },
      { id: 's5', text: 'Zanim rozdzielę zgłoszenia, sprawdzę ręcznie kilka alarmów.', isError: false, why: 'To rozsądny krok: ręczne sprawdzenie próbki alarmów pokaże, ile z nich jest prawdziwych.' },
    ],
    correctReasoning: `Na ${fmtInt(SESSIONS)} sesji problem ma ${fmtInt(Z4.sick)}; prawdziwy alarm dostaje ${fmtPct(SENS)} z nich, czyli ${fmtInt(Z4.truePositives)}. Zdrowych jest ${fmtInt(Z4.healthy)}; fałszywy alarm dostaje ${fmtPct(FPR)} z nich, czyli ${fmtInt(Z4.falsePositives)}. Wszystkich alarmów jest ${fmtInt(Z4.alarms)}, prawdziwych ${fmtInt(Z4.truePositives)}: szansa problemu pod warunkiem alarmu = ${fmtInt(Z4.truePositives)} / ${fmtInt(Z4.alarms)} ≈ ${fmtPct(Z4.posterior)}. Mniej więcej jeden alarm na ${fmtInt(Math.round(Z4.alarms / Z4.truePositives))} jest prawdziwy.`,
    hints: [
      'Dane i liczba alarmów są w porządku. Szukaj miejsc, w których jedna szansa zostaje zamieniona na inną albo coś zostaje pominięte.',
      `Sprawdź, czy liczba sesji z problemem w trzecim fragmencie w ogóle mieści się w tym, ile sesji ma problem (${fmtPct(RATE)} z ${fmtInt(SESSIONS)}). I czy częstość problemu naprawdę nie wpływa na wynik.`,
      `Błędne są fragmenty drugi, trzeci i czwarty. Drugi odwraca warunek: ${fmtPct(SENS)} to szansa alarmu pod warunkiem problemu. Trzeci podaje ${fmtInt(Z4_WRONG)} sesji z problemem, a problem ma tylko ${fmtInt(Z4.sick)}. Czwarty pomija częstość bazową. Poprawnie: ${fmtInt(Z4.truePositives)} / ${fmtInt(Z4.alarms)} ≈ ${fmtPct(Z4.posterior)}.`,
    ],
    explanation: 'Dwa błędy z pułapek tej lekcji naraz: odwrócenie warunku (czułość wzięta za szansę problemu przy alarmie) i ignorowanie częstości bazowej. Szybki test zdrowego rozsądku: liczba „prawdziwych problemów” nie może przekroczyć liczby wszystkich sesji z problemem.',
    samples: { correct: ['s2', 's3', 's4'], wrong: ['s2'] },
  },
  {
    kind: 'studium',
    id: '2.7-z5',
    title: 'Doba z detektorem',
    prompt: 'Cztery etapy odblokowują się po kolei. Na końcu poznasz problem, który wróci w lekcji 7.8.',
    intro: `Detektor z lekcji pracuje na serwerach Stacji. Co godzinę sprawdza ${fmtInt(Z5.zones)} stref (każda działająca kopia Holu, Areny i reszty to osobna strefa), i tak przez całą dobę. Przy strefie bez problemu alarmuje w ${fmtPct(FPR)} sprawdzeń, niezależnie od innych sprawdzeń.`,
    stages: [
      {
        kind: 'liczbowe',
        id: '2.7-z5a',
        title: 'Ile sprawdzeń na dobę',
        prompt: `**Ile sprawdzeń wykonuje detektor w ciągu doby?**`,
        answer: Z5_CHECKS,
        tolerance: 0,
        answerText: fmtInt(Z5_CHECKS),
        solution: [`sprawdzenia na dobę = strefy na godzinę × godziny = ${fmtInt(Z5.zones)} × ${fmtInt(Z5.hours)} = ${fmtInt(Z5_CHECKS)}`],
        hints: ['Każda strefa jest sprawdzana raz na godzinę.', `W ciągu godziny jest ${fmtInt(Z5.zones)} sprawdzeń, a doba ma ${fmtInt(Z5.hours)} godziny.`, `${fmtInt(Z5.zones)} × ${fmtInt(Z5.hours)} = ${fmtInt(Z5_CHECKS)}.`],
        explanation: `${fmtInt(Z5_CHECKS)} sprawdzeń dziennie to dużo okazji do pomyłki, nawet jeśli pojedyncza jest rzadka.`,
        samples: { correct: String(Z5_CHECKS), wrong: String(Z5.zones + Z5.hours) },
      },
      {
        kind: 'liczbowe',
        id: '2.7-z5b',
        title: 'Ile fałszywych alarmów na dobę',
        prompt: `Załóż, że przez całą dobę żadna strefa nie ma problemu. **Ilu fałszywych alarmów spodziewasz się w ciągu doby?**`,
        answer: Z5_FALSE,
        tolerance: 0.5,
        answerText: fmtInt(Z5_FALSE),
        solution: [`fałszywe alarmy = sprawdzenia zdrowych stref × odsetek fałszywych alarmów = ${fmtInt(Z5_CHECKS)} × ${fmtNum(FPR)} = ${fmtInt(Z5_FALSE)}`],
        hints: [
          'Gdy wszystkie strefy są zdrowe, każdy alarm jest fałszywy.',
          `Odsetek fałszywych alarmów (${fmtPct(FPR)}) dotyczy każdego sprawdzenia z osobna.`,
          `${fmtInt(Z5_CHECKS)} × ${fmtNum(FPR)} = ${fmtInt(Z5_FALSE)}.`,
        ],
        explanation: `Średnio ${fmtInt(Z5_FALSE)} alarmów na dobę bez żadnego problemu — mniej więcej ${fmtNum(Z5_FALSE / Z5.hours, 1)} na godzinę. To jest tło, na którym trzeba szukać prawdziwych problemów.`,
        samples: { correct: String(Z5_FALSE), wrong: String(Math.round(FPR * 100)) },
      },
      {
        kind: 'liczbowe',
        id: '2.7-z5c',
        title: 'Spokojna godzina',
        prompt: `Nadal wszystkie strefy są zdrowe. **Jaka jest szansa, że w ciągu jednej godziny (${fmtInt(Z5.zones)} sprawdzeń) zadzwoni co najmniej jeden fałszywy alarm?** Wpisz ułamek albo procent.`,
        answer: Z5_HOUR,
        tolerance: 0.005,
        answerText: `${fmtFixed(Z5_HOUR, 2)} (czyli ${fmtPct(Z5_HOUR)})`,
        solution: [
          `szansa ciszy przy jednym sprawdzeniu = 1 − ${fmtNum(FPR)} = ${fmtNum(1 - FPR)}`,
          `szansa, że cisza będzie przy wszystkich ${fmtInt(Z5.zones)} = ${fmtNum(1 - FPR)} do potęgi ${fmtInt(Z5.zones)} = ${fmtFixed(1 - Z5_HOUR, 3)}`,
          `szansa co najmniej jednego alarmu = 1 − ${fmtFixed(1 - Z5_HOUR, 3)} = ${fmtFixed(Z5_HOUR, 3)}`,
        ],
        hints: [
          'Łatwiej policzyć przeciwieństwo: szansę, że w ciągu godziny nie zadzwoni ani jeden alarm.',
          `Cisza przy jednym sprawdzeniu ma szansę ${fmtNum(1 - FPR)}. Sprawdzenia są niezależne, więc cisza przy wszystkich ${fmtInt(Z5.zones)} to ${fmtNum(1 - FPR)} pomnożone przez siebie ${fmtInt(Z5.zones)} razy.`,
          `${fmtNum(1 - FPR)} do potęgi ${fmtInt(Z5.zones)} = ${fmtFixed(1 - Z5_HOUR, 3)}. Szansa co najmniej jednego alarmu = 1 − ${fmtFixed(1 - Z5_HOUR, 3)} = ${fmtFixed(Z5_HOUR, 3)}, czyli około ${fmtPct(Z5_HOUR)}.`,
        ],
        explanation: `Godzina bez ani jednego fałszywego alarmu zdarza się tylko w ${fmtPct(1 - Z5_HOUR)} przypadków. Pojedynczy alarm w ciągu godziny niczego jeszcze nie znaczy. Rachunek „co najmniej raz” rozwija lekcja 2.6.`,
        samples: { correct: fmtFixed(Z5_HOUR, 2), wrong: fmtNum(FPR) },
      },
      {
        kind: 'wybor',
        id: '2.7-z5d',
        title: 'Poranny raport',
        prompt: `Rano dostajesz raport: w ciągu doby detektor zgłosił **${fmtInt(Z5_SEEN)} alarmów**, w różnych strefach. **Co z tego wynika?**`,
        options: [
          {
            id: 'szum',
            text: 'Sam ten raport niczego nie dowodzi: tyle alarmów daje detektor nawet wtedy, gdy wszystkie strefy są zdrowe. Trzeba szukać czegoś ponad szum, np. strefy, która alarmuje godzina po godzinie.',
            correct: true,
            why: `Przy samych zdrowych strefach spodziewasz się średnio ${fmtInt(Z5_FALSE)} fałszywych alarmów na dobę, a raport ma ${fmtInt(Z5_SEEN)}. Prawdziwy problem zdradza się inaczej: powtarzającym się alarmem w tej samej strefie (to jak drugi niezależny alarm z kroku ${fmtInt(stepNo('drugi'))}).`,
          },
          {
            id: 'awaria',
            text: `Coś się dzieje w wielu strefach naraz — ${fmtInt(Z5_SEEN)} alarmów to dużo.`,
            correct: false,
            why: `Kusi, bo ${fmtInt(Z5_SEEN)} brzmi jak dużo. Ale przy ${fmtInt(Z5_CHECKS)} sprawdzeniach i ${fmtPct(FPR)} fałszywych alarmów sam szum daje średnio ${fmtInt(Z5_FALSE)}. Ten raport jest dokładnie tym, czego się spodziewać, gdy nic się nie dzieje.`,
          },
          {
            id: 'czulosc',
            text: `Każdy z tych alarmów oznacza problem z szansą ${fmtPct(SENS)}, więc trzeba sprawdzić wszystkie strefy z alarmem.`,
            correct: false,
            why: `Kusi, bo ${fmtPct(SENS)} to liczba z opisu detektora. Ale to czułość — szansa alarmu pod warunkiem problemu, a nie problemu pod warunkiem alarmu. Gdy problemów nie ma wcale, każdy z ${fmtInt(Z5_SEEN)} alarmów jest fałszywy.`,
          },
          {
            id: 'wiecej-czulosci',
            text: 'Trzeba podnieść czułość detektora, wtedy alarmów będzie mniej.',
            correct: false,
            why: 'Kusi, bo „lepszy detektor” brzmi jak rozwiązanie wszystkiego. Ale czułość dotyczy tylko stref z problemem; liczby fałszywych alarmów nie zmienia. O nich decyduje odsetek fałszywych alarmów i liczba sprawdzeń.',
          },
        ],
        hints: [
          'Porównaj liczbę z raportu z wynikiem etapu 2.',
          `Etap 2 dał ${fmtInt(Z5_FALSE)} fałszywych alarmów na dobę przy samych zdrowych strefach. Czy ${fmtInt(Z5_SEEN)} to dużo więcej?`,
          `${fmtInt(Z5_SEEN)} to mniej niż ${fmtInt(Z5_FALSE)} — tyle daje sam szum. Raport nie odróżnia się od doby bez problemów. Poprawna jest pierwsza odpowiedź.`,
        ],
        explanation: 'Liczba alarmów ma sens tylko na tle tego, ile dałby sam szum.',
        samples: { correct: ['szum'], wrong: ['awaria'] },
      },
    ],
    hints: [
      'Każdy etap ma własne podpowiedzi. Idź po kolei: każdy korzysta z wyniku poprzedniego.',
      `Cały rachunek opiera się na jednej liczbie: ${fmtPct(FPR)} fałszywych alarmów przy każdym z wielu sprawdzeń.`,
      `Odpowiedzi: ${fmtInt(Z5_CHECKS)} sprawdzeń, ${fmtInt(Z5_FALSE)} fałszywych alarmów, ${fmtPct(Z5_HOUR)} szans na alarm w godzinie, raport to szum.`,
    ],
    explanation: `Im więcej sprawdzeń naraz, tym więcej fałszywych alarmów — nawet gdy nic się nie dzieje. Ten sam kłopot ma analityk, który porównuje ${fmtInt(Z5.zones)} stref testem statystycznym z progiem ${fmtNum(FPR)}: średnio ${fmtNum(Z5.zones * FPR, 1)} strefy „świecą” bez powodu. Jak się przed tym bronić, pokazuje lekcja 7.8 (wiele porównań naraz).`,
  },
];
