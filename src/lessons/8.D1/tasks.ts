/**
 * Lekcja 8.D1 — zadania: trzy stałe (fabryki szablonu karty) + predykcja na scenie i wybór.
 * Liczby liczone tutaj z tych samych funkcji co w krokach (żadnych wyników na sztywno).
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { breakAssumptionTask, byHandTask, findErrorTask, flatCamera, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, PredictTask, Task } from '../../engine/types';
import { fSf } from '../../stats/dist';
import { oneWayAnova } from '../../stats/htest';
import { ALPHA, BUILDS, BUILD_LABELS, DOMAIN, GROUPS, STREAM_Z3, Z3_BIG, Z3_BIG_GROUPS, Z3_SD, Z3_SMALL, Z3_SMALL_SD, Z3_THRESHOLD, Z3_WORLDS, Z4_BUILD, parts, shiftedGroups, unequalSpreadRates } from './model';
import { SPLIT_POSE, flatLanes } from './scene';

// ───────────────────────────── stałe 1: policz F ręcznie ─────────────────────────────

const Z1 = { A: [18, 19, 20], B: [19, 21, 23], C: [22, 23, 24] };
const z1Groups = [Z1.A, Z1.B, Z1.C];
const z1 = parts(z1Groups);
const z1r = oneWayAnova(z1Groups);
const n1 = (xs: number[]): string => xs.map((v) => fmtInt(v)).join(', ');

const byHand = byHandTask({
  id: '8.D1-z1',
  title: 'Policz F ręcznie',
  prompt: `Trzy buildy po ${fmtInt(Z1.A.length)} sesje: A ${n1(Z1.A)}; B ${n1(Z1.B)}; C ${n1(Z1.C)} ms. Ile wynosi F analizy wariancji?`,
  result: z1r,
  digits: 1,
  tolerance: 0.05,
  solution: [
    `Średnie grup: ${z1.means.map((m) => fmtNum(m)).join(', ')}; średnia ogólna ${fmtNum(z1.grand)}.`,
    `Suma kwadratów między = ${fmtInt(z1.sizes[0])} × (${z1.means.map((m) => `(${fmtNum(m)} − ${fmtNum(z1.grand)})²`).join(' + ')}) = ${fmtInt(z1.sizes[0])} × ${fmtNum(z1.meanDevSq)} = ${fmtNum(z1.between)}.`,
    `Suma kwadratów wewnątrz = ${z1.withinByGroup.map((v) => fmtNum(v)).join(' + ')} = ${fmtNum(z1.within)}.`,
    `Średni kwadrat między = ${fmtNum(z1.between)} / ${fmtInt(z1.dfBetween)} = ${fmtNum(z1.msBetween)}; wewnątrz = ${fmtNum(z1.within)} / ${fmtInt(z1.dfWithin)} = ${fmtNum(z1.msWithin)}.`,
    `F = ${fmtNum(z1.msBetween)} / ${fmtNum(z1.msWithin)} = ${fmtFixed(z1.F, 1)}.`,
  ],
  mistakes: [
    { value: z1.between / z1.within, message: 'To iloraz sum kwadratów. Każdą sumę trzeba najpierw podzielić przez jej stopnie swobody.' },
    { value: z1.msBetween / (z1.within / (z1.sizes.reduce((a, b) => a + b, 0))), message: 'Sumę wewnątrz podzieliłeś przez liczbę wszystkich sesji. Stopnie swobody wewnątrz to sesje minus grupy.' },
    { value: z1.between / z1Groups.length / z1.msWithin, message: 'Sumę między podzieliłeś przez liczbę grup. Stopnie swobody między to grupy minus 1.' },
  ],
  hints: [
    'Zacznij od średnich trzech grup i średniej ogólnej.',
    `Sumy kwadratów: między ${fmtNum(z1.between)}, wewnątrz ${fmtNum(z1.within)}.`,
    `Podziel przez ${fmtInt(z1.dfBetween)} i ${fmtInt(z1.dfWithin)}, potem ${fmtNum(z1.msBetween)} / ${fmtNum(z1.msWithin)} = ${fmtFixed(z1.F, 1)}.`,
  ],
  explanation: `Średni kwadrat między jest ${fmtFixed(z1.F, 1)} raza większy niż średni kwadrat wewnątrz. Przy ${fmtInt(z1.dfBetween)} i ${fmtInt(z1.dfWithin)} stopniach swobody p = ${fmtP(z1r.pValue)}.`,
});

// ───────────────────────────── stałe 2: znajdź błąd ─────────────────────────────

const E_ZONES = 5;
const E_N = 30;
const E_F = 3.1;
const E_FRAMES = 1_200_000;
const eDf1 = E_ZONES - 1;
const eDf2 = E_ZONES * E_N - E_ZONES;
const eEta = (E_F * eDf1) / (E_F * eDf1 + eDf2);

const findError = findErrorTask({
  id: '8.D1-z2',
  context: 'Notatka analityka po porównaniu czasu klatki w strefach Stacji.',
  segments: [
    { text: `${fmtInt(E_ZONES)} stref, średni czas klatki z ${fmtInt(E_N)} sesji w każdej; analiza wariancji: F = ${fmtNum(E_F, 1)}, p = ${fmtP(fSf(E_F, eDf1, eDf2))}.`, isError: false, why: 'Dobrze: kilka grup niezależnych sesji, jeden test na pytanie „czy któraś strefa odstaje”.' },
    { text: 'Najwolniejsza jest Arena, co potwierdza F.', isError: true, why: 'F mówi tylko, że średnie nie są wszystkie równe. Która strefa odstaje, sprawdzają porównania po fakcie (zob. 8.D4).' },
    { text: `Liczyłem na ${fmtInt(E_FRAMES)} klatek, a nie na sesjach, bo daje to większą moc.`, isError: true, why: 'Klatki jednej sesji nie są niezależne — jednostką jest sesja. Liczenie po klatkach fałszywie zaniża szum (zob. 12.1: [[pseudoreplikacja]]).' },
    { text: `Obok p podaję eta kwadrat ${fmtFixed(eEta, 2)}.`, isError: false, why: 'Dobrze: eta kwadrat mówi, jaka część rozrzutu przypada na różnice między strefami.' },
  ],
  correctReasoning: 'F pozwala powiedzieć tylko „któraś strefa odstaje”; wskazanie Areny wymaga porównań po fakcie. Analizę liczymy na średnich sesji, nie na klatkach.',
  hints: ['Na jakie pytanie odpowiada F: „czy któraś” czy „która”?', 'Co jest jednostką w analizie wariancji — klatka czy sesja?', 'Błędne są zdania o Arenie i o liczeniu na klatkach.'],
  explanation: 'Dwa typowe skróty: czytanie F jak wskazania konkretnej grupy i sztuczne mnożenie danych przez liczenie klatek zamiast sesji.',
});

// ───────────────────────────── stałe 3: złam założenie równych rozrzutów ─────────────────────────────

const ratesMemo = new Map<number, number[]>();
const ratesFor = (env: Env): number[] => {
  let r = ratesMemo.get(env.seed);
  if (!r) (r = unequalSpreadRates(env.rng(STREAM_Z3))), ratesMemo.set(env.seed, r);
  return r;
};
const sdText = (v: number): string => `${fmtNum(v, 1)} ms`;

const breakAssumption = breakAssumptionTask({
  id: '8.D1-z3',
  prompt: `Świat bez efektu: ${fmtInt(Z3_BIG_GROUPS)} buildy po ${fmtInt(Z3_BIG)} sesji (odchylenie ${sdText(Z3_SD)}) i jeden build testowy z ${fmtInt(Z3_SMALL)} sesjami. Znajdź **najmniejsze** odchylenie małej grupy, przy którym analiza wariancji alarmuje w ponad ${fmtPct(Z3_THRESHOLD)} światów.`,
  param: { id: 'sdMala', label: 'odchylenie małej grupy', values: Z3_SMALL_SD, format: sdText },
  rates: ratesFor,
  threshold: Z3_THRESHOLD,
  pick: 'smallest',
  expected: 3,
  worlds: Z3_WORLDS,
  rateName: 'fałszywe alarmy',
  hints: [
    `Przy równych odchyleniach odsetek jest bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Średni kwadrat wewnątrz to wspólny szum wszystkich grup — duże grupy zaniżają szum małej, rozrzuconej grupy.',
    `Przejście przez próg leży między ${sdText(Z3_SMALL_SD[1])} a ${sdText(Z3_SMALL_SD[2])}.`,
  ],
  explanation: 'Wspólny szum liczony głównie z dużych, spokojnych grup jest za mały dla małej, rozrzuconej grupy. Jej średnia skacze bardziej, niż test zakłada, więc F zbyt często przekracza granicę. Wersja odporna na różne rozrzuty to analiza wariancji Welcha (zob. 8.D2).',
});

// ───────────────────────────── predykcja na scenie: build 1.6 do średniej ogólnej ─────────────────────────────

export const Z4_ID = '8.D1-z4';
const z4Before = parts(GROUPS);
const z4Groups = shiftedGroups();
const z4 = parts(z4Groups);
const z4p = fSf(z4.F, z4.dfBetween, z4.dfWithin);
const z4Shift = z4.means[Z4_BUILD] - z4Before.means[Z4_BUILD];
const CAM_T = flatCamera(16, 12, [0, 0, 0]);

export function z4Verdict(a: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(a - z4.F);
  if (d <= 0.1) return 'trafione';
  if (a <= 0.3) return 'daleko'; // „F spada do zera”
  return d <= 0.4 ? 'blisko' : 'daleko';
}

const predictShift: PredictTask = {
  kind: 'predykcja',
  id: Z4_ID,
  title: `Build ${BUILDS[Z4_BUILD]} przesunięty na ${fmtFixed(z4.means[Z4_BUILD], 1)} ms`,
  prompt: `Przesuń średnią buildu ${BUILDS[Z4_BUILD]} z ${fmtFixed(z4Before.means[Z4_BUILD], 1)} na ${fmtFixed(z4Before.grand, 1)} ms — wszystkie jego sesje o ${fmtNum(z4Shift, 1)} ms, resztę zostaw. Ile wyniesie F?`,
  input: { type: 'number', min: 0, max: 10, step: 0.01, format: (v) => fmtNum(v, 2) },
  hints: [
    'Przesunięcie całego toru nie zmienia odległości sesji od średniej tego toru.',
    `Suma wewnątrz zostaje ${fmtFixed(z4.within, 1)}; średnia ogólna spada do ${fmtNum(z4.grand, 3)}. Policz sumę między od nowa.`,
    `suma między = ${fmtInt(z4.sizes[0])} × (${z4.means.map((m) => `(${fmtFixed(m, 1)} − ${fmtNum(z4.grand, 3)})²`).join(' + ')}) = ${fmtInt(z4.sizes[0])} × ${fmtNum(z4.meanDevSq, 4)} = ${fmtNum(z4.between, 3)}; F = (${fmtNum(z4.between, 3)} / ${fmtInt(z4.dfBetween)}) / ${fmtFixed(z4.msWithin, 3)} = ${fmtFixed(z4.F, 2)}.`,
  ],
  explanation: `Wewnątrz nic się nie zmienia (${fmtFixed(z4.within, 1)}), a suma między spada z ${fmtFixed(z4Before.between, 1)} do ${fmtNum(z4.between, 3)}: F = ${fmtFixed(z4.F, 2)}, p = ${fmtP(z4p)}. Pozostałe buildy wciąż się różnią, więc F nie spada do zera.`,
  reveal: (answer) => {
    const a = typeof answer === 'number' ? answer : Number(answer);
    const verdict = z4Verdict(a);
    const comment =
      a <= 0.3
        ? `F nie spada do zera: ${fmtList(BUILDS.filter((_, j) => j !== Z4_BUILD).map((b) => `build ${b}`))} nadal mają różne średnie, więc pomarańczowe kwadraty tych torów zostają.`
        : `Pomarańczowe kwadraty toru buildu ${BUILDS[Z4_BUILD]} prawie znikają: średnia ogólna spadła do ${fmtNum(z4.grand, 3)}, więc zostaje im bok ${fmtNum(Math.abs(z4.means[Z4_BUILD] - z4.grand), 3)} ms. Pozostałe tory też się zmieniają, bo przesunęła się średnia ogólna. Niebieskie zostają bez zmian.`;
    return { truthText: fmtFixed(z4.F, 2), verdict, comment };
  },
  demo: {
    params: [],
    init: () => ({}),
    view: (_s: object, env: Env) => {
      const answered = typeof env.answers[Z4_ID] === 'number';
      const g = answered ? z4Groups : GROUPS.map((x) => [...x]);
      const q = parts(g);
      const summary = `całkowita ${fmtFixed(q.total, 1)} = między ${fmtFixed(q.between, 1)} + wewnątrz ${fmtFixed(q.within, 1)}`;
      return {
        camera: CAM_T,
        actors: flatLanes(g, { ...SPLIT_POSE, summary }, CAM_T, SCENE_AREA.zadania, BUILD_LABELS, DOMAIN, 'z4'),
        caption: answered ? `Build ${BUILDS[Z4_BUILD]} przesunięty: jego pomarańczowe kwadraty prawie znikły, wieża „między” spadła.` : 'Dane z kroków: niebieskie kwadraty — wewnątrz, pomarańczowe — między.',
      };
    },
  },
  samples: { correct: Math.round(z4.F * 100) / 100, wrong: 0 },
};

// ───────────────────────────── wybór: F = t² ─────────────────────────────

const C_F = 6.25;
const C_T = Math.sqrt(C_F);

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.D1-z5',
  title: 'Dwie grupy: F a t',
  prompt: `Dla dwóch grup analiza wariancji daje F = ${fmtNum(C_F, 2)}. Co da test t Studenta (wspólne odchylenie) na tych samych danych?`,
  options: [
    { id: 'kw', text: `t = ±${fmtNum(C_T, 2)} i to samo p`, correct: true, why: `Tak: dla dwóch grup F = t², więc t = ± pierwiastek z ${fmtNum(C_F, 2)} = ±${fmtNum(C_T, 2)}, a p jest identyczne — to ten sam test.` },
    { id: 'rowne', text: `t = ${fmtNum(C_F, 2)}`, correct: false, why: 'Kusi, bo to ta sama porównywana różnica. Ale t i F to różne skale: F to iloraz kwadratów, t mierzy w zwykłych jednostkach szumu.' },
    { id: 'pol', text: `t = ${fmtNum(C_F / 2, 3)} (połowa)`, correct: false, why: 'Kusi myśl „F to jakby dwa razy t”. Ale F nie jest wielokrotnością t, tylko jego kwadratem.' },
    { id: 'inne', text: 'inne p, bo to inny test', correct: false, why: 'Kusi, bo nazwy są różne. Ale przy dwóch grupach analiza wariancji i test t Studenta liczą to samo i dają to samo p.' },
  ],
  hints: ['F to iloraz średnich kwadratów, czyli wielkości „do kwadratu”.', 'Szukaj związku między F a t przez potęgowanie.', `pierwiastek z ${fmtNum(C_F, 2)} = ${fmtNum(C_T, 2)}.`],
  explanation: 'Dla dwóch grup analiza wariancji to test t Studenta w przebraniu: F = t², a p jest takie samo. Analiza wariancji uogólnia ten test na więcej grup.',
  samples: { correct: ['kw'], wrong: ['rowne'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictShift, choice];
export const TASK_ORDER = ['8.D1-z1', '8.D1-z2', '8.D1-z3', '8.D1-z4', '8.D1-z5'];
