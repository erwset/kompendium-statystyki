import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ChoiceTask, Demo, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { ALPHA, BASE_CFG, DAYS, N_BEFORE, NAIVE_INDEP, NAIVE_ONE, OFFLINE, PER_DAY, SEQ_BOUND, STREAM_TASK, WORLDS, type World, type WorldCfg, countAlarms, drawWorlds, lookDays } from './model';
import { pathsScene, pctText } from './scene';

const A = fmtNum(ALPHA);
const SEQ = fmtNum(SEQ_BOUND, 4);

// ── zadanie 1: predykcja na innym układzie ──
export const T1_CFG: WorldCfg = { ...BASE_CFG, nBefore: 1000, perDay: 50 };
export const T1_WORLDS = 1000;
export const T1_RANGES = { hit: [16, 28], near: [10, 35] } as const;
interface T1State { worlds: World[]; alarms: number }
const t1Cache = new Map<number, T1State>();
export const t1Demo: Demo<T1State> = {
  params: [],
  init: (env) => {
    const hit = t1Cache.get(env.seed);
    if (hit) return hit;
    const worlds = drawWorlds(env.rng(STREAM_TASK), T1_CFG, T1_WORLDS);
    const st = { worlds, alarms: countAlarms(worlds, lookDays(DAYS), ALPHA) };
    t1Cache.set(env.seed, st);
    return st;
  },
  view: (s) => pathsScene({
    worlds: s.worlds.slice(0, WORLDS), days: DAYS, looks: [], rules: [{ value: ALPHA, label: `próg ${A}` }],
    caption: `Pierwsze ${fmtInt(WORLDS)} z ${fmtInt(T1_WORLDS)} światów bez efektu: ${fmtInt(T1_CFG.nBefore)} sesji „przed”, ${fmtInt(T1_CFG.perDay)} sesji „po” dziennie.`,
  }),
};
export function t1Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g >= T1_RANGES.hit[0] && g <= T1_RANGES.hit[1]) return 'trafione';
  return g >= T1_RANGES.near[0] && g <= T1_RANGES.near[1] ? 'blisko' : 'daleko';
}
const t1: PredictTask = {
  kind: 'predykcja', id: '7.10-z1', title: `Fałszywe alarmy po ${fmtInt(DAYS)} spojrzeniach`,
  prompt: `Build nic nie zmienia. Tym razem okres „przed” ma ${fmtInt(T1_CFG.nBefore)} sesji, a „po” dochodzi ${fmtInt(T1_CFG.perDay)} sesji dziennie. Analityk patrzy codziennie przez ${fmtInt(DAYS)} dni i staje przy pierwszym p < ${A}. **Ile procent światów bez efektu skończy się fałszywym sukcesem?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Pomyśl, co tu decyduje: ile razy analityk patrzy i jak bardzo kolejne spojrzenia dzielą dane.',
    `Jedno spojrzenie daje ${fmtPct(ALPHA)}, ${fmtInt(DAYS)} niezależnych testów dałoby ${fmtPct(NAIVE_INDEP / 100)}. Spojrzenia są powiązane, więc prawda leży między tymi liczbami.`,
    `Stosunek sesji „przed” do sesji z jednego dnia jest ten sam co w krokach: ${fmtInt(T1_CFG.nBefore)} / ${fmtInt(T1_CFG.perDay)} = ${fmtInt(T1_CFG.nBefore / T1_CFG.perDay)}, tak samo jak ${fmtInt(N_BEFORE)} / ${fmtInt(PER_DAY)} = ${fmtInt(N_BEFORE / PER_DAY)}. Ścieżki p zachowują się więc tak samo jak w krokach: ok. ${fmtPct(OFFLINE.rates[4])}.`,
  ],
  explanation: `Przy ${fmtInt(DAYS)} codziennych spojrzeniach fałszywy sukces pada w ok. ${fmtPct(OFFLINE.rates[4])} światów. Wynik nie zależy od samej liczby sesji, tylko od liczby spojrzeń i od tego, jak duży jest okres „przed” w porównaniu z jednym dniem „po”: tu ${fmtInt(T1_CFG.nBefore)} / ${fmtInt(T1_CFG.perDay)} = ${fmtInt(T1_CFG.nBefore / T1_CFG.perDay)}, dokładnie jak w krokach.`,
  demo: t1Demo,
  reveal: (answer, state) => {
    const s = state as T1State, g = Number(answer), verdict = t1Verdict(g);
    const comment = Math.abs(g - NAIVE_ONE) < 2
      ? `${fmtPct(ALPHA)} to obietnica testu przy jednym spojrzeniu. Tu analityk patrzy ${fmtInt(DAYS)} razy.`
      : Math.abs(g - NAIVE_INDEP) < 6
        ? `Tyle dałoby ${fmtInt(DAYS)} niezależnych testów. Spojrzenia dzielą dane, więc są powiązane i wynik jest dużo niższy.`
        : verdict === 'trafione'
          ? `Dobrze. Symulacja wielu światów daje ok. ${pctText(OFFLINE.rates[4])}, tyle co w krokach, bo stosunek „przed” do jednego dnia „po” jest ten sam.`
          : `Symulacja wielu światów daje ok. ${pctText(OFFLINE.rates[4])}: więcej niż ${fmtPct(ALPHA)}, mniej niż ${fmtPct(NAIVE_INDEP / 100)}.`;
    return { truthText: `${pctText(s.alarms / T1_WORLDS)} (${fmtInt(s.alarms)} z ${fmtInt(T1_WORLDS)} światów, w tym losowaniu)`, verdict, comment };
  },
  samples: { correct: 22, wrong: NAIVE_ONE },
};

// ── zadanie 2: wybór ──
const t2: ChoiceTask = {
  kind: 'wybor', id: '7.10-z2', title: `Co trzyma ${fmtPct(ALPHA)}`, multiple: true,
  prompt: `Build nic nie zmienia, test jak w lekcji. **Które postępowanie trzyma fałszywe alarmy na poziomie ok. ${fmtPct(ALPHA)}?** Zaznacz wszystkie.`,
  options: [
    { id: 'a', text: 'Liczebność ustalona z góry, jedno spojrzenie na końcu.', correct: true, why: `Jedno, z góry zaplanowane spojrzenie to dokładnie sytuacja, którą obiecuje poziom istotności: ${fmtPct(ALPHA)}.` },
    { id: 'b', text: `Codzienne spojrzenia ze stałym progiem ok. ${SEQ}, ustalonym przed startem.`, correct: true, why: `To test sekwencyjny: surowszy próg przy każdym z ${fmtInt(DAYS)} spojrzeń dobrano tak, żeby łącznie wyszło ${fmtPct(ALPHA)}.` },
    { id: 'c', text: `Codzienne spojrzenia z progiem ${A}, ale zatrzymanie dopiero przy dwóch kolejnych dniach z p < ${A}.`, correct: false, why: `Kusi, bo dwa dni z rzędu brzmią jak potwierdzenie. Ale sąsiednie dni dzielą prawie wszystkie sesje, więc drugi dzień mało co sprawdza, a szans jest nadal wiele: symulacja daje ok. ${fmtPct(OFFLINE.twoInRow)}.` },
    { id: 'd', text: 'Spojrzenia co tydzień zamiast codziennie.', correct: false, why: `Kusi, bo spojrzeń jest mniej. Ale trzy spojrzenia (dni 7, 14 i ${fmtInt(DAYS)}) to wciąż trzy szanse: symulacja daje ok. ${pctText(OFFLINE.weekly)}.` },
  ],
  hints: [
    'Liczy się, ile szans na alarm daje reguła i czy próg ustalono, zanim zobaczono dane.',
    'Dwie metody z czterech są poprawne; jedna z nich pozwala patrzeć codziennie.',
    `Jedno spojrzenie: ${fmtPct(ALPHA)}. Stała granica ${SEQ} przy ${fmtInt(DAYS)} spojrzeniach: łącznie ${fmtPct(OFFLINE.seq)}. Dwa dni z rzędu pod ${A}: ok. ${fmtPct(OFFLINE.twoInRow)}. Co tydzień: ok. ${pctText(OFFLINE.weekly)}.`,
  ],
  explanation: `Fałszywe alarmy trzymają tylko reguły ustalone z góry: jedno spojrzenie albo surowszy próg dla każdego spojrzenia (test sekwencyjny). Mniej spojrzeń czy „potwierdzanie” drugim dniem tylko zmniejsza szkodę.`,
  samples: { correct: ['a', 'b'], wrong: ['a', 'd'] },
};

// ── zadanie 3: Bonferroni na spojrzenia ──
export const T3_LOOKS = 5;
const t3: NumericTask = {
  kind: 'liczbowe', id: '7.10-z3', title: 'Bonferroni na spojrzenia',
  prompt: `Zespół patrzy na test ${fmtInt(T3_LOOKS)} razy (co ${fmtInt(DAYS / T3_LOOKS)} dni) i chce, żeby łączna szansa fałszywego alarmu nie przekroczyła ${fmtPct(ALPHA)}. Jaki próg dla każdego spojrzenia daje poprawka Bonferroniego?`,
  answer: ALPHA / T3_LOOKS, tolerance: 0.0005, answerText: fmtNum(ALPHA / T3_LOOKS, 4),
  mistakes: [
    { value: ALPHA / DAYS, tolerance: 0.0002, message: `To próg dla ${fmtInt(DAYS)} spojrzeń. Dzielimy przez liczbę spojrzeń w tym planie.` },
    { value: ALPHA, tolerance: 0.001, message: 'To zwykły próg bez poprawki. Przy kilku spojrzeniach trzeba go zaostrzyć.' },
    { value: ALPHA * T3_LOOKS, tolerance: 0.001, message: 'Poziom istotności pomnożony przez liczbę spojrzeń daje próg łagodniejszy, a ma być surowszy. Trzeba dzielić.' },
  ],
  hints: [
    'Poprawka Bonferroniego dzieli całą „pulę” fałszywych alarmów po równo między spojrzenia.',
    `Pula to ${A}; spojrzeń jest ${fmtInt(T3_LOOKS)}.`,
    `próg = ${A} / ${fmtInt(T3_LOOKS)} = ${fmtNum(ALPHA / T3_LOOKS, 4)}`,
  ],
  solution: [`próg Bonferroniego = poziom istotności / liczba spojrzeń = ${A} / ${fmtInt(T3_LOOKS)} = ${fmtNum(ALPHA / T3_LOOKS, 4)}`],
  explanation: `Ten próg jest bezpieczny przy dowolnym powiązaniu spojrzeń (Bonferroni nie zakłada niezależności — zabezpiecza się na najgorszy przypadek), ale tu za surowy: przy niezależnych spojrzeniach łączna szansa wyszłaby ok. ${fmtPct(1 - (1 - ALPHA / T3_LOOKS) ** T3_LOOKS, 1)}, a spojrzenia dzielą dane, są mocno powiązane i zapas rośnie. Test sekwencyjny daje próg łagodniejszy przy tej samej łącznej szansie.`,
  samples: { correct: fmtNum(ALPHA / T3_LOOKS, 4), wrong: fmtNum(ALPHA / DAYS, 4) },
};

// ── zadanie 4: znajdź błąd ──
const PLAN = 14, STOP = 4, P_STOP = 0.03;
const t4: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.10-z4', title: 'Notatka z wdrożenia',
  prompt: 'Przeczytaj notatkę i zaznacz zdania z błędem w rozumowaniu.',
  context: 'Notatka zespołu po wdrożeniu buildu 1.6 (test czasu klatki w Arenie, „przed” kontra „po”).',
  segments: [
    { id: 's1', text: `Planowaliśmy ${fmtInt(PLAN)} dni.`, isError: false, why: 'Plan ustalony z góry to dobry początek.' },
    { id: 's2', text: `Codziennie liczyliśmy test; w dniu ${fmtInt(STOP)} p = ${fmtNum(P_STOP)}, więc zakończyliśmy zbieranie i ogłosiliśmy poprawę.`, isError: true, why: `To podglądanie wyników: zatrzymanie przy pierwszym p < ${A} podnosi fałszywe alarmy wysoko ponad ${fmtPct(ALPHA)}.` },
    { id: 's3', text: `Test na ${fmtInt(STOP)} dniach ma niższą moc, ale skoro wyszło istotnie, moc nie ma znaczenia.`, isError: true, why: 'Przy niskiej mocy istotny wynik częściej jest fałszywym alarmem, a gdy efekt jest prawdziwy, wychodzi zawyżony (lekcje 7.2 i 7.7). Wczesny sukces przy małej liczbie sesji to właśnie taki wynik.' },
    { id: 's4', text: 'Następnym razem ustalimy próg dla codziennych spojrzeń przed wdrożeniem.', isError: false, why: 'To test sekwencyjny: surowszy próg ustalony z góry pozwala patrzeć codziennie.' },
  ],
  hints: [
    'Szukaj miejsc, w których decyzję podjęto po zobaczeniu danych.',
    'Błędy są dwa: jeden dotyczy zatrzymania, drugi tego, co znaczy istotny wynik przy małej liczbie sesji.',
    `Zdanie 2 to podglądanie (stop przy pierwszym p < ${A}). Zdanie 3 ignoruje, że wczesny istotny wynik przy niskiej mocy częściej jest fałszywy albo zawyżony.`,
  ],
  correctReasoning: `Plan ${fmtInt(PLAN)} dni był dobry; trzeba było spojrzeć raz, po ${fmtInt(PLAN)} dniach, albo z góry ustalić surowszy próg dla codziennych spojrzeń. Wynik z dnia ${fmtInt(STOP)} nie jest dowodem poprawy: przy podglądaniu fałszywe alarmy padają najczęściej właśnie w pierwszych dniach, gdy „po” ma mało sesji.`,
  explanation: `Błędne są zdania 2 i 3: zatrzymanie przy pierwszym p < ${A} to podglądanie, a istotny wynik przy niskiej mocy nie jest mocnym dowodem.`,
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [t1, t2, t3, t4];
