/**
 * Zadania 7.3: manipulacja (moc ≥ 80% przy α ≤ 5%), moc z dwóch liczb, moc przy efekcie 0,
 * co podnosi moc, znajdź błąd we wniosku o buildzie 1.6.
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { normalCdf } from '../../stats/prob';
import { alphaText } from './formulas';
import { ALPHA, N, RESULT_7_1, SD, TARGET_POWER, TASK_ALPHAS, bellHeights, critOf, fieldsOf, sessionsFor, shown, testOf } from './model';
import { bellScene, msText, pctText } from './scene';

const T = TARGET_POWER * 100;

// ───────────────────────────── 1. manipulacja ─────────────────────────────

export const Z1_N = { min: 10, max: 200, step: 10 };
const Z1_GRID = Array.from({ length: (Z1_N.max - Z1_N.min) / Z1_N.step + 1 }, (_, i) => Z1_N.min + i * Z1_N.step);
/** Najmniejsza liczba sesji z siatki, przy której moc (pokazana) ≥ 80% — dla każdego progu. */
export const Z1_MIN = Object.fromEntries(TASK_ALPHAS.map((a) => [String(a), Z1_GRID.find((n) => fieldsOf(RESULT_7_1, n, SD, a).power >= T) ?? Number.NaN])) as Record<string, number>;
interface Z1State { n: number; alpha: number }
const z1Demo: Demo<Z1State> = {
  params: [
    { id: 'n', label: 'Sesji na grupę', kind: 'slider', default: N, min: Z1_N.min, max: Z1_N.max, step: Z1_N.step, format: (v) => fmtInt(v) },
    { id: 'alfa', label: 'Poziom istotności', kind: 'choice', default: String(ALPHA), options: TASK_ALPHAS.map((a) => ({ value: String(a), label: alphaText(a) })) },
  ],
  init: (env) => ({ n: Number(env.params.n), alpha: Number(env.params.alfa) }),
  view: (s) => {
    const f = fieldsOf(RESULT_7_1, s.n, SD, s.alpha);
    return bellScene({ se: f.se, thr: f.thr, thrText: msText(shown(s.n, SD, s.alpha).thr), blue: bellHeights(0, f.se), blueSplit: true,
      orange: { center: RESULT_7_1, opacity: 1, split: true }, bounds: true, fields: { f, blue: true, orange: true }, table: false, guess: null,
      caption: `Efekt zablokowany na ${fmtNum(RESULT_7_1, 1)} ms. Pełne słupki: alarm.` });
  },
  readouts: (s) => {
    const f = fieldsOf(RESULT_7_1, s.n, SD, s.alpha);
    return [
      { label: 'moc', text: pctText(f.power), value: f.power / 100, tag: 'moc', strong: true },
      { label: 'fałszywe alarmy', text: pctText(f.fa), value: f.fa / 100, tag: 'fa' },
    ];
  },
  intro: 'Efektu nie zmienisz — tyle daje build. Masz dwa pokrętła: liczbę sesji i próg.',
};
const P80 = fieldsOf(RESULT_7_1, Z1_MIN[String(ALPHA)], SD, ALPHA), P70 = fieldsOf(RESULT_7_1, Z1_MIN[String(ALPHA)] - Z1_N.step, SD, ALPHA);
const S80 = shown(Z1_MIN[String(ALPHA)], SD, ALPHA);
const A_LOW = TASK_ALPHAS[0];
/** Progi nie wyższe niż poziom istotności z polecenia, od najłagodniejszego: najmniejsze rozwiązanie przy każdym. */
const Z1_OK_ALPHAS = TASK_ALPHAS.filter((a) => a <= ALPHA).sort((a, b) => b - a);
const z1Least = (a: number): string => `${alphaText(a)} i ${fmtInt(Z1_MIN[String(a)])} sesji (moc ${pctText(fieldsOf(RESULT_7_1, Z1_MIN[String(a)], SD, a).power)})`;
const z1Cost = Z1_OK_ALPHAS.slice(1).map((a) => `${alphaText(a)} — ${fmtInt(Z1_MIN[String(a)] - Z1_MIN[String(ALPHA)])} więcej`);
const z1: ManipulationTask = {
  kind: 'manipulacja', id: '7.3-z1', title: `Moc ${fmtPct(TARGET_POWER)} bez psucia fałszywych alarmów`,
  prompt: `Efekt jest zablokowany na ${fmtNum(RESULT_7_1, 1)} ms („tyle daje build — tego nie zmienisz”). **Ustaw liczbę sesji na grupę i poziom istotności tak, żeby moc była co najmniej ${fmtPct(TARGET_POWER)}, a fałszywe alarmy najwyżej ${fmtPct(ALPHA)}.**`,
  demo: z1Demo,
  check: (state) => {
    const s = state as Z1State, f = fieldsOf(RESULT_7_1, s.n, SD, s.alpha);
    const head = `${alphaText(s.alpha)}, ${fmtInt(s.n)} sesji: moc ${pctText(f.power)}`;
    if (s.alpha > ALPHA) return { ok: false, status: `${head}, ale fałszywe alarmy ${pctText(f.fa)} — za dużo.` };
    if (f.power < T) return { ok: false, status: `${head} — ${f.power >= T - 5 ? 'prawie' : 'za mało'}; potrzeba co najmniej ${fmtPct(TARGET_POWER)}.` };
    const least = s.n === Z1_MIN[String(s.alpha)] ? ' To najmniejsza liczba sesji przy tym progu.' : '';
    return { ok: true, status: `${head} przy ${pctText(f.fa)} fałszywych alarmów — warunek spełniony.${least}` };
  },
  hints: [
    'Które pokrętło nie podnosi fałszywych alarmów?',
    `Zostaw poziom istotności ${alphaText(ALPHA)} i zwiększaj liczbę sesji.`,
    `Przy ${fmtInt(Z1_MIN[String(ALPHA)])} sesjach: błąd standardowy różnicy ${msText(S80.se, 3)} ms, granica ${fmtNum(S80.crit, 3)} × ${msText(S80.se, 3)} = ${msText(S80.thr)} ms, moc ${pctText(P80.power)}. Przy ${fmtInt(Z1_MIN[String(ALPHA)] - Z1_N.step)} sesjach moc to tylko ${pctText(P70.power)}.`,
  ],
  explanation: `Najmniejsze rozwiązania przy każdym progu: ${Z1_OK_ALPHAS.map(z1Least).join(', ')}. Ostrzejszy próg kosztuje więcej sesji na grupę niż ${alphaText(ALPHA)}: ${fmtList(z1Cost)}. Próg ${alphaText(TASK_ALPHAS[TASK_ALPHAS.length - 1])} odpada od razu: podnosi moc kosztem fałszywych alarmów.`,
  samples: { correct: { n: Z1_MIN[String(ALPHA)], alfa: String(ALPHA) }, wrong: { n: Z1_MIN[String(ALPHA)] - Z1_N.step, alfa: String(ALPHA) } },
};

// ───────────────────────────── 2. moc z dwóch liczb ─────────────────────────────

export const Z2 = { effect: 1.0, se: 0.5 };
const Z2_CRIT = round2(critOf(ALPHA));
function round2(x: number): number { return Math.round(x * 100) / 100; }
const Z2_D = Z2.effect / Z2.se;
export const Z2_ANSWER = 100 * (normalCdf(Z2_D - Z2_CRIT) + normalCdf(-Z2_D - Z2_CRIT));
const Z2_FORGOT = 100 * normalCdf(Z2_D);
const Z2_MISS = 100 - Z2_ANSWER;
const z2: NumericTask = {
  kind: 'liczbowe', id: '7.3-z2', title: 'Moc z efektu i błędu', unit: '%',
  prompt: `Efekt wynosi ${fmtFixed(Z2.effect, 1)} ms, błąd standardowy różnicy ${fmtFixed(Z2.se, 1)} ms, poziom istotności ${alphaText(ALPHA)} dwustronnie (granica ${fmtNum(Z2_CRIT)} szerokości od zera). **Jaka jest moc testu?** Podaj w procentach.`,
  answer: Z2_ANSWER, tolerance: 2, answerText: `${fmtFixed(Z2_ANSWER, 1)}%`,
  mistakes: [
    { value: Z2_FORGOT, tolerance: 1, message: 'To część dzwonu za zerem, a nie za granicą — granica została pominięta.' },
    { value: Z2_MISS, tolerance: 0.5, message: 'To część dzwonu przed granicą, czyli szansa przeoczenia, a nie moc.' },
  ],
  hints: [
    'Narysuj dwa dzwony w jednostkach błędu standardowego: niebieski na zerze, pomarańczowy na efekcie.',
    `Środek pomarańczowego dzwonu leży na ${fmtFixed(Z2.effect, 1)} / ${fmtFixed(Z2.se, 1)} = ${fmtFixed(Z2_D, 1)} szerokości od zera, granica na ${fmtNum(Z2_CRIT)}.`,
    `Granica ${fmtNum(Z2_CRIT)} leży ${fmtFixed(Z2_D, 1)} − ${fmtNum(Z2_CRIT)} = ${fmtFixed(Z2_D - Z2_CRIT, 2)} szerokości pod środkiem pomarańczowego dzwonu. Za granicą jest więc cała prawa połowa dzwonu i wąski pasek między granicą a środkiem: ${fmtFixed(Z2_ANSWER / 100, 3)}, czyli ok. ${fmtPct(Z2_ANSWER / 100)}. Druga strona dokłada mniej niż 0,01 punktu procentowego.`,
  ],
  solution: [
    `miara testowa przy efekcie = efekt / błąd standardowy różnicy = ${fmtFixed(Z2.effect, 1)} / ${fmtFixed(Z2.se, 1)} = ${fmtFixed(Z2_D, 1)}`,
    `odległość granicy pod środkiem dzwonu = ${fmtFixed(Z2_D, 1)} − ${fmtNum(Z2_CRIT)} = ${fmtFixed(Z2_D - Z2_CRIT, 2)} szerokości`,
    `moc ≈ połowa dzwonu + pasek od granicy do środka (${fmtFixed(Z2_D - Z2_CRIT, 2)} szerokości) = ${fmtFixed(Z2_ANSWER, 1)}%`,
  ],
  explanation: `Środek pomarańczowego dzwonu stoi prawie dokładnie na granicy, więc za granicą leży połowa dzwonu i odrobina: ${fmtFixed(Z2_ANSWER, 1)}%. Efekt równy dwóm błędom standardowym daje wciąż tylko mniej więcej pół szansy na wykrycie.`,
  samples: { correct: fmtNum(Math.round(Z2_ANSWER)), wrong: fmtNum(Math.round(Z2_FORGOT)) },
};

// ───────────────────────────── 3. moc przy efekcie 0 ─────────────────────────────

const F_ZERO = fieldsOf(0, N, SD, ALPHA);
export function zeroVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g <= 1) return 'daleko'; // „zero efektu = zero mocy” — nazwana pomyłka
  const d = Math.abs(g - F_ZERO.power);
  return d <= 1 ? 'trafione' : d <= 5 ? 'blisko' : 'daleko';
}
const zeroDemo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () => {
    const f = F_ZERO;
    return bellScene({ se: f.se, thr: f.thr, thrText: msText(shown(N, SD, ALPHA).thr), blue: bellHeights(0, f.se), blueSplit: true,
      orange: { center: 0, opacity: 1, split: true }, bounds: true, fields: null, table: false, guess: null,
      caption: 'Efekt buildu ustawiony na 0: pomarańczowy dzwon stoi na zerze.' });
  },
};
const z3: PredictTask = {
  kind: 'predykcja', id: '7.3-z3', title: 'Moc, gdy efektu nie ma',
  prompt: `Ustawiamy efekt buildu na 0 (scena obok). Sesji ${fmtInt(N)} + ${fmtInt(N)}, poziom istotności ${alphaText(ALPHA)}. **Jaka będzie moc testu?** Wpisz procent.`,
  input: { type: 'number', min: 0, max: 100, step: 0.1, unit: '%', format: (v) => `${fmtNum(v, 1)}%` },
  hints: [
    'Moc to szansa alarmu w świecie z efektem. Gdzie teraz stoi pomarańczowy dzwon?',
    'Pomarańczowy dzwon pokrywa się z niebieskim, więc jego pole za granicami jest takie samo jak niebieskie.',
    `Niebieskie pole za granicami to szansa fałszywego alarmu = poziom istotności = ${pctText(F_ZERO.fa / 2)} + ${pctText(F_ZERO.fa / 2)} = ${pctText(F_ZERO.fa)}.`,
  ],
  explanation: `„Moc” przy zerowym efekcie to szansa alarmu, gdy nic się nie zmieniło, czyli poziom istotności: ${pctText(F_ZERO.power)}. Dlatego krzywa mocy nigdy nie schodzi do zera.`,
  demo: zeroDemo,
  reveal: (answer) => {
    const g = Number(answer), verdict = zeroVerdict(g);
    const comment = g <= 1 ? `„Moc” przy zerowym efekcie to szansa alarmu, czyli poziom istotności: ${pctText(F_ZERO.fa)} fałszywych alarmów zdarza się zawsze.`
      : verdict === 'trafione' ? 'Tak: dzwony się pokrywają, więc alarm zdarza się tak często jak fałszywy alarm.'
        : 'Dzwony się pokrywają, więc pomarańczowe pole za granicami równa się niebieskiemu — to poziom istotności.';
    return { truthText: pctText(F_ZERO.power), verdict, comment };
  },
  samples: { correct: F_ZERO.power, wrong: 0 },
};

// ───────────────────────────── 4. co podnosi moc ─────────────────────────────

const A_HIGH = TASK_ALPHAS[TASK_ALPHAS.length - 1];
const z4: ChoiceTask = {
  kind: 'wybor', id: '7.3-z4', title: 'Co podnosi moc', multiple: true,
  prompt: '**Co podnosi moc testu, nie zwiększając fałszywych alarmów?** Zaznacz wszystkie poprawne odpowiedzi.',
  options: [
    { id: 'sesje', text: 'Więcej sesji w każdej grupie.', correct: true, why: `Dzwony chudną, a ich środki zostają na miejscu, więc pomarańczowe pole za granicą rośnie. Granica idzie do środka razem z dzwonami, więc fałszywe alarmy zostają na ${fmtPct(ALPHA)}.` },
    { id: 'rozrzut', text: 'Mniejszy rozrzut, np. porównanie w obrębie jednej klasy sprzętu.', correct: true, why: 'Mniejsze odchylenie sesji daje węższe dzwony, tak samo jak więcej sesji. Jak robić to porządnie — lekcje 11.11 i 11.13.' },
    { id: 'prog', text: `Próg ${alphaText(A_HIGH)} zamiast ${alphaText(ALPHA)}.`, correct: false, why: `Kusi, bo moc rzeczywiście rośnie. Ale granica przysuwa się do zera i fałszywych alarmów jest wprost ${krotnie(A_HIGH / ALPHA)} więcej: ${fmtPct(A_HIGH)} zamiast ${fmtPct(ALPHA)}.` },
    { id: 'powtorka', text: 'Powtórzyć test na tych samych danych z innym ziarnem tasowania.', correct: false, why: 'Kusi, bo wynik trochę się zmieni. Ale te same dane dają ten sam wynik z dokładnością do szumu tasowań: dzwony się nie zmieniają, więc moc też nie. Wybieranie najlepszej z kilku powtórek podnosiłoby tylko fałszywe alarmy.' },
  ],
  hints: [
    'Szukaj zmian, które zwężają dzwony, a nie przesuwają granicy.',
    'Szerokość dzwonu = odchylenie sesji × √(1/sesje przed + 1/sesje po). Co ją zmniejsza?',
    `Zmniejsza ją więcej sesji i mniejsze odchylenie sesji. Próg ${alphaText(A_HIGH)} tylko przesuwa granicę (więcej fałszywych alarmów), a powtórka na tych samych danych niczego nie zmienia.`,
  ],
  explanation: 'Moc bez ceny w fałszywych alarmach dają tylko zmiany, które zwężają dzwony: więcej sesji albo mniejszy rozrzut. Przesuwanie granicy wymienia jeden błąd na drugi.',
  samples: { correct: ['sesje', 'rozrzut'], wrong: ['sesje', 'prog'] },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const B16_DIFF = -0.9, B16 = testOf(B16_DIFF, N, SD);
const E1 = 1;
const F1 = fieldsOf(-E1, N, SD, ALPHA), F1_LOW = fieldsOf(-E1, N, SD, A_LOW), N1 = sessionsFor(E1, SD, ALPHA), S1 = shown(N, SD, ALPHA);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.3-z5', title: 'Wniosek o buildzie 1.6',
  prompt: 'Analityk napisał wniosek o buildzie 1.6. **Wskaż błędne fragmenty.**',
  context: `Build 1.6: ${fmtInt(N)} + ${fmtInt(N)} sesji, różnica ${fmtNum(B16_DIFF, 1)} ms, p = ${fmtFixed(B16.p, 2)} (test z dzwonu). Odchylenie sesji ${fmtFixed(SD, 2)} ms.`,
  segments: [
    { id: 's1', text: `Moc testu przy efekcie ${fmtNum(E1)} ms i ${fmtInt(N)} sesjach to ok. ${fmtPct(F1.power / 100)}.`, isError: false,
      why: `Dobrze: efekt ${fmtNum(E1)} ms to ${fmtNum(E1)} / ${msText(S1.se, 3)} = ${fmtFixed(E1 / S1.se, 2)} szerokości od zera, a granica leży na ${fmtNum(S1.crit, 3)}; za granicą zostaje ${pctText(F1.power)} dzwonu.` },
    { id: 's2', text: 'Wynik nieistotny, więc build 1.6 na pewno nie przyspiesza.', isError: true,
      why: `Brak alarmu przy mocy ${pctText(F1.power)} niczego nie przesądza: prawdziwy efekt ${fmtNum(E1)} ms test przeoczyłby w ${pctText(F1.miss)} badań.` },
    { id: 's3', text: `Gdybyśmy obniżyli próg do ${alphaText(A_LOW)}, wniosek byłby pewniejszy.`, isError: true,
      why: `Niższy próg odsuwa granicę: moc spadłaby do ${pctText(F1_LOW.power)}, a przeoczeń byłoby jeszcze więcej. „Nieistotne” przy niższym progu znaczy jeszcze mniej.` },
    { id: 's4', text: `Żeby wykryć ${fmtNum(E1)} ms w ${fmtPct(TARGET_POWER)} przypadków, potrzeba kilkuset sesji na grupę.`, isError: false,
      why: `Dobrze: wychodzi ${fmtInt(N1)} sesji na grupę (jak to policzyć — lekcja 7.7).` },
  ],
  correctReasoning: `Przy ${fmtInt(N)} sesjach test ma tylko ${pctText(F1.power)} mocy dla efektu ${fmtNum(E1)} ms, więc wynik nieistotny nie mówi, że build nic nie daje. Obniżenie progu pogorszyłoby sprawę. Żeby rozstrzygnąć, trzeba ok. ${fmtInt(N1)} sesji na grupę albo testu „nie gorzej niż” (lekcja 7.12).`,
  hints: [
    'Sprawdź każdy fragment: czy wynika z danych, czy dopowiada więcej, niż test mówi?',
    'Nieistotny wynik przy niskiej mocy to brak informacji, a nie dowód braku efektu.',
    `Fragment 2 myli „nieistotne” z „zero” (moc tylko ${pctText(F1.power)}), fragment 3 myli niższy próg z pewniejszym wnioskiem (moc spadłaby do ${pctText(F1_LOW.power)}). Fragmenty 1 i 4 to poprawne rachunki.`,
  ],
  explanation: 'Błędne są fragmenty 2 i 3: oba traktują brak alarmu jak dowód braku efektu, a niski próg jak lekarstwo — tymczasem obniża on moc.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
