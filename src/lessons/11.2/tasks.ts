import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { ChoiceTask, Demo, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { mean } from '../../stats/describe';
import { BUILD, DEFAULT_SEED_X, TASK3, TASK3_EXPECTED, TASK3_GAP, type World, r2, task3Verdict, task3World } from './model';
import { F_TASK, domainOf, flatScene } from './scene';
import { makeEnv } from '../../engine/env';

// ── zadanie 1: co udaje świat bez zmiany ──
const z1: MethodTask = {
  kind: 'dobierz-metode', id: '11.2-z1-zastepstwo', title: 'Co udaje świat bez zmiany',
  prompt: '**Do każdego badania dobierz, co w nim zastępuje świat bez zmiany.**',
  options: [
    { id: 'okres', label: 'okres przed w tej samej strefie' },
    { id: 'losowa', label: 'grupa losowo wstrzymana w tym samym czasie' },
    { id: 'strefa', label: 'inna strefa bez zmiany w tym samym czasie' },
    { id: 'linia', label: 'linia przedłużona z okresu przed' },
    { id: 'jednostki', label: 'te same jednostki zmierzone przed zmianą' },
  ],
  scenarios: [
    { id: 'a', text: 'Porównujemy czas klatki w Arenie z 2 tygodni przed i 2 tygodni po buildzie.', correct: 'okres',
      why: 'Zastępstwem są dni sprzed wdrożenia. Założenie: bez buildu Arena stałaby w miejscu (bez trendu, sezonu i innych zdarzeń).' },
    { id: 'b', text: `10% graczy (wybranych skrótem identyfikatora) zostało na buildzie 1.5 przez miesiąc, reszta dostała ${BUILD}.`, correct: 'losowa',
      why: 'Zastępstwem są gracze wstrzymani w tych samych dniach. Założenie: skrót identyfikatora działa jak losowanie, więc grupy różnią się tylko buildem.' },
    { id: 'c', text: 'Zmiana oświetlenia objęła tylko Galerię; porównujemy zmianę w Galerii ze zmianą w Holu w tych samych tygodniach.', correct: 'strefa',
      why: 'Zastępstwem jest Hol. Założenie: bez zmiany oświetlenia Galeria zmieniałaby się tak samo jak Hol.' },
    { id: 'd', text: 'Dopasowujemy prostą z rytmem tygodniowym do 8 tygodni przed i patrzymy, ile obserwacje po odstają.', correct: 'linia',
      why: 'Zastępstwem jest przedłużona linia. Założenie: trend i rytm tygodniowy trwałyby dalej tak jak przed zmianą.' },
    { id: 'e', text: 'Tych samych 200 graczy mierzymy tydzień przed i tydzień po.', correct: 'jednostki',
      why: 'Zastępstwem są ci sami gracze tydzień wcześniej. Założenie: sami z siebie gracze w tydzień by się nie zmienili (ani sprzęt, ani nawyki, ani pora roku).' },
  ],
  hints: [
    'W każdym badaniu zapytaj: z czym porównujemy wynik po zmianie?',
    'Dwa badania porównują z czymś w tych samych dniach (inni gracze albo inna strefa); trzy porównują z czasem sprzed zmiany.',
    'a: okres przed; b: grupa losowo wstrzymana; c: inna strefa; d: linia przedłużona; e: te same jednostki.',
  ],
  explanation: 'Każde badanie przed/po coś podstawia w miejsce niewidocznego świata bez zmiany. Pytanie o metodę to pytanie, co trzeba założyć, żeby to podstawienie było dobre.',
  samples: { correct: { a: 'okres', b: 'losowa', c: 'strefa', d: 'linia', e: 'jednostki' }, wrong: { a: 'okres', b: 'losowa', c: 'strefa', d: 'okres', e: 'jednostki' } },
};

// ── zadanie 2: efekt przyczynowy z trzech liczb ──
export const Z2 = { pre: 10.4, post: 9.95, cf: 10.15 } as const;
const Z2_ANSWER = r2(Z2.post - Z2.cf), Z2_NAIVE = r2(Z2.post - Z2.pre), Z2_DRIFT = r2(Z2.cf - Z2.pre);
const f2 = (x: number): string => fmtFixed(x, 2);
const z2: NumericTask = {
  kind: 'liczbowe', id: '11.2-z2-efekt', title: 'Efekt w Tarasie', unit: 'ms',
  prompt: `W symulacji Tarasu średnia przed zmianą wynosi ${f2(Z2.pre)} ms, średnia po ${f2(Z2.post)} ms, a średnia tych samych dni „po” w świecie bez zmiany ${f2(Z2.cf)} ms. **Ile wynosi efekt przyczynowy zmiany (ms)?**`,
  answer: Z2_ANSWER, tolerance: 0.005, answerText: `${f2(Z2_ANSWER)} ms`,
  mistakes: [
    { value: Z2_NAIVE, message: 'To po − przed: porównanie z innym okresem, a nie ze światem bez zmiany.' },
    { value: Z2_DRIFT, message: 'To zmiana, która i tak by zaszła: świat bez zmiany − przed. Efekt porównuje obserwowane „po” ze światem bez zmiany.' },
  ],
  hints: [
    'Efekt porównuje te same dni w dwóch światach.',
    'Potrzebne są dwie liczby: obserwowane „po” i świat bez zmiany „po”. Średnia przed nie wchodzi do rachunku.',
    `efekt = ${f2(Z2.post)} − ${f2(Z2.cf)} = ${f2(Z2_ANSWER)} ms`,
  ],
  solution: [
    'efekt przyczynowy = średnia po w świecie, który się wydarzył − średnia tych samych dni w świecie bez zmiany',
    `efekt = ${f2(Z2.post)} − ${f2(Z2.cf)} = ${f2(Z2_ANSWER)} ms`,
    `Dla porównania: po − przed = ${f2(Z2.post)} − ${f2(Z2.pre)} = ${f2(Z2_NAIVE)} ms, z czego ${f2(Z2_DRIFT)} ms zaszłoby i tak.`,
  ],
  explanation: `Naiwne po − przed (${f2(Z2_NAIVE)} ms) zawyża poprawę, bo świat bez zmiany sam spadł o ${fmtNum(-Z2_DRIFT, 2)} ms.`,
  samples: { correct: f2(Z2_ANSWER), wrong: f2(Z2_NAIVE) },
};

// ── zadanie 3: zerowy build przy rosnącym trendzie ──
interface T3 { world: World; naive: number }
const naiveOf = (w: World): number => mean(w.observed.slice(w.deploy)) - mean(w.observed.slice(0, w.deploy));
const nanOutside = (y: readonly number[], a: number, b: number): number[] => y.map((x, t) => (t >= a && t < b ? x : NaN));
const t3Demo: Demo<T3> = {
  params: [],
  init: (env) => { const world = task3World(env); return { world, naive: naiveOf(world) }; },
  view: (s) => flatScene({
    f: F_TASK, n: s.world.n, deploy: s.world.deploy, domain: domainOf(s.world.observed),
    lines: [{ key: 'przed', values: nanOutside(s.world.observed, 0, s.world.deploy), color: 'blue' }, { key: 'po', values: nanOutside(s.world.observed, s.world.deploy, s.world.n), color: 'orange' }],
    caption: `Build bez żadnego efektu, trend ${fmtSigned(TASK3.trend, 2)} ms dziennie, ${fmtInt(TASK3.deploy)} dni przed i ${fmtInt(TASK3.post)} po.`,
  }),
};
const T3_SAMPLE = naiveOf(task3World(makeEnv(DEFAULT_SEED_X, {})));
const z3: PredictTask = {
  kind: 'predykcja', id: '11.2-z3-zerowy', title: 'Raport o buildzie, który nic nie robi',
  prompt: `Symulacja: build nie zmienia niczego (prawdziwy efekt 0), ale klatka powoli się wydłuża o ${fmtNum(TASK3.trend, 2)} ms dziennie. Wdrożenie w dniu ${fmtInt(TASK3.deploy)}, okna po ${fmtInt(TASK3.deploy)} dni przed i po. **Co pokaże raport „średnia po − średnia przed”?** Wpisz liczbę w ms (ujemna = poprawa).`,
  input: { type: 'number', min: -2, max: 2, step: 0.01, unit: 'ms', format: (v) => `${fmtSigned(v, 2)} ms` },
  hints: [
    'Prawdziwy efekt jest zerowy, ale świat bez zmiany nie stoi w miejscu.',
    'Średnia okresu leży mniej więcej w jego środku. Ile dni dzieli środek okresu przed od środka okresu po?',
    `po − przed ≈ trend × odstęp środków = ${fmtNum(TASK3.trend, 2)} × ${fmtInt(TASK3_GAP)} = ${f2(TASK3_EXPECTED)} ms (plus szum tego losowania)`,
  ],
  explanation: 'Zerowy build „pogorszył” klatkę, bo świat bez zmiany sam szedł w górę. Raport po − przed mierzy efekt razem ze zmianą, która i tak by zaszła.',
  demo: t3Demo,
  reveal: (answer, state) => {
    const s = state as T3, g = Number(answer), verdict = task3Verdict(g, s.naive);
    const comment = Math.abs(g) < 0.2
      ? `Efektu nie ma, ale raport nie pokaże zera: świat bez zmiany rośnie o ${fmtNum(TASK3.trend, 2)} ms dziennie, a środki okresów dzieli ${fmtInt(TASK3_GAP)} dni.`
      : verdict === 'trafione'
        ? `Tak: trend × odstęp środków = ${fmtNum(TASK3.trend, 2)} × ${fmtInt(TASK3_GAP)} = ${f2(TASK3_EXPECTED)} ms; resztę różnicy, w górę albo w dół, robi szum tego losowania. Zerowy build „pogorszył” klatkę.`
        : `Raport mierzy przesunięcie świata bez zmiany: trend × odstęp środków okresów = ${fmtNum(TASK3.trend, 2)} × ${fmtInt(TASK3_GAP)} = ${f2(TASK3_EXPECTED)} ms, plus szum.`;
    return { truthText: `${fmtSigned(s.naive, 2)} ms (w tym losowaniu)`, verdict, comment };
  },
  samples: { correct: r2(T3_SAMPLE), wrong: 0 },
};

// ── zadanie 4: dlaczego nie można zmierzyć świata bez zmiany ──
const z4: ChoiceTask = {
  kind: 'wybor', id: '11.2-z4-dlaczego', title: 'Dlaczego nie da się zmierzyć',
  prompt: '**Dlaczego nie można po prostu zmierzyć świata bez zmiany w Arenie po wdrożeniu?**',
  options: [
    { id: 'raz', text: 'Te same dni w Arenie zdarzyły się tylko raz, z buildem; drugiego przebiegu nie ma.', correct: true,
      why: 'Tak. To [[podstawowy problem wnioskowania przyczynowego]]: dla tych samych dni i sesji widzimy tylko jeden z dwóch wyników.' },
    { id: 'pomiar', text: 'Bo telemetria przed wdrożeniem była zbierana inaczej.', correct: false,
      why: 'Kusi, bo bywa prawdą. Ale to inny problem (zmiana pomiaru, lekcja 11.4); nawet przy idealnie tym samym pomiarze drugiego świata nie ma.' },
    { id: 'malo', text: 'Bo jest za mało sesji.', correct: false,
      why: 'Kusi, bo więcej danych zwykle pomaga. Ale nawet miliard sesji pochodzi z jednego świata, tego z buildem.' },
    { id: 'sklad', text: 'Bo build zmienia skład graczy.', correct: false,
      why: 'Kusi, bo czasem tak bywa. Ale nawet przy tym samym składzie drugi świat po prostu nie istnieje.' },
  ],
  hints: [
    'Pomyśl, czy dałoby się to naprawić lepszym pomiarem albo większą liczbą sesji.',
    'Trzy odpowiedzi opisują kłopoty, które da się zmniejszyć. Jedna opisuje coś, czego nie naprawi żadna ilość danych.',
    'Dni po wdrożeniu przebiegły tylko z buildem. Świata, w którym te same dni przebiegły bez buildu, nie ma w żadnych danych.',
  ],
  explanation: 'Świat bez zmiany zawsze trzeba czymś zastąpić: dniami sprzed zmiany, inną strefą, przedłużoną linią albo losowo wstrzymaną grupą.',
  samples: { correct: ['raz'], wrong: ['malo'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
