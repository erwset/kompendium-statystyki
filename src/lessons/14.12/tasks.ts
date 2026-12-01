/**
 * 14.12 — zadania: zbędne telefony przy AUC 0,9 i 1%, AUC pięciu graczy, AUC potrzebne do precyzji 0,5,
 * zmiana AUC po poprawie jednego wyniku, znajdź błąd w raporcie.
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { rocAuc } from '../../stats/predict';
import {
  AP_LOW, AUC20, AUC_POP, FPR_POP, LEAVERS, PAIRS, PLAYERS, PREV_LOW, RECALL_POP, ROC20, STAYERS, T3_AUC_MIN, T3_TARGET, T4_AUC, T4_FROM, T4_GAINED, T4_TO, T_STEP1, WINS_TOTAL,
  bellsAveragePrecision, bellsCurve, callsAt, fprAtRecall, precisionAt, round, shiftOf, type Bells,
} from './model';
import { ROC_BIG, ROC_SMALL, bellsLeft, callsTable, fr, ft, plotScene, prCurve, uOf } from './scene';

// ── 1. ile zbędnych telefonów ──
const C1 = callsAt(PREV_LOW), C1_RATIO = C1.fp / C1.tp;
const RARE = PREV_LOW / 10, C1_RARE = callsAt(RARE);
const z1: ChoiceTask = {
  kind: 'wybor', id: '14.12-z1', title: `Zbędne telefony przy AUC ${fmtNum(AUC_POP)}`,
  prompt: `Model ma AUC ${fmtNum(AUC_POP)}. Po awarii mamy ${fmtInt(PLAYERS)} graczy, odchodzi ${fmtPct(PREV_LOW)}. Próg łapie połowę odchodzących przy odsetku fałszywych alarmów ${fmtNum(FPR_POP * 100, 1)}%. **Ile mniej więcej telefonów będzie zbędnych na jeden potrzebny?**`,
  options: [
    { id: 'a', text: `około ${fmtNum(0.1)}`, correct: false, why: `Kusi, bo AUC ${fmtNum(AUC_POP)} brzmi jak „${fmtPct(1 - AUC_POP)} błędów”. Ale AUC mówi o kolejności par, a nie o tym, jaka część telefonów trafi.` },
    { id: 'b', text: 'około 1', correct: false, why: 'Kusi, bo próg łapie połowę odchodzących. Ale połowa odchodzących to nie połowa telefonów: fałszywe alarmy liczy się od zostających, których jest dużo więcej.' },
    { id: 'c', text: `około ${fmtInt(Math.round(C1_RATIO))}`, correct: true, why: `Trafione ${fmtInt(C1.leavers)} × ${fmtNum(RECALL_POP)} = ${fmtInt(C1.tp)}, fałszywe alarmy ${fmtInt(C1.stayers)} × ${fmtNum(FPR_POP, 3)} = ${fmtInt(C1.fp)}, więc ${fmtInt(C1.fp)} / ${fmtInt(C1.tp)} = ${fmtFixed(C1_RATIO, 1)}.` },
    { id: 'd', text: `około ${fmtInt(Math.round(C1_RARE.fp / C1_RARE.tp))}`, correct: false, why: `Kusi, bo wychodzi z tego samego rachunku. Ale dla ${fmtPct(RARE, 1)} odchodzących, nie dla ${fmtPct(PREV_LOW)}: odchodzących byłoby ${fmtInt(C1_RARE.leavers)}, a nie ${fmtInt(C1.leavers)}.` },
  ],
  hints: [
    'Policz osobno trafione telefony i fałszywe alarmy.',
    `Odsetek fałszywych alarmów dotyczy zostających: ${fmtInt(C1.stayers)} graczy, a nie wszystkich.`,
    `${fmtInt(C1.leavers)} × ${fmtNum(RECALL_POP)} = ${fmtInt(C1.tp)} trafionych; ${fmtInt(C1.stayers)} × ${fmtNum(FPR_POP, 3)} = ${fmtInt(C1.fp)} fałszywych; ${fmtInt(C1.fp)} / ${fmtInt(C1.tp)} = ${fmtFixed(C1_RATIO, 1)}.`,
  ],
  explanation: `Na jeden potrzebny telefon przypada około ${fmtInt(Math.round(C1_RATIO))} zbędnych: precyzja to tylko ${fr(C1.precision)}. AUC ${fmtNum(AUC_POP)} tego nie widzi, bo liczy fałszywe alarmy jako odsetek zostających, a zostających jest ${fmtInt(C1.stayers / C1.leavers)} razy więcej.`,
  samples: { correct: ['c'], wrong: ['a'] },
};

// ── 2. AUC pięciu graczy ──
const Z2 = [{ n: 'A', s: 0.8, y: 1 }, { n: 'B', s: 0.4, y: 1 }, { n: 'C', s: 0.6, y: 0 }, { n: 'D', s: 0.3, y: 0 }, { n: 'E', s: 0.1, y: 0 }];
const Z2_L = Z2.filter((p) => p.y === 1), Z2_S = Z2.filter((p) => p.y === 0);
const Z2_PAIRS = Z2_L.length * Z2_S.length;
const Z2_AUC = rocAuc(Z2.map((p) => p.y), Z2.map((p) => p.s));
const Z2_WINS = Z2_AUC * Z2_PAIRS;
const winsOf = (l: { s: number }): string[] => Z2_S.filter((s) => s.s < l.s).map((s) => s.n);
const Z2_ABOVE = Z2.filter((p) => p.s > 0.5), Z2_ACC = Z2.filter((p) => (p.s >= 0.5) === (p.y === 1)).length / Z2.length;
const fp2 = (p: { n: string; s: number }): string => `${p.n} (${fmtNum(p.s)})`;
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.12-z2', title: 'AUC pięciu graczy',
  prompt: `Pięciu graczy i wyniki modelu. Odeszli: ${fmtList(Z2_L.map(fp2))}. Zostali: ${fmtList(Z2_S.map(fp2))}. **Ile wynosi AUC?** Podaj ułamek z trzema miejscami.`,
  answer: Z2_AUC, tolerance: 0.005, answerText: `${fmtInt(Z2_WINS)} / ${fmtInt(Z2_PAIRS)} = ${fr(Z2_AUC)}`,
  mistakes: [
    { value: Z2_ACC, message: `To trafność przy progu ${fmtNum(0.5)}: jaka część graczy jest dobrze zaklasyfikowana. AUC nie zależy od progu; liczy pary.` },
    { value: Z2_ABOVE.filter((p) => p.y === 1).length / Z2_ABOVE.length, message: `To odsetek odchodzących wśród wyników powyżej ${fmtNum(0.5)}, czyli precyzja przy jednym progu. AUC porównuje każdego odchodzącego z każdym zostającym.` },
    { value: (Z2_WINS - 1) / Z2_PAIRS, message: 'Jednej wygranej pary brakuje. Sprawdź każdego odchodzącego z każdym zostającym.' },
  ],
  hints: [
    `Wypisz wszystkie pary odchodzący–zostający: ${fmtInt(Z2_L.length)} × ${fmtInt(Z2_S.length)} = ${fmtInt(Z2_PAIRS)}.`,
    'W każdej parze sprawdź, czy odchodzący ma wyższy wynik niż zostający.',
    `${Z2_L.map((l) => `${l.n} wygrywa z ${fmtList(winsOf(l))}`).join('; ')}; razem ${fmtInt(Z2_WINS)} / ${fmtInt(Z2_PAIRS)} = ${fr(Z2_AUC)}.`,
  ],
  solution: [
    `Pary: ${fmtInt(Z2_L.length)} odchodzących × ${fmtInt(Z2_S.length)} zostających = ${fmtInt(Z2_PAIRS)}.`,
    `${Z2_L.map((l) => `${l.n} wygrywa z ${fmtList(winsOf(l))}`).join('; ')}.`,
    `AUC = pary wygrane przez odchodzącego / wszystkie pary = ${fmtInt(Z2_WINS)} / ${fmtInt(Z2_PAIRS)} = ${fr(Z2_AUC)}`,
  ],
  explanation: 'Tylko jedna para jest w złej kolejności: zostający C ma wyższy wynik niż odchodzący B. AUC liczy właśnie takie pary, a próg w ogóle się tu nie pojawia.',
  samples: { correct: fmtFixed(Z2_AUC, 3), wrong: fmtFixed(Z2_ACC, 2) },
};

// ── 3. manipulacja: jakie AUC daje precyzję > 0,5 przy 1% ──
interface Z3State { auc: number; bells: Bells; fpr: number; precision: number }
const z3State = (auc: number): Z3State => {
  const bells = { mu: shiftOf(auc), sd: 1 }, fpr = round(fprAtRecall(bells, RECALL_POP), 3);
  return { auc, bells, fpr, precision: callsAt(PREV_LOW, RECALL_POP, fpr).precision };
};
const z3Demo: Demo<Z3State> = {
  params: [{ id: 'auc', label: 'AUC modelu', kind: 'slider', default: AUC_POP, min: 0.5, max: 0.99, step: 0.01, format: (v) => fmtFixed(v, 2) }],
  init: (env) => z3State(Number(env.params.auc)),
  view: (s) => {
    const left = bellsLeft(s.bells), roc = bellsCurve(s.bells), calls = callsAt(PREV_LOW, RECALL_POP, s.fpr);
    return plotScene({
      left, threshold: { u: uOf(left, s.bells.mu), label: 'próg' },
      roc: { box: ROC_SMALL, curve: roc, dot: [fprAtRecall(s.bells, RECALL_POP), RECALL_POP] },
      pr: { curve: prCurve(roc, (t, f) => precisionAt(PREV_LOW, t, f)), dot: [RECALL_POP, calls.precision], base: PREV_LOW },
      table: callsTable(calls, fmtPct(PREV_LOW), s.auc, bellsAveragePrecision(s.bells, PREV_LOW)),
      caption: `Odchodzi ${fmtPct(PREV_LOW)}; próg łapie połowę odchodzących.`,
    });
  },
  readouts: (s) => [
    { label: 'AUC', text: fmtFixed(s.auc, 2), value: s.auc },
    { label: 'odsetek fałszywych alarmów', text: fr(s.fpr), value: s.fpr, tag: 'zostali' },
    { label: 'precyzja', text: fr(s.precision), value: s.precision, tag: 'prog', strong: true },
  ],
};
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '14.12-z3', title: `Ile AUC trzeba do precyzji ${fmtNum(T3_TARGET)}`,
  prompt: `Odchodzi ${fmtPct(PREV_LOW)} graczy, próg łapie połowę z nich. **Ustaw AUC tak, żeby precyzja przekroczyła ${fmtNum(T3_TARGET)}**, czyli żeby co najmniej co drugi telefon trafiał do odchodzącego.`,
  demo: z3Demo,
  check: (state) => {
    const s = state as Z3State, ok = s.precision > T3_TARGET;
    return { ok, status: ok ? `Precyzja ${fr(s.precision)} przy AUC ${fmtFixed(s.auc, 2)}: cel osiągnięty.` : `Precyzja ${fr(s.precision)} przy AUC ${fmtFixed(s.auc, 2)}: jeszcze za mało.` };
  },
  hints: [
    'Precyzja rośnie, gdy maleje odsetek fałszywych alarmów, a ten maleje z AUC.',
    `Na ${fmtInt(PLAYERS)} graczy trafionych jest ${fmtInt(C1.tp)}; fałszywych alarmów musi być mniej, czyli ich odsetek wśród ${fmtInt(C1.stayers)} zostających musi spaść poniżej ${fmtInt(C1.tp)} / ${fmtInt(C1.stayers)}, czyli ok. ${fmtNum(C1.tp / C1.stayers, 4)}.`,
    `Taki odsetek fałszywych alarmów przy czułości ${fmtNum(RECALL_POP)} daje dopiero AUC ok. ${fmtFixed(T3_AUC_MIN, 3)}; na suwaku: ${fmtFixed(Math.ceil(T3_AUC_MIN * 100) / 100, 2)}.`,
  ],
  explanation: `Potrzeba AUC ok. ${fmtFixed(T3_AUC_MIN, 3)}. Przy rzadkim zdarzeniu nawet bardzo wysokie AUC daje przeciętną precyzję: AUC ${fmtNum(AUC_POP)} to tylko ${fr(C1.precision)}.`,
  samples: { correct: { auc: round(Math.ceil(T3_AUC_MIN * 100) / 100, 2) }, wrong: { auc: AUC_POP } },
};

// ── 4. predykcja: poprawa jednego wyniku ──
const scoresText = (xs: readonly number[]): string => xs.map((v) => fmtNum(v)).join(' ');
const z4Demo: Demo<object> = {
  params: [],
  init: () => ({}),
  view: () => plotScene({
    left: { kind: 'blocks' }, threshold: { u: T_STEP1, label: `próg ${ft(T_STEP1)}` },
    roc: { box: ROC_BIG, curve: ROC20, fill: true },
    caption: `${fmtInt(LEAVERS.length + STAYERS.length)} graczy z lekcji; zamalowane pole to AUC ${fr(AUC20)}.`,
  }),
};
export function z4Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - T4_AUC);
  if (d <= 0.005) return 'trafione';
  if (Math.abs(g - AUC20) < 0.005) return 'daleko';
  return d <= 0.02 ? 'blisko' : 'daleko';
}
const z4: PredictTask = {
  kind: 'predykcja', id: '14.12-z4', title: 'Lepszy wynik jednego gracza',
  prompt: `Odeszli gracze z wynikami ${scoresText(LEAVERS)}, zostali: ${scoresText(STAYERS)}. AUC = ${fmtInt(WINS_TOTAL)} / ${fmtInt(PAIRS)} = ${fr(AUC20)}. Nowa wersja modelu daje odchodzącemu z wynikiem ${fmtNum(T4_FROM)} wynik ${fmtNum(T4_TO)}; reszta bez zmian. **Ile wyniesie AUC?**`,
  input: { type: 'number', min: 0, max: 1, step: 0.001 },
  hints: [
    'AUC liczy pary. Które pary zmieniają zwycięzcę, gdy wynik jednego gracza rośnie?',
    `Szukaj zostających z wynikiem między ${fmtNum(T4_FROM)} a ${fmtNum(T4_TO)}.`,
    `To ${fmtList(T4_GAINED.map((v) => fmtNum(v)))}: ${fmtInt(T4_GAINED.length)} nowe wygrane; (${fmtInt(WINS_TOTAL)} + ${fmtInt(T4_GAINED.length)}) / ${fmtInt(PAIRS)} = ${fr(T4_AUC)}.`,
  ],
  explanation: `Odchodzący wyprzedza ${fmtInt(T4_GAINED.length)} zostających, więc wygranych par jest ${fmtInt(WINS_TOTAL + T4_GAINED.length)} z ${fmtInt(PAIRS)}. To, że próg ${fmtNum(0.5)} nadal go nie wskazuje, nie ma znaczenia: AUC nie zależy od progu.`,
  demo: z4Demo,
  reveal: (answer) => {
    const g = Number(answer), verdict = z4Verdict(g);
    const comment = verdict === 'trafione' ? 'Tak: przybyły dokładnie te pary, w których odchodzący wyprzedził zostających.'
      : Math.abs(g - AUC20) < 0.005 ? `AUC się zmienia, choć próg ${fmtNum(0.5)} nadal tego gracza nie wskazuje. AUC nie patrzy na próg, tylko na kolejność par.`
        : 'Policz pary, w których ten odchodzący wyprzedził zostających, i dodaj je do wygranych.';
    return { truthText: `${fmtInt(WINS_TOTAL + T4_GAINED.length)} / ${fmtInt(PAIRS)} = ${fr(T4_AUC)}`, verdict, comment };
  },
  samples: { correct: round(T4_AUC, 3), wrong: round(AUC20, 3) },
};

// ── 5. znajdź błąd ──
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.12-z5', title: 'Raport o modelu odejść',
  prompt: 'Wskaż zdania z błędem w raporcie zespołu.',
  context: `Model wykrywa graczy, którzy odejdą po awarii; odchodzi ok. ${fmtPct(PREV_LOW)}.`,
  segments: [
    { id: 's1', text: `„AUC ${fmtNum(AUC_POP)}: model poprawnie klasyfikuje ${fmtPct(AUC_POP)} graczy.”`, isError: true, why: 'AUC to odsetek par ustawionych we właściwej kolejności, a nie odsetek dobrze zaklasyfikowanych graczy. Ten drugi zależy od progu.' },
    { id: 's2', text: '„Krzywa ROC nie zależy od odsetka odchodzących, więc model przeniesiemy na okres bez awarii bez zmian w ocenie.”', isError: true, why: 'Krzywa może się nie zmienić, ale w okresie bez awarii odchodzi inna część graczy, więc zmieni się precyzja i koszt telefonów.' },
    { id: 's3', text: `„Przy ${fmtPct(PREV_LOW)} odchodzących raportujemy też średnią precyzję (${fr(AP_LOW)}) i precyzję przy wybranym progu.”`, isError: false, why: 'Dobrze: przy rzadkim zdarzeniu to te liczby mówią, ile telefonów trafi.' },
    { id: 's4', text: '„AUC policzyliśmy na odłożonych danych testowych.”', isError: false, why: 'Dobrze: AUC z danych, na których dobierano model, byłoby zawyżone.' },
  ],
  correctReasoning: `AUC ${fmtNum(AUC_POP)} mówi, że w ${fmtInt(AUC_POP * 10)} parach na 10 odchodzący ma wyższy wynik. O trafności wskazań mówi precyzja, a ta zależy od odsetka odchodzących, więc przy przenoszeniu modelu trzeba ją policzyć od nowa. Średnia precyzja i dane testowe to właściwe uzupełnienia.`,
  hints: [
    'Przy każdym zdaniu zapytaj: czy ta liczba zależy od progu albo od odsetka odchodzących?',
    'AUC liczy pary; precyzja liczy telefony.',
    'Błędne są dwa zdania: pierwsze (AUC to nie trafność) i drugie (precyzja zmienia się z odsetkiem odchodzących).',
  ],
  explanation: 'AUC opisuje kolejność par i nie zależy od częstości, a precyzja i koszt telefonów zależą od niej wprost.',
  samples: { correct: ['s1', 's2'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
