import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { CFG0, N, R0, V_ARENA, ballTruth, pairStats, problemOf, ratioHalvesOpt, ratioHalvesProp, timeOf, varHalvesOpt, varPoint, walkers } from './model';
import { pairsScene, topScene } from './scene';

const pr0 = problemOf(CFG0), P0 = pr0.truth / V_ARENA, P_EAST = pr0.half[1].mean, VAR_U = varPoint(pr0), VAR_E = P_EAST * (1 - P_EAST);
const R_OPT = ratioHalvesOpt(pr0), R_PROP = ratioHalvesProp(pr0), PAIRS = pairStats();
const f4 = (x: number): string => fmtFixed(x, 4);

// ───────────────────────────── 1. ile razy mniej po warstwowaniu ─────────────────────────────

const topDemo: Demo<Record<string, never>> = {
  params: [], init: () => ({}),
  view: () => topScene({ ball: R0, plane: true, caption: 'Arena z góry. Okrąg to kula efektu, przerywana linia dzieli Arenę na zachód i wschód.' }),
};
const z1: NumericTask = {
  kind: 'liczbowe', id: '5.24-z1', title: 'Ile razy mniej punktów po warstwowaniu',
  prompt: `Kula efektu zajmuje ${fmtPct(P0, 2)} Areny. Dzielimy Arenę na dwie połowy; zachodnia (${fmtPct(0.5)} objętości) nie zawiera kuli, we wschodniej kula zajmuje ${fmtPct(P_EAST, 2)}. Wszystkie punkty losujemy we wschodniej połowie. **Ile razy mniej punktów potrzeba do tej samej dokładności niż przy losowaniu w całej Arenie?**`,
  answer: R_OPT, tolerance: 0.05, answerText: `${fmtFixed(R_OPT, 2)} raza`,
  mistakes: [
    { value: 2, tolerance: 0.04, message: 'To tylko zysk z odrzucenia połowy Areny. Wschód ma inny udział kuli niż cała Arena, więc inna jest też wariancja jednego punktu.' },
    { value: R_PROP, tolerance: 0.04, message: 'To przydział po połowie punktów w każdej połowie. Tu wszystkie punkty idą na wschód, więc nic się nie marnuje na zachodzie.' },
    { value: VAR_U / VAR_E, tolerance: 0.02, message: 'Brakuje wagi wschodu: to połowa Areny, więc jego wynik wchodzi do całości z wagą 0,5, a wariancja z kwadratem tej wagi.' },
    { value: 1 / R_OPT, tolerance: 0.01, message: 'To odwrócony iloraz: wyszło, ile razy więcej punktów potrzeba po warstwowaniu. Pytanie dotyczy tego, ile razy mniej.' },
  ],
  hints: [
    'Porównaj wariancje oszacowania przy tej samej liczbie punktów: mniejsza wariancja to dokładniejszy wynik.',
    'Przy losowaniu tylko na wschodzie oszacowanie to 0,5 × udział kuli na wschodzie (zachód to zero). Jego wariancja to 0,25 × wariancja jednego punktu na wschodzie, podzielona przez liczbę punktów.',
    `wariancja na punkt (całość) = ${f4(P0)} × ${f4(1 - P0)} = ${f4(VAR_U)}; wariancja na punkt (wschód) = 0,25 × ${f4(P_EAST)} × ${f4(1 - P_EAST)} = ${f4(varHalvesOpt(pr0))}; ${f4(VAR_U)} / ${f4(varHalvesOpt(pr0))} = ${fmtFixed(R_OPT, 2)}`,
  ],
  solution: [
    `wariancja na punkt (całość) = udział × (1 − udział) = ${f4(P0)} × ${f4(1 - P0)} = ${f4(VAR_U)}`,
    `wariancja na punkt (wschód) = 0,25 × ${f4(P_EAST)} × ${f4(1 - P_EAST)} = ${f4(varHalvesOpt(pr0))}`,
    `ile razy mniej punktów = ${f4(VAR_U)} / ${f4(varHalvesOpt(pr0))} = ${fmtFixed(R_OPT, 2)}`,
  ],
  explanation: `Zachód nie dokłada żadnej niepewności, a wschód wchodzi do wyniku z wagą 0,5, czyli 0,25 do wariancji. Samo „połowa Areny odpada” dałoby ${fmtFixed(VAR_U / 2, 4)} zamiast ${f4(varHalvesOpt(pr0))}.`,
  demo: topDemo,
  samples: { correct: fmtFixed(R_OPT, 2), wrong: fmtFixed(R_PROP, 2) },
};

// ───────────────────────────── 2. predykcja: rozrzut dla par ─────────────────────────────

const SD_RATIO = Math.sqrt(PAIRS.ratio);
/** Korelacja zaokrąglona do setnych — pokazuje, jak czuły jest iloraz blisko −1. */
const RHO_ROUGH = Math.round(PAIRS.rho * 100) / 100;
interface PairsDemo { pairs: Array<{ u: number; tA: number; tB: number }> }
const CURVE = Array.from({ length: 41 }, (_, i): [number, number, number] => [i / 40, timeOf(i / 40), 0]);
const pairsDemo: Demo<PairsDemo> = {
  params: [],
  init: (env) => { const w = walkers(env); return { pairs: [0, 1, 2, 3, 4].map((i) => ({ u: w[3 * i], tA: w[3 * i + 1], tB: w[3 * i + 2] })) }; },
  view: (d) => pairsScene(CURVE, d.pairs, PAIRS.truth, 'Krzywa: czas przejścia od u. Pary (u, 1 − u): pomarańczowy i przygaszony punkt; kula to średnia pary.'),
};
export function pairsVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - SD_RATIO);
  return d <= 0.4 ? 'trafione' : d <= 1.2 ? 'blisko' : 'daleko';
}
export const PREDICT_PAIRS = '5.24-z2';
const z2: PredictTask = {
  kind: 'predykcja', id: PREDICT_PAIRS, title: 'Rozrzut przy parach przeciwstawnych',
  prompt: `Używamy par przeciwstawnych (u i 1 − u) dla czasu przejścia Tunelu. **Ile razy mniejszy będzie rozrzut (rozrzut, a nie wariancja) średniego czasu przy ${fmtInt(N)} losowaniach niż przy zwykłym losowaniu?** Wpisz liczbę razy.`,
  input: { type: 'number', min: 0, step: 0.1, unit: 'razy', format: (v) => krotnie(v, 1) },
  hints: [
    'Para daje dwa czasy z jednej wylosowanej liczby. Czy to tyle samo informacji co dwa niezależne czasy?',
    'Czasy w parze są przeciwnie skorelowane, więc prawie się znoszą. Wariancja średniej z par to wariancja zwykłej średniej × (1 + korelacja). Rozrzut to pierwiastek z wariancji.',
    `ile razy mniejsza wariancja = 1 / (1 + korelacja) = 1 / (1 + (${fmtFixed(PAIRS.rho, 4)})) = ${fmtFixed(PAIRS.ratio, 1)}; rozrzut mniejszy √${fmtFixed(PAIRS.ratio, 1)} = ${fmtFixed(SD_RATIO, 1)} raza`,
  ],
  explanation: `Korelacja w parze wynosi ${fmtFixed(PAIRS.rho, 4)}, więc wariancja jest 1 / ${fmtFixed(1 + PAIRS.rho, 4)} = ${fmtFixed(PAIRS.ratio, 1)} raza mniejsza, a rozrzut, czyli pierwiastek z wariancji, ${fmtFixed(SD_RATIO, 1)} raza. Przy korelacji bliskiej −1 liczą się dalsze cyfry: ${fmtFixed(RHO_ROUGH, 2)} dałoby już ${fmtFixed(1 / (1 + RHO_ROUGH), 0)}.`,
  demo: pairsDemo,
  reveal: (answer) => {
    const g = Number(answer), verdict = pairsVerdict(g);
    const comment = verdict === 'trafione' ? 'Dobrze: zysk w wariancji to jedno, w rozrzucie jego pierwiastek.'
      : Math.abs(g - PAIRS.ratio) <= 0.1 * PAIRS.ratio ? `To zysk w wariancji (${fmtFixed(PAIRS.ratio, 1)} raza). Rozrzut to pierwiastek z wariancji: ${fmtFixed(SD_RATIO, 1)} raza.`
        : Math.abs(g - 2) <= 0.3 ? 'Dwa razy więcej informacji dałaby para niezależnych czasów. Tu czasy w parze są prawie przeciwne, więc zysk jest znacznie większy.'
          : `Rozrzut maleje √${fmtFixed(PAIRS.ratio, 1)} = ${fmtFixed(SD_RATIO, 1)} raza (korelacja w parze ${fmtFixed(PAIRS.rho, 4)}).`;
    return { truthText: `${fmtFixed(SD_RATIO, 1)} raza`, verdict, comment };
  },
  samples: { correct: Math.round(SD_RATIO * 10) / 10, wrong: 2 },
};

// ───────────────────────────── 3. dobierz metodę ─────────────────────────────

const z3: MethodTask = {
  kind: 'dobierz-metode', id: '5.24-z3', title: 'Który sposób zmniejszania rozrzutu',
  prompt: 'Dla każdej sytuacji wybierz sposób losowania, który najbardziej zmniejszy błąd przy tej samej liczbie losowań.',
  options: [{ id: 'warstwy', label: 'warstwy' }, { id: 'pary', label: 'pary przeciwstawne' }, { id: 'wazone', label: 'losowanie ważone' }, { id: 'jednostajnie', label: 'jednostajnie (nic nie poprawiać)' }],
  scenarios: [
    { id: 's1', text: 'Szansa, że losowy punkt startu leży w małym obszarze wokół drzwi Tunelu.', correct: 'wazone', why: 'Obszar jest mały, więc jednostajnie prawie nikt w niego nie trafia. Losujemy gęściej wokół drzwi i odwracamy to wagami.' },
    { id: 's2', text: 'Średni czas klatki w Arenie, który rośnie wraz z obciążeniem losowanym jednostajnie.', correct: 'pary', why: 'Wynik zmienia się monotonicznie z losowaną liczbą, więc obciążenie u i 1 − u daje czasy o przeciwnych błędach, które się znoszą.' },
    { id: 's3', text: 'Objętość strefy, o której wiemy, że leży w całości we wschodniej połowie Areny.', correct: 'warstwy', why: 'Zachodnia połowa ma zerową zmienność, więc nie trzeba w niej losować: punkty idą tam, gdzie wynik się zmienia.' },
    { id: 's4', text: 'Szybkie sprawdzenie rzędu wielkości, przy którym można tanio wylosować sto tysięcy punktów.', correct: 'jednostajnie', why: 'Gdy losowanie jest tanie, a potrzebna dokładność mała, prostota wygrywa: sposoby poprawiania wymagają dodatkowej wiedzy o zadaniu.' },
  ],
  hints: ['Zapytaj, co wiesz o zadaniu: czy jakiś obszar jest pusty, czy wynik rośnie z losowaną liczbą, czy odpowiedź leży w małym kawałku.', 'Gdy żadna taka wiedza nie jest potrzebna, a losowanie jest tanie, nie ma czego poprawiać.', 'Pusty obszar lub stały wynik: warstwy. Wynik monotoniczny: pary. Mała strefa: losowanie ważone. Tanie losowanie bez dodatkowej wiedzy: jednostajnie.'],
  explanation: 'Każdy sposób wykorzystuje inną wiedzę o zadaniu: o pustych obszarach (warstwy), o kierunku zmian (pary), o miejscu odpowiedzi (losowanie ważone). Bez takiej wiedzy zostaje dokładanie punktów.',
  samples: { correct: { s1: 'wazone', s2: 'pary', s3: 'warstwy', s4: 'jednostajnie' }, wrong: { s1: 'warstwy', s2: 'wazone', s3: 'pary', s4: 'pary' } },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

export const R_SMALL = 2.5;
const V_SMALL = ballTruth(R_SMALL), V_TRUE = pr0.truth;
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.24-z4', title: 'Raport o zasięgu efektu',
  context: `Analityk zespołu efektów liczy objętość zasięgu efektu cząsteczkowego (kula o promieniu ${fmtNum(R0)} m wokół rzeźby, przycięta podłogą) i opisuje wynik w raporcie.`,
  segments: [
    { id: 's1', text: 'Liczymy objętość zasięgu efektu losowaniem ważonym.', isError: false, why: 'Losowanie ważone jest dobrym wyborem, o ile gęstość losowania pokrywa cały obszar, w którym wynik może być niezerowy.' },
    { id: 's2', text: `Wszystkie ${fmtInt(N)} punktów losujemy w kuli o promieniu ${fmtNum(R_SMALL, 1)} m wokół rzeźby.`, isError: true, why: `Kula efektu ma promień ${fmtNum(R0)} m, więc w warstwie między ${fmtNum(R_SMALL, 1)} a ${fmtNum(R0)} m gęstość losowania jest zerowa, a wynik niezerowy. Tej części nigdy nie wylosujemy.` },
    { id: 's3', text: `Dostajemy ${fmtFixed(V_SMALL, 2)} m³ z bardzo małym rozrzutem.`, isError: false, why: 'To prawdziwy opis wyniku: wszystkie punkty leżą w małym obszarze, więc rozrzut jest mały. Sam rozrzut nic nie mówi o tym, czy wynik leży przy prawdzie.' },
    { id: 's4', text: `Więc wynik jest dokładniejszy niż ${fmtFixed(V_TRUE, 2)} m³ z losowania jednostajnego.`, isError: true, why: `Mały rozrzut przy przesuniętej średniej to nie dokładność: wynik jest za mały o ${fmtFixed(V_TRUE - V_SMALL, 2)} m³, i to stale (obciążenie z lekcji 5.2). Więcej punktów go nie usunie.` },
  ],
  correctReasoning: `Losowanie musi pokrywać cały obszar, w którym wynik może być niezerowy, tu całą kulę o promieniu ${fmtNum(R0)} m. Wtedy średnia z powtórzeń trafia w prawdziwe ${fmtFixed(V_TRUE, 2)} m³. Zbyt mały obszar losowania daje wynik, który leży pewnie, ale w złym miejscu.`,
  hints: ['Dwa fragmenty są błędne. Jeden dotyczy tego, co losujemy, drugi tego, co z wyniku wnioskujemy.', 'Sprawdź, czy każde miejsce, w którym wynik może być niezerowy, ma szansę zostać wylosowane.', `Kula efektu sięga ${fmtNum(R0)} m od rzeźby, a punkty losujemy tylko do ${fmtNum(R_SMALL, 1)} m. Wynik ${fmtFixed(V_SMALL, 2)} m³ to objętość mniejszej kuli, a nie kuli efektu (${fmtFixed(V_TRUE, 2)} m³).`],
  prompt: 'Wskaż fragmenty, które są błędem w rozumowaniu.',
  explanation: 'Losowanie ważone nie wybacza pustych miejsc w gęstości losowania: odpowiedź będzie przesunięta, a mały rozrzut tylko ją ukryje.',
  samples: { correct: ['s2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
