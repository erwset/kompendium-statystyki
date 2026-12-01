/**
 * 14.13 — zadania: rozpoznaj model zbyt pewny (wybór), prawdziwa szansa (liczbowe), ustaw k (manipulacja), raport z błędami (znajdź błąd).
 */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, Task } from '../../engine/types';
import { D_AUC, D_SCORE, K_CAL, K_OVER, K_UNDER, N_EVAL, T_COST, build, logit, round, sigmoid, truthOfScore, type Built, type ModelOpts } from './model';
import { WIDE, fr, resultScene } from './scene';

const f3 = (x: number): string => fmtFixed(x, 3);

// ── zadanie 1: który model jest zbyt pewny ──
const P5: readonly number[] = [0.1, 0.3, 0.5, 0.7, 0.9];
/** Model A: zaobserwowane odsetki z danych (z drobnym szumem); B i C: prawda dla k = 2 i k = 0,5, zaokrąglona do dwóch miejsc. */
const A_OBS: readonly number[] = [0.10, 0.31, 0.49, 0.70, 0.89];
const B_OBS: readonly number[] = P5.map((p) => round(truthOfScore(p, K_OVER), 2));
const C_OBS: readonly number[] = P5.map((p) => round(truthOfScore(p, K_UNDER), 2));
const rowsText = (obs: readonly number[]): string => P5.map((p, i) => `${fr(p)} → ${fr(obs[i])}`).join('; ');
const LOW = 0, HIGH = P5.length - 1;

const z1: ChoiceTask = {
  kind: 'wybor', id: '14.13-z1', title: 'Który model jest zbyt pewny siebie',
  prompt: `Trzy modele odejść sprawdzono na dużej próbie graczy. W każdym wierszu: co model mówi → jaki odsetek graczy naprawdę odszedł.\n\n**Model A:** ${rowsText(A_OBS)}.\n\n**Model B:** ${rowsText(B_OBS)}.\n\n**Model C:** ${rowsText(C_OBS)}.\n\n**Który model jest zbyt pewny siebie?**`,
  options: [
    { id: 'A', text: 'Model A', correct: false,
      why: `Kusi, bo jego liczby są wyraziste i trafiają co do jednego miejsca, więc model wygląda na pewnego siebie. Ale pewność siebie to nie to samo co zgodność z danymi: w każdym koszyku odeszło prawie tyle, ile model mówił (${fr(P5[HIGH])} → ${fr(A_OBS[HIGH])}), więc jest skalibrowany.` },
    { id: 'B', text: 'Model B', correct: true,
      why: `Tak: model obiecuje ${fr(P5[HIGH])}, a odchodzi ${fr(B_OBS[HIGH])}; obiecuje ${fr(P5[LOW])}, a odchodzi ${fr(B_OBS[LOW])}. Rzeczywistość leży bliżej środka niż obietnice.` },
    { id: 'C', text: 'Model C', correct: false,
      why: `Kusi, bo różnice na końcach są największe i model „ma charakter”: mówi ${fr(P5[LOW])}, a odeszło ${fr(C_OBS[LOW])}. Ale model zbyt pewny podaje szanse bardziej skrajne, niż się dzieje. Tu rzeczywistość jest bardziej skrajna niż obietnice (${fr(P5[HIGH])} → ${fr(C_OBS[HIGH])}), więc model jest zbyt ostrożny.` },
  ],
  hints: [
    'Porównaj w każdej tabeli zaobserwowany odsetek z tym, co model mówi, przy małych i przy dużych szansach.',
    `W jednej z tabel koszyk ${fr(P5[HIGH])} ma zaobserwowane ${fr(B_OBS[HIGH])}: model obiecuje więcej, niż się dzieje. Sprawdź, czy tak samo jest po drugiej stronie.`,
    'Model zbyt pewny to taki, w którym rzeczywistość jest bliżej 0,5 niż obietnice: małe szanse są zaniżone, a duże zawyżone.',
  ],
  explanation: `W modelu B koszyk ${fr(P5[HIGH])} ma ${fr(B_OBS[HIGH])}, a koszyk ${fr(P5[LOW])} ma ${fr(B_OBS[LOW])}: obietnice są bardziej skrajne niż rzeczywistość. W C jest odwrotnie (zbyt ostrożny), a w A obietnice i rzeczywistość się zgadzają.`,
  samples: { correct: ['B'], wrong: ['C'] },
};

// ── zadanie 2: prawdziwa szansa po podwojeniu logarytmu kursu ──
const P_Z2 = 0.8;
const LG = logit(P_Z2), HALF = LG / K_OVER, TRUE_Z2 = sigmoid(HALF);
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.13-z2', title: 'Prawdziwa szansa modelu zbyt pewnego',
  prompt: `Model zbyt pewny podwaja logarytm kursu prawdziwej szansy. Mówi ${fr(P_Z2)}. **Jaka jest prawdziwa szansa?** Podaj ułamek.`,
  answer: TRUE_Z2, tolerance: 0.005, answerText: f3(TRUE_Z2),
  mistakes: [
    { value: P_Z2 / K_OVER, message: 'To połowa samej szansy. Dzielimy logarytm kursu, a nie szansę.' },
    { value: P_Z2, tolerance: 0.01, message: 'To szansa z modelu. Trzeba ją zamienić na logarytm kursu, podzielić i wrócić krzywą S.' },
    { value: HALF, tolerance: 0.005, message: 'To logarytm kursu po podzieleniu, a nie szansa. Brakuje ostatniego kroku: krzywej S.' },
  ],
  hints: [
    'Zamień szansę na logarytm kursu, podziel go przez pewność modelu i wróć do szansy.',
    `ln ${fmtNum(P_Z2 / (1 - P_Z2))} = ${fmtFixed(LG, 3)}; jego połowa to ${fmtFixed(HALF, 3)}.`,
    `krzywa S(${fmtFixed(HALF, 3)}) = 1 / (1 + e^(−${fmtFixed(HALF, 3)})) = 1 / (1 + ${fmtFixed(Math.exp(-HALF), 1)}) = ${f3(TRUE_Z2)}`,
  ],
  solution: [
    `logarytm kursu = ln(${fr(P_Z2)} / ${fr(1 - P_Z2)}) = ln ${fmtNum(P_Z2 / (1 - P_Z2))} = ${fmtFixed(LG, 3)}`,
    `prawdziwy logarytm kursu = ${fmtFixed(LG, 3)} / ${fmtNum(K_OVER)} = ${fmtFixed(HALF, 3)}`,
    `prawdziwa szansa = krzywa S(${fmtFixed(HALF, 3)}) = 1 / (1 + e^(−${fmtFixed(HALF, 3)})) = 1 / (1 + ${fmtFixed(Math.exp(-HALF), 1)}) = ${f3(TRUE_Z2)}`,
  ],
  explanation: `Model zbyt pewny mnoży logarytm kursu, więc żeby odzyskać prawdę, trzeba go podzielić. Szansa ${fr(P_Z2)} przy podwojonym logarytmie kursu to naprawdę ${f3(TRUE_Z2)}.`,
  samples: { correct: f3(TRUE_Z2), wrong: fmtFixed(P_Z2 / K_OVER, 1) },
};

// ── zadanie 3: ustaw k ──
interface KState { opts: ModelOpts; built: Built }
const K_LO = 0.9, K_HI = 1.1;
const demoK: Demo<KState> = {
  params: [{ id: 'k', label: 'Pewność modelu k', kind: 'slider', default: K_OVER, min: 0.25, max: 4, step: 0.05, scale: 'log', format: (v) => fmtFixed(v, 2) }],
  init: (env) => {
    const opts: ModelOpts = { k: Number(env.params.k), shift: 0, platt: 'none', n: N_EVAL, bins: 10, strategy: 'uniform' };
    return { opts, built: build(env, opts) };
  },
  view: (d) => resultScene(WIDE, d.built, `k = ${fmtFixed(d.opts.k, 2)}`, 'Kulki mają leżeć wzdłuż przekątnej.'),
  readouts: (d) => [
    { label: 'średni błąd kalibracji', text: f3(d.built.result.ece), value: d.built.result.ece, strong: true },
    { label: 'AUC', text: fmtFixed(d.built.result.auc, D_AUC), value: d.built.result.auc },
  ],
  intro: 'Przesuwaj pewność modelu k i patrz na kulki.',
};
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '14.13-z3', title: 'Ustaw pewność modelu',
  prompt: 'Ustaw pewność modelu k tak, żeby model był skalibrowany: kulki mają leżeć wzdłuż przekątnej, a średni błąd kalibracji ma być jak najmniejszy.',
  demo: demoK,
  check: (state) => {
    const d = state as KState, k = d.opts.k, ok = k >= K_LO - 1e-9 && k <= K_HI + 1e-9, r = d.built.result;
    const status = ok
      ? `k = ${fmtFixed(k, 2)}: błąd kalibracji ${fmtFixed(r.ece, D_SCORE)}, kulki leżą wzdłuż przekątnej. AUC (${fmtFixed(r.auc, D_AUC)}) stało przez cały czas: przesuwałeś same liczby, nie kolejność graczy.`
      : `k = ${fmtFixed(k, 2)}: błąd kalibracji ${fmtFixed(r.ece, D_SCORE)}. ${k > 1 ? 'Kulki po lewej leżą nad przekątną, a po prawej pod nią: model jest zbyt pewny, zmniejsz k.' : 'Kulki po lewej leżą pod przekątną, a po prawej nad nią: model jest zbyt ostrożny, zwiększ k.'}`;
    return { ok, status };
  },
  hints: [
    'Kulki mają leżeć wzdłuż przekątnej. Zobacz, w którą stronę się odchylają.',
    'Gdy kulki po lewej leżą nad przekątną, a po prawej pod nią, model przesadza. Przesuwaj k w stronę, w której przekątna się wyprostuje.',
    `Model skalibrowany nie zmienia logarytmu kursu, czyli ma k = ${fmtNum(K_CAL)}. Błąd kalibracji jest najmniejszy dla k od ${fmtNum(K_LO)} do ${fmtNum(K_HI)}.`,
  ],
  explanation: 'Skalibrowany model ma k równe 1: nie mnoży logarytmu kursu. AUC stoi przez cały czas, bo przesuwasz tylko liczby, a nie kolejność graczy.',
  samples: { correct: { k: K_CAL }, wrong: { k: K_OVER } },
};

// ── zadanie 4: raport z błędami ──
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.13-z4', title: 'Raport z oceny modelu',
  prompt: 'Które fragmenty raportu z oceny nowego modelu odejść zawierają błąd w rozumowaniu?',
  context: 'Fragmenty raportu z oceny nowego modelu odejść. Część wniosków jest błędna.',
  segments: [
    { id: 's1', text: `Model ma wysokie AUC, więc bonus wysyłamy od jego szansy ${fr(T_COST)} bez dodatkowych sprawdzeń.`, isError: true,
      why: `Próg ${fr(T_COST)} z rachunku kosztów zakłada, że szanse są prawdziwe. AUC tego nie sprawdza, bo mierzy tylko kolejność graczy.` },
    { id: 's2', text: 'Skalowanie Platta dopasowaliśmy na tych samych graczach, na których ocenialiśmy kalibrację.', isError: true,
      why: 'Ocena na danych, na których poprawkę dopasowano, zawyża jej jakość: poprawka już widziała odpowiedzi. Dopasowuje się ją na odłożonych graczach, a ocenia na innych (lekcja 14.16).' },
    { id: 's3', text: 'Po poprawce AUC nie zmieniło się, co jest spodziewane.', isError: false,
      why: 'Poprawka Platta to rosnąca krzywa S, więc nie zmienia kolejności graczy, a AUC zależy tylko od kolejności.' },
    { id: 's4', text: 'Wykres kalibracji pokazujemy z przedziałami w koszykach.', isError: false,
      why: 'Wąsy pokazują, ile wolno wierzyć każdemu koszykowi, zwłaszcza małemu.' },
  ],
  correctReasoning: `AUC mówi o kolejności graczy, więc przed użyciem progu ${fr(T_COST)} trzeba sprawdzić kalibrację na wykresie. Skalowanie Platta dopasowujemy na odłożonych graczach, a oceniamy na innych. Poprawka nie zmienia AUC, a wykres z przedziałami pokazuje, ile wolno wierzyć każdemu koszykowi.`,
  hints: [
    'Przy każdym zdaniu zapytaj: czy wynika z tego, co naprawdę zmierzono?',
    'Jeden z błędów dotyczy tego, na jakich danych coś dopasowano i na jakich oceniono.',
    'Błędne są dwa zdania: o progu wziętym z samego AUC i o dopasowaniu oraz ocenie poprawki na tych samych graczach.',
  ],
  explanation: 'Błędy to s1 (AUC nie świadczy o kalibracji) i s2 (dopasowanie i ocena na tych samych graczach). Zdania o niezmienionym AUC i o przedziałach w koszykach są poprawne.',
  samples: { correct: ['s1', 's2'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
