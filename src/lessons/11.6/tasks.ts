import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import {
  ALPHA, BASE, type Config, DAYS, DEFAULT_SEED_116, type History, OFFLINE, PER_DAY, PHI, PHI_STRONG, STREAM_HIST, STREAM_SIM, type Sim, drawHistory, effectiveDays, per100Verdict, rateOf, simulate,
} from './model';
import { CAM_TOP, pctOf, scene, topActors } from './scene';

// ── zadanie 1: predykcja na scenie ──
export const TASK_CFG: Config = { ...BASE, phi: PHI_STRONG };
interface TaskState { hist: History; sim: Sim }
const strongDemo: Demo<TaskState> = {
  params: [],
  init: (env) => ({ hist: drawHistory(TASK_CFG, env.rng(STREAM_HIST)), sim: simulate(TASK_CFG, env.rng(STREAM_SIM)) }),
  view: (s) => scene(topActors(s.hist, { date: null, dots: true }), `Jedna historia z pamięcią szumu dnia ${fmtNum(PHI_STRONG)}: sąsiednie dni są do siebie bardzo podobne.`, undefined, CAM_TOP),
};
const effStrong = effectiveDays(DAYS, PHI_STRONG);
const truthOf = (s: TaskState): number => rateOf(s.sim.dni) * 100;
const SAMPLE_Z1 = Math.round(truthOf(strongDemo.init(makeEnv(DEFAULT_SEED_116, {}))));
const z1: PredictTask = {
  kind: 'predykcja', id: '11.6-z1', title: 'Silna pamięć dni',
  prompt: `Ustawienia: test na średnich dziennych, pamięć szumu dnia ${fmtNum(PHI_STRONG)}, rytm tygodniowy włączony, bez trendu. Każde losowanie to nowy świat bez zmiany i losowa fałszywa data. **W ilu fałszywych datach na 100 test na średnich dziennych da p < 0,05?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: 'na 100' },
  hints: [
    'Średnie dzienne usuwają wspólny szum sesji jednego dnia, ale nie podobieństwo sąsiednich dni.',
    `Przy pamięci ${fmtNum(PHI)} test na dniach dawał ok. ${pctOf(OFFLINE.days)}. Silniejsza pamięć znaczy mniej niezależnych dni.`,
    `Efektywna liczba dni = ${fmtInt(DAYS)} × (1 − ${fmtNum(PHI_STRONG)}) / (1 + ${fmtNum(PHI_STRONG)}) ≈ ${fmtFixed(effStrong, 1)} zamiast ${fmtInt(DAYS)}. Test liczy wszystkie dni jako niezależne, więc jego błąd jest wyraźnie za mały: offline wychodzi ok. ${fmtInt(Math.round(OFFLINE.phiStrongDays * 100))} na 100.`,
  ],
  explanation: `Silniejsza pamięć dni = mniej niezależnych informacji. [[efektywna liczebność|Efektywna liczba]] dni przy pamięci ${fmtNum(PHI_STRONG)}: ${fmtInt(DAYS)} × (1 − ${fmtNum(PHI_STRONG)}) / (1 + ${fmtNum(PHI_STRONG)}) ≈ ${fmtFixed(effStrong, 1)} według wzoru z lekcji 10.2 (w przybliżeniu: średnie dni mają też niezależny szum sesji, więc niezależnych dni jest naprawdę trochę więcej). Test na dniach liczy jednak wszystkie ${fmtInt(DAYS)}.`,
  reveal: (answer, state) => {
    const truth = truthOf(state as TaskState), g = Number(answer), verdict = per100Verdict(g, truth, 12, 8, 17);
    const comment = g <= 12 && verdict === 'daleko'
      ? `5 obiecuje próg, a ok. 10 dawała pamięć ${fmtNum(PHI)}. Przy pamięci ${fmtNum(PHI_STRONG)} niezależnych dni jest dużo mniej: według wzoru z lekcji 10.2 ok. ${fmtFixed(effStrong, 1)} zamiast ${fmtInt(DAYS)}.`
      : `Silniejsza pamięć dni = mniej niezależnych informacji (ok. ${fmtFixed(effStrong, 1)} dnia z ${fmtInt(DAYS)} według wzoru z lekcji 10.2).`;
    return { truthText: `${fmtInt(Math.round(truth))} na 100`, verdict, comment };
  },
  demo: strongDemo,
  samples: { correct: SAMPLE_Z1, wrong: 5 },
};

// ── zadanie 2: kolejność ──
const z2: OrderTask = {
  kind: 'kolejnosc', id: '11.6-z2', title: 'Test A/A w czasie na własnej historii',
  prompt: 'Ułóż kroki testu A/A w czasie na własnej historii w kolejności wykonania.',
  items: [
    { id: 'okres', text: 'Wybierz okres, w którym na pewno nic nie wdrożono (dziennik zmian).', why: 'Tylko wtedy każdy „efekt” jest fałszywym alarmem — znamy prawidłową odpowiedź.' },
    { id: 'metoda', text: 'Ustal metodę dokładnie tak, jak użyjesz jej na wdrożeniu (jednostka, okna, test).', why: 'Kalibrujemy konkretną metodę; inna jednostka albo inne okna mają inny odsetek fałszywych alarmów.' },
    { id: 'daty', text: 'Wybierz wiele fałszywych dat w tym okresie, z zapasem z każdej strony.', why: 'Jedna data to nie odsetek; zapas daje każdemu okresowi dość dni.' },
    { id: 'p', text: 'Dla każdej daty policz wynik i wartość p.', why: 'Każda data to jeden test A/A.' },
    { id: 'odsetek', text: 'Policz odsetek dat z p < 0,05.', why: 'To odsetek fałszywych alarmów metody na tej historii.' },
    { id: 'porownaj', text: 'Porównaj z 5%: jeśli wyraźnie więcej, popraw metodę, zanim uwierzysz wynikowi z prawdziwej daty.', why: 'Próg obiecuje 5%; metoda, która alarmuje częściej, nie odróżni wdrożenia od dryfu metryki.' },
  ],
  hints: ['Zacznij od danych, na których znasz prawidłową odpowiedź.', 'Metodę ustal przed liczeniem — potem już tylko ją powtarzasz na wielu datach.', 'Okres bez zmian → metoda → wiele dat → p dla każdej → odsetek → porównanie z 5%.'],
  explanation: 'Najpierw dane bez zmiany i ustalona metoda, potem wiele fałszywych dat, wartości p, odsetek i porównanie z obietnicą progu.',
  samples: { correct: ['okres', 'metoda', 'daty', 'p', 'odsetek', 'porownaj'], wrong: ['daty', 'okres', 'metoda', 'p', 'odsetek', 'porownaj'] },
};

// ── zadanie 3: liczbowe ──
export const Z3_DATES = 120, Z3_ALARMS = 42;
const z3Rate = Z3_ALARMS / Z3_DATES, z3Ratio = z3Rate / ALPHA;
const z3: NumericTask = {
  kind: 'liczbowe', id: '11.6-z3', title: 'Ile razy więcej niż obiecuje próg',
  prompt: `Test A/A w czasie: ${fmtInt(Z3_DATES)} fałszywych dat, w ${fmtInt(Z3_ALARMS)} z nich p < 0,05. Ile razy częściej, niż obiecuje próg 5%, metoda daje fałszywy alarm?`,
  answer: z3Ratio, tolerance: 0.05, answerText: `${fmtNum(z3Ratio)} razy`,
  mistakes: [
    { value: z3Rate, tolerance: 0.005, message: 'To odsetek fałszywych alarmów, a pytanie jest o krotność względem progu.' },
    { value: z3Rate * 100, tolerance: 0.5, message: 'To odsetek w procentach. Krotność to odsetek podzielony przez próg.' },
  ],
  hints: ['Najpierw policz, jaka część fałszywych dat dała alarm.', `${fmtInt(Z3_ALARMS)} / ${fmtInt(Z3_DATES)} = ${fmtNum(z3Rate)}.`, `krotność = odsetek / próg = ${fmtNum(z3Rate)} / ${fmtNum(ALPHA)} = ${fmtNum(z3Ratio)}`],
  solution: [`odsetek fałszywych alarmów = ${fmtInt(Z3_ALARMS)} / ${fmtInt(Z3_DATES)} = ${fmtNum(z3Rate)}`, `krotność = odsetek / próg = ${fmtNum(z3Rate)} / ${fmtNum(ALPHA)} = ${fmtNum(z3Ratio)}`],
  explanation: `Metoda alarmuje ${fmtNum(z3Ratio)} razy częściej, niż obiecuje próg — wynik z prawdziwej daty nic nie znaczy, dopóki metoda nie zostanie poprawiona.`,
  samples: { correct: fmtNum(z3Ratio), wrong: fmtNum(z3Rate) },
};

// ── zadanie 4: znajdź błąd ──
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '11.6-z4', title: 'Potwierdzony efekt buildu?',
  prompt: 'Które zdania raportu są błędne?',
  context: '„Po buildzie 1.6 porównałem 3 000 sesji z tygodnia przed z 3 000 z tygodnia po: −0,4 ms, p = 0,002.”',
  segments: [
    { id: 's1', text: 'Porównałem pełne tygodnie, więc rytm tygodniowy się znosi.', isError: false, why: 'Dobrze: pełny tydzień w każdym okresie ma ten sam skład dni, więc rytm nie przesuwa różnicy.' },
    { id: 's2', text: 'p = 0,002 znaczy, że taki wynik bez zmiany zdarzyłby się dwa razy na tysiąc.', isError: true, why: 'To prawda tylko w świecie, w którym sesje są niezależne. W porównaniu przed/po fałszywe alarmy zdarzają się w dziesiątkach procent dat — trzeba to sprawdzić testem A/A w czasie.' },
    { id: 's3', text: 'Ten sam test na 8 fałszywych datach z historii dał p < 0,05 cztery razy.', isError: false, why: 'Dobrze: to właśnie sprawdzian metody na własnej historii.' },
    { id: 's4', text: 'Mimo to uznaję wynik za potwierdzony, bo 3 000 sesji to dużo.', isError: true, why: 'Liczba sesji nie usuwa wspólnego szumu dni ani trendu; więcej sesji tylko zmniejsza błąd liczony przez test.' },
  ],
  correctReasoning: 'Sprawdzian dał alarm w 4 z 8 fałszywych dat, czyli metoda alarmuje mniej więcej co drugi raz bez żadnej zmiany. Wartość p = 0,002 jest policzona dla niezależnych sesji i tu nie znaczy „dwa razy na tysiąc”. Trzeba zmienić metodę (dni zamiast sesji, model czasu, grupa porównawcza) i powtórzyć sprawdzian.',
  hints: ['Dla jakiego świata policzona jest wartość p?', 'Co mówi wynik 4 na 8 z fałszywych dat?', 'Błędne są: odczytanie p = 0,002 dosłownie i wiara, że liczba sesji naprawia problem.'],
  explanation: 'Wartość p z naiwnego testu zakłada niezależne sesje, a sprawdzian na fałszywych datach pokazał alarm w połowie dat. Liczba sesji tego nie zmienia.',
  samples: { correct: ['s2', 's4'], wrong: ['s1', 's2'] },
};

// ── zadanie 5: wybór ──
const z5: ChoiceTask = {
  kind: 'wybor', id: '11.6-z5', title: 'Co najbardziej pomoże',
  prompt: 'Co najbardziej obniży fałszywe alarmy naiwnego testu przed/po w Arenie?',
  options: [
    { id: 'dni', text: 'Przejście z sesji na średnie dzienne.', correct: true, why: `Test liczy wtedy dni, a nie sesje, które dzielą szum dnia. Offline odsetek spada z ok. ${pctOf(OFFLINE.sessions)} do ok. ${pctOf(OFFLINE.days)}.` },
    { id: 'wiecej', text: 'Dwa razy więcej sesji na dzień.', correct: false, why: `Kusi, bo więcej danych brzmi pewniej. Ale wspólny szum dnia zostaje, a test robi się pewniejszy siebie: offline przy ${fmtInt(2 * PER_DAY)} sesjach dziennie ok. ${pctOf(OFFLINE.doubled)} fałszywych alarmów.` },
    { id: 'prog', text: 'Próg p < 0,01 zamiast 0,05.', correct: false, why: `Kusi, bo surowiej. Ale błąd testu nadal jest za mały: offline p < 0,01 wychodzi w ok. ${pctOf(OFFLINE.strict01)} fałszywych dat, wielokrotnie więcej niż 1%.` },
    { id: 'permutacja', text: 'Test permutacyjny zamiast testu t Welcha.', correct: false, why: 'Kusi, bo „bez założeń”. Ale tasowanie pojedynczych sesji zakłada tę samą [[wymienialność]] co test t — wynik jest podobny.' },
  ],
  hints: ['Szukaj zmiany, która usuwa przyczynę, a nie tylko zmienia próg.', 'Główna przyczyna: sesje jednego dnia dzielą szum dnia.', `Średnie dzienne: offline ok. ${pctOf(OFFLINE.days)} zamiast ok. ${pctOf(OFFLINE.sessions)}.`],
  explanation: 'Największa część problemu to sesje liczone jak niezależne. Średnie dzienne to naprawiają; więcej sesji, surowszy próg ani tasowanie sesji — nie.',
  samples: { correct: ['dni'], wrong: ['wiecej'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
