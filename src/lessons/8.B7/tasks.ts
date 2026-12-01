/**
 * Lekcja 8.B7 — trzy zadania stałe: (1) policz miarę ręcznie (p testu Mooda na dwunastu sesjach),
 * (2) znajdź błąd w notatce analityka, (3) „złam założenie”: najmniejsze zaokrąglenie zapisu, przy którym decyzja zależy od reguły remisów.
 * Liczby liczone z tych samych stałych i funkcji co w karcie (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { Demo, ManipulationTask } from '../../engine/types';
import { ALPHA, HOL_AFTER, HOL_BEFORE, HOL_ROUNDS, holData, holDecisionDepends, holResult, holSmallestDependent, lessonData, moodResult, moodTable, ways, TIES_LABEL, type Ties } from './model';
import { holActors } from './scene';

const list = (xs: number[]): string => xs.map((x) => fmtFixed(x, 1)).join('; ');

// ───────────────────────────── stałe 1: policz p ręcznie ─────────────────────────────

export const Z1_BEFORE = [3.2, 3.9, 4.1, 4.4, 4.6, 5.0];
export const Z1_AFTER = [2.6, 2.9, 3.0, 3.4, 3.6, 4.0];
const z1 = moodResult(Z1_BEFORE, Z1_AFTER);
const t1 = moodTable(Z1_BEFORE, Z1_AFTER);
const WAYS_ALL = ways(t1.N, t1.n1);
const WAYS_A = ways(t1.K, t1.up1) * ways(t1.N - t1.K, t1.n1 - t1.up1);
const WAYS_B = ways(t1.K, t1.up1 + 1) * ways(t1.N - t1.K, t1.n1 - t1.up1 - 1);
const Z1_TAIL = (WAYS_A + WAYS_B) / WAYS_ALL;
const ones = (n: number): string => fmtInt(n);
const tab = (a: number, b: number): string => `${ones(a)} / ${ones(b)}`;

const byHand = byHandTask({
  id: '8.B7-z1',
  title: 'Policz p testu Mooda ręcznie',
  prompt: `Przed: ${list(Z1_BEFORE)} s. Po: ${list(Z1_AFTER)} s. Wyznacz wspólną medianę, zbuduj tabelę „powyżej / nie powyżej” i policz dwustronną wartość p testu Mooda (z trzema miejscami po przecinku).`,
  result: z1,
  answer: z1.pValue,
  digits: 3,
  tolerance: 0.002,
  solution: [
    `wspólna mediana = (${ones(t1.N / 2)}. wartość + ${ones(t1.N / 2 + 1)}. wartość) / 2 = (${fmtNum(3.6, 1)} + ${fmtNum(3.9, 1)}) / 2 = ${fmtNum(t1.grand, 2)} s`,
    `tabela: przed ${ones(t1.up1)} powyżej i ${ones(t1.down1)} nie powyżej, po ${ones(t1.up2)} powyżej i ${ones(t1.down2)} nie powyżej; razem ${ones(t1.K)} powyżej`,
    `wszystkie podziały: wybory ${ones(t1.n1)} sesji z ${ones(t1.N)} = ${ones(WAYS_ALL)}`,
    `szansa ${ones(t1.up1)} sesji przed powyżej = (wybory ${ones(t1.up1)} z ${ones(t1.K)} sesji powyżej) × (wybory ${ones(t1.n1 - t1.up1)} z ${ones(t1.N - t1.K)} sesji nie powyżej) / ${ones(WAYS_ALL)} = ${ones(ways(t1.K, t1.up1))} × ${ones(ways(t1.N - t1.K, t1.n1 - t1.up1))} / ${ones(WAYS_ALL)} = ${fmtFixed(WAYS_A / WAYS_ALL, 4)}`,
    `szansa ${ones(t1.up1)} lub ${ones(t1.up1 + 1)} sesji przed powyżej = (${ones(WAYS_A)} + ${ones(WAYS_B)}) / ${ones(WAYS_ALL)} = ${ones(WAYS_A + WAYS_B)} / ${ones(WAYS_ALL)} = ${fmtFixed(Z1_TAIL, 3)}`,
    `p = 2 × ${fmtFixed(Z1_TAIL, 3)} = ${fmtFixed(z1.pValue, 3)}`,
  ],
  mistakes: [
    { value: WAYS_A / WAYS_ALL, tolerance: 0.0004, message: `To szansa samej tabeli ${tab(t1.up1, t1.down1)}, bez tabeli skrajniejszej ${tab(t1.up1 + 1, t1.down1 - 1)}. „Co najmniej tak skrajna” to suma obu.` },
    { value: Z1_TAIL, tolerance: 0.0004, message: `To tylko jeden ogon rozkładu. Test jest dwustronny: skrajna jest też tabela lustrzana (${tab(t1.down1, t1.up1)}), więc szansę trzeba podwoić.` },
    { value: (2 * WAYS_A) / WAYS_ALL, tolerance: 0.00015, message: `Podwojona jest tylko szansa tabeli ${tab(t1.up1, t1.down1)}. Do każdego ogona należy też tabela skrajniejsza ${tab(t1.up1 + 1, t1.down1 - 1)}.` },
    { value: WAYS_B / WAYS_ALL, tolerance: 0.0004, message: `To szansa samej najskrajniejszej tabeli, ${tab(t1.up1 + 1, t1.down1 - 1)}. Do ogona należy też tabela, którą mamy: ${tab(t1.up1, t1.down1)}.` },
  ],
  hints: [
    `Ustaw wszystkie ${ones(t1.N)} wartości w jednym szeregu; wspólna mediana leży między ${ones(t1.N / 2)}. a ${ones(t1.N / 2 + 1)}. wartością.`,
    `Tabela: przed ${ones(t1.up1)} / ${ones(t1.down1)} kontra po ${ones(t1.up2)} / ${ones(t1.down2)}. Skrajniejsza jest tabela ${ones(t1.up1 + 1)} / ${ones(t1.down1 - 1)} kontra ${ones(t1.up2 - 1)} / ${ones(t1.down2 + 1)}.`,
    `(${ones(WAYS_A)} + ${ones(WAYS_B)}) / ${ones(WAYS_ALL)} = ${ones(WAYS_A + WAYS_B)} / ${ones(WAYS_ALL)} = ${fmtFixed(Z1_TAIL, 3)}, a dwustronnie 2 × ${fmtFixed(Z1_TAIL, 3)} = ${fmtFixed(z1.pValue, 3)}.`,
  ],
  explanation: `Przy ${ones(t1.N)} sesjach nawet tak wyraźna tabela (${ones(t1.up1)} / ${ones(t1.down1)} kontra ${ones(t1.up2)} / ${ones(t1.down2)}) daje p = ${fmtFixed(z1.pValue, 3)}, czyli powyżej progu ${fmtPct(ALPHA)}. Test Mooda jest tu ostrożny: widzi tylko cztery liczby tabeli.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const card = moodResult(lessonData().before, lessonData().after);

const findError = findErrorTask({
  id: '8.B7-z2',
  context: 'Notatka analityka po sprawdzeniu mediany czasu ładowania w Tarasie (czasy zapisane z dokładnością do 1 s).',
  segments: [
    { text: 'Pytanie: czy mediana czasu ładowania spadła — test Mooda.', isError: false, why: 'Dobrze: pytanie dotyczy mediany, a test Mooda pyta dokładnie o medianę.' },
    { text: 'Kilka sesji wypadło dokładnie na wspólnej medianie; policzyłem je jako „powyżej”, bo tak wychodziło mniejsze p.', isError: true, why: 'Regułę wybrano po obejrzeniu wyniku, więc p przestaje być uczciwe (zob. 7.9). Regułę ustala się z góry, a przy wielu remisach lepszy jest dokładniejszy zapis albo inny test.' },
    { text: `Wyszło p = ${fmtNum(card.pValue, 2)}, więc mediana na pewno się nie zmieniła.`, isError: true, why: 'Duże p to brak dowodu zmiany, nie dowód braku zmiany. Test Mooda jest słaby, więc podaj przedział różnicy median (zob. 8.B2).' },
    { text: 'Rozrzut po zmianie jest większy, ale Mood to wytrzymuje.', isError: false, why: `Przy tak małej próbie — tak: test Mooda patrzy tylko na „powyżej / nie powyżej mediany”. Przy równych medianach i różnych rozrzutach alarmuje blisko dopuszczonych ${fmtPct(ALPHA)} (w świecie z lekcji 8.B6 nawet rzadziej), a Mann–Whitney wyraźnie częściej (zob. 8.B6). Nie jest to jednak gwarancja: różny rozrzut to różna gęstość wartości przy medianie, a wtedy przy kilkuset sesjach w grupie Mood też alarmuje za często (zob. 8.B5, pułapka 1). Bezpieczniej: bootstrap różnicy median (8.B2).` },
  ],
  correctReasoning: `Test Mooda pyta o medianę, ale jest słaby; p = ${fmtNum(card.pValue, 2)} znaczy „nie wiadomo”, a nie „bez zmiany”. Regułę dla remisów ustalamy przed obejrzeniem danych, a różnicę median podajemy z przedziałem.`,
  hints: ['Kiedy wolno wybrać regułę dla remisów — przed czy po obejrzeniu wyniku?', 'Co znaczy duże p?', 'Błędne są zdania o regule wybranej po fakcie i o tym, że mediana „na pewno” się nie zmieniła.'],
  explanation: 'Dwa typowe potknięcia: wybór reguły pod wynik (to ścieżka rozwidlająca się po fakcie) i czytanie braku istotności jako dowodu braku zmiany. Przy teście o małej mocy oba są szczególnie groźne.',
});

// ───────────────────────────── stałe 3: złam założenie (remisy) ─────────────────────────────

const CAM = flatCamera(22, 12, [0, 0.5, 0]);
const TIE_RULES: Ties[] = ['below', 'above'];
const unit = (v: number): string => `${fmtNum(v, 1)} ms`;

interface HolState {
  round: number;
  ties: Ties;
}

const holDemo: Demo<HolState> = {
  intro: 'Czasy klatki Holu zaokrąglane do wybranego kroku. Przełącznik zmienia tylko regułę dla sesji równych dokładnie wspólnej medianie.',
  params: [
    { id: 'round', label: 'zaokrąglenie zapisu', kind: 'slider', default: HOL_ROUNDS[0], values: HOL_ROUNDS, format: unit },
    { id: 'ties', label: 'reguła remisów', kind: 'choice', default: 'below', options: TIE_RULES.map((t) => ({ value: t, label: TIES_LABEL[t] })) },
  ],
  init: (env): HolState => {
    const r = Number(env.params.round);
    return { round: HOL_ROUNDS.includes(r) ? r : HOL_ROUNDS[0], ties: env.params.ties === 'above' ? 'above' : 'below' };
  },
  view: (s) => ({ camera: CAM, actors: holActors(holData(s.round), s.ties, 'z3'), caption: 'Pełne klocki leżą powyżej wspólnej mediany, blade nie powyżej.' }),
  readouts: (s) => {
    const { table, p } = holResult(s.round, s.ties);
    return [
      { label: 'wspólna mediana', text: `${fmtNum(table.grand, 2)} ms`, value: table.grand },
      { label: 'sesje dokładnie na medianie', text: fmtInt(table.tied), value: table.tied },
      { label: 'tabela przed / po (powyżej)', text: `${fmtInt(table.up1)} / ${fmtInt(table.up2)}`, value: table.up1 },
      { label: 'wartość p testu Mooda', text: fmtP(p), value: p, strong: true },
    ];
  },
};

const breakAssumption: ManipulationTask = {
  kind: 'manipulacja',
  id: '8.B7-z3',
  title: 'Remisy zmieniają wynik',
  prompt: `Czasy klatki Holu (ms), po ${fmtInt(HOL_BEFORE.length)} sesji w grupie, zapisane z dokładnością ${fmtNum(HOL_ROUNDS[0], 1)} ms. Przed: ${list(HOL_BEFORE)}. Po: ${list(HOL_AFTER)}. Suwak „zaokrąglenie zapisu” zaokrągla je (połówka w górę) do ${fmtList(HOL_ROUNDS.map((v) => fmtNum(v, 1)), 'albo')} ms, a przełącznik „reguła remisów” mówi, czy sesje równe dokładnie wspólnej medianie liczymy jako „nie powyżej”, czy jako „powyżej”. **Znajdź najmniejsze zaokrąglenie, przy którym od reguły remisów zależy decyzja** (p poniżej ${fmtPct(ALPHA)} albo nie).`,
  hints: [
    'Remis to sesja równa dokładnie wspólnej medianie. Szukasz zaokrąglenia, przy którym taka sesja się pojawia i ma znaczenie.',
    `Przy ${unit(HOL_ROUNDS[1])} żadna sesja nie trafia we wspólną medianę ${fmtNum(holResult(HOL_ROUNDS[1], 'below').table.grand, 2)} ms, więc reguła nie ma czego rozstrzygać.`,
    `Przy ${unit(1)} ${fmtInt(holResult(1, 'below').table.tied)} sesji ma dokładnie ${fmtNum(holResult(1, 'below').table.grand, 0)} ms i reguła przestawia tabelę.`,
  ],
  explanation: `Przy drobnym zapisie żadna sesja nie leży na wspólnej medianie, więc reguła nie ma znaczenia. Przy zaokrągleniu ${unit(1)} ${fmtInt(holResult(1, 'below').table.tied)} sesji ląduje dokładnie na medianie ${fmtNum(holResult(1, 'below').table.grand, 0)} ms: liczone jako „nie powyżej” dają p = ${fmtP(holResult(1, 'below').p)}, liczone jako „powyżej” p = ${fmtP(holResult(1, 'above').p)}. Tę samą próbę da się więc nazwać „bardzo istotną” albo „bez śladu zmiany” — dlatego regułę ustala się z góry.`,
  samples: { correct: { round: 1, ties: 'below' }, wrong: { round: HOL_ROUNDS[1], ties: 'below' } },
  demo: holDemo,
  check: (state) => {
    const s = state as HolState;
    const smallest = holSmallestDependent();
    const head = `Przy zaokrągleniu ${unit(s.round)}:`;
    if (!holDecisionDepends(s.round)) return { ok: false, status: `${head} obie reguły dają tę samą decyzję.` };
    if (s.round === smallest) return { ok: true, status: `${head} od reguły zależy decyzja i to najmniejsze takie zaokrąglenie.` };
    return { ok: false, status: `${head} od reguły zależy decyzja, ale mniejsze zaokrąglenie też tak działa.` };
  },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const TASK_ORDER = ['8.B7-z1', '8.B7-z2', '8.B7-z3'];
