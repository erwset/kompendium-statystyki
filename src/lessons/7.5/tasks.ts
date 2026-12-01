/**
 * Lekcja 7.5 — zadania. Liczby w zadaniu 1 to stałe ze specyfikacji; przedziały liczone tu z dzwonu i zaokrąglone
 * (test lekcji sprawdza, że wychodzą jak w treści). Prawda zadania 4 z dzwonu, scena z generatora świata.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import type { Env, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { mean, sd as sdOf } from '../../stats/describe';
import { generateBeforeAfter } from '../../world';
import { N_A, SD, STREAM_TASK, THRESH_MS, THRESH_PP, Z95, ciOf, odds, pairsFaster, round, seDiff, seRates, supBell, verdictOf, type Sessions, type Verdict } from './model';
import { CAM_TASK, histScene } from './scene';

// ───────────────────────────── 1. pięć wyników ─────────────────────────────

const VERDICT_LABELS: Record<Verdict, string> = { warte: 'warte uwagi', 'za-male': 'pewne, ale za małe, żeby się liczyło', niepewna: 'istotne, ale wielkość niepewna' };
interface Scenario { id: string; kind: 'ms' | 'pp'; n: number; diff: number; p0?: number; p1?: number }
const SCENARIOS: Scenario[] = [
  { id: 'a', kind: 'ms', n: 40, diff: -1.8 },
  { id: 'b', kind: 'ms', n: 200_000, diff: -0.05 },
  { id: 'c', kind: 'ms', n: 5_000, diff: -1.2 },
  { id: 'd', kind: 'pp', n: 250_000, diff: 0, p0: 0.15, p1: 0.146 },
  { id: 'e', kind: 'pp', n: 4_000, diff: 0, p0: 0.15, p1: 0.12 },
];
/** Przedział 95% scenariusza: ms dla czasu klatki (2 miejsca), punkty procentowe dla awarii (1 miejsce). */
export function scenarioCI(s: Scenario): { diff: number; lo: number; hi: number; thr: number; verdict: Verdict } {
  if (s.kind === 'ms') {
    const [lo, hi] = ciOf(s.diff, seDiff(SD, s.n)).map((v) => round(v, 2));
    return { diff: s.diff, lo, hi, thr: THRESH_MS, verdict: verdictOf(lo, hi, THRESH_MS) };
  }
  const d = (s.p1! - s.p0!) * 100, half = Z95 * seRates(s.p0!, s.p1!, s.n) * 100;
  const lo = round(d - half, 1), hi = round(d + half, 1);
  return { diff: d, lo, hi, thr: THRESH_PP * 100, verdict: verdictOf(lo, hi, THRESH_PP * 100) };
}
const CIS = SCENARIOS.map(scenarioCI);
function scenarioText(s: Scenario, i: number): string {
  const c = CIS[i];
  if (s.kind === 'ms') return `Czas klatki: ${fmtFixed(c.diff, 2)} ms, przedział 95% od ${fmtFixed(c.lo, 2)} do ${fmtFixed(c.hi, 2)} ms, ${fmtInt(s.n)} + ${fmtInt(s.n)} sesji.`;
  return `Awarie: ${fmtPct(s.p0!, 1)} → ${fmtPct(s.p1!, 1)}, czyli ${fmtFixed(c.diff, 1)} punktu procentowego, przedział 95% od ${fmtFixed(c.lo, 1)} do ${fmtFixed(c.hi, 1)} punktu, ${fmtInt(s.n)} + ${fmtInt(s.n)} sesji.`;
}
function scenarioWhy(s: Scenario, i: number): string {
  const c = CIS[i], u = s.kind === 'ms' ? 'ms' : 'punktu', thr = fmtNum(c.thr);
  if (c.verdict === 'warte') return `Cały przedział leży dalej od zera niż ${thr} ${s.kind === 'ms' ? 'ms' : plural(c.thr, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}: nawet najmniej korzystny koniec przekracza próg.`;
  if (c.verdict === 'za-male') return `Cały przedział mieści się w pasie od −${thr} do +${thr} ${u}: zmiana jest pewna, ale za mała, żeby się liczyła${s.n >= 100_000 ? `; małe p zawdzięcza ${fmtInt(s.n)} sesjom na grupę` : ''}.`;
  return `Przedział zaczyna się za progiem ${thr} ${u}, ale kończy w pasie: dane pasują i do dużej, i do znikomej zmiany.`;
}
const z1: MethodTask = {
  kind: 'dobierz-metode',
  id: '7.5-z1',
  title: 'Istotne, ale czy warte uwagi — pięć wyników',
  prompt: `Próg ważności zespołu: ${fmtNum(THRESH_MS)} ms dla czasu klatki i ${fmtNum(THRESH_PP * 100)} punkt procentowy dla odsetka awarii. Wszystkie pięć wyników ma p < 0,05. Przypisz każdemu werdykt.`,
  options: (['warte', 'za-male', 'niepewna'] as const).map((id) => ({ id, label: VERDICT_LABELS[id] })),
  scenarios: SCENARIOS.map((s, i) => ({ id: s.id, text: scenarioText(s, i), correct: CIS[i].verdict, why: scenarioWhy(s, i) })),
  hints: [
    'Porównuj przedział z progiem, a nie p z 0,05: p jest małe we wszystkich pięciu.',
    `Narysuj pas od −${fmtNum(THRESH_MS)} do +${fmtNum(THRESH_MS)} ms (dla awarii od −${fmtNum(THRESH_PP * 100)} do +${fmtNum(THRESH_PP * 100)} punktu) i sprawdź, gdzie leży każdy przedział: cały za pasem, cały w pasie, czy po trochu.`,
    SCENARIOS.map((s, i) => `(${s.id}) ${fmtFixed(CIS[i].lo, s.kind === 'ms' ? 2 : 1)} … ${fmtFixed(CIS[i].hi, s.kind === 'ms' ? 2 : 1)} → ${VERDICT_LABELS[CIS[i].verdict]}`).join('; ') + '.',
  ],
  explanation: 'Werdykt czytamy z przedziału na tle progu: cały za progiem — warte uwagi; cały w pasie — pewne, ale za małe; po trochu — wielkość niepewna. Ogromne próby (b, d) dają pewne, ale znikome zmiany; mała próba (a) daje dużą, ale niepewną.',
  samples: {
    correct: Object.fromEntries(SCENARIOS.map((s, i) => [s.id, CIS[i].verdict])),
    wrong: Object.fromEntries(SCENARIOS.map((s) => [s.id, 'warte'])),
  },
};

// ───────────────────────────── 2. d Cohena ─────────────────────────────

export const Z2 = { sd: 2, drop: 0.8 } as const;
const D2 = Z2.drop / Z2.sd;
const z2: NumericTask = {
  kind: 'liczbowe',
  id: '7.5-z2',
  title: 'd Cohena dla mocnego sprzętu',
  prompt: `Mocny sprzęt w Arenie: odchylenie sesji w tej grupie ${fmtNum(Z2.sd)} ms, spadek czasu klatki po buildzie ${fmtNum(Z2.drop)} ms. (Odchylenie sesji całej Areny, wszystkich klas sprzętu razem, to ${fmtNum(SD)} ms.) Policz d Cohena dla mocnego sprzętu.`,
  answer: D2,
  tolerance: 0.01,
  answerText: fmtFixed(D2, 2),
  mistakes: [
    { value: Z2.drop / SD, tolerance: 0.01, message: 'To odchylenie całej Areny. Dzielimy przez rozrzut w grupie, którą porównujemy: tylko mocny sprzęt.' },
    { value: Z2.sd / Z2.drop, tolerance: 0.02, message: 'Dzielenie odwrotnie: d to różnica podzielona przez odchylenie.' },
  ],
  hints: ['Dziel przez odchylenie sesji w porównywanej grupie.', 'Porównywana grupa to „mocny”, nie cała Arena.', `d = spadek / odchylenie sesji = ${fmtNum(Z2.drop)} / ${fmtNum(Z2.sd)} = ${fmtFixed(D2, 2)}`],
  solution: [`d Cohena = różnica / odchylenie sesji w grupie = ${fmtNum(Z2.drop)} / ${fmtNum(Z2.sd)} = ${fmtFixed(D2, 2)}`],
  explanation: `Wewnątrz jednej klasy sprzętu sesje różnią się mniej niż w całej Arenie, więc ten sam spadek to większe d (${fmtFixed(D2, 2)} zamiast ${fmtFixed(Z2.drop / SD, 2)}).`,
  samples: { correct: fmtFixed(D2, 2), wrong: fmtFixed(Z2.drop / SD, 2) },
};

// ───────────────────────────── 3. iloraz szans ─────────────────────────────

export const Z3 = { p0: 0.27, p1: 0.18 } as const;
const OR3 = odds(Z3.p1) / odds(Z3.p0);
const k0 = round(odds(Z3.p0), 3), k1 = round(odds(Z3.p1), 3);
const z3: NumericTask = {
  kind: 'liczbowe',
  id: '7.5-z3',
  title: 'Iloraz szans dla słabego sprzętu',
  prompt: `Słaby sprzęt: awarie w ${fmtPct(Z3.p0)} sesji przed i w ${fmtPct(Z3.p1)} po. Podaj iloraz szans (po / przed).`,
  answer: OR3,
  tolerance: 0.01,
  answerText: fmtFixed(OR3, 2),
  mistakes: [
    { value: Z3.p1 / Z3.p0, tolerance: 0.01, message: 'To ryzyko względne: iloraz odsetków. Iloraz szans dzieli kursy (z awarią / bez awarii).' },
    { value: (Z3.p1 - Z3.p0) * 100, tolerance: 0.5, message: 'To różnica ryzyk w punktach procentowych. Potrzebny jest iloraz kursów.' },
    { value: 1 / OR3, tolerance: 0.02, message: 'Iloraz odwrotnie: kurs po dzielimy przez kurs przed.' },
  ],
  hints: ['Kurs = sesje z awarią / sesje bez awarii.', `Policz dwa kursy: przed ${fmtNum(Z3.p0)} / ${fmtNum(1 - Z3.p0)}, po ${fmtNum(Z3.p1)} / ${fmtNum(1 - Z3.p1)}.`, `kurs przed = ${fmtNum(Z3.p0)} / ${fmtNum(1 - Z3.p0)} = ${fmtFixed(k0, 3)}; kurs po = ${fmtNum(Z3.p1)} / ${fmtNum(1 - Z3.p1)} = ${fmtFixed(k1, 3)}; iloraz szans = ${fmtFixed(k1, 3)} / ${fmtFixed(k0, 3)} = ${fmtFixed(OR3, 2)}`],
  solution: [
    `kurs przed = z awarią / bez awarii = ${fmtNum(Z3.p0)} / ${fmtNum(1 - Z3.p0)} = ${fmtFixed(k0, 3)}`,
    `kurs po = ${fmtNum(Z3.p1)} / ${fmtNum(1 - Z3.p1)} = ${fmtFixed(k1, 3)}`,
    `iloraz szans = kurs po / kurs przed = ${fmtFixed(k1, 3)} / ${fmtFixed(k0, 3)} = ${fmtFixed(OR3, 2)}`,
  ],
  explanation: `Ryzyko względne to ${fmtFixed(Z3.p1 / Z3.p0, 2)}, iloraz szans ${fmtFixed(OR3, 2)}: przy częstych awariach iloraz szans wygląda na większą zmianę, niż jest.`,
  samples: { correct: fmtFixed(OR3, 2), wrong: fmtFixed(Z3.p1 / Z3.p0, 2) },
};

// ───────────────────────────── 4. predykcja: pary przy d = 0,4 ─────────────────────────────

const SUP4 = supBell(D2);
const SUP4_PCT = Math.round(SUP4 * 100);
function strongSessions(env: Env): Sessions {
  const d = generateBeforeAfter({ hardwareShares: [0, 0, 1], buildEffectMs: -Z2.drop, sessionSdMs: Z2.sd }, env.rng(STREAM_TASK));
  return { before: Array.from(d.frameMs.subarray(0, d.perGroup)), after: Array.from(d.frameMs.subarray(d.perGroup)) };
}
export function task4Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (g >= 80) return 'daleko';
  const d = Math.abs(g - SUP4_PCT);
  return d <= 4 ? 'trafione' : d <= 10 ? 'blisko' : 'daleko';
}
const z4: PredictTask = {
  kind: 'predykcja',
  id: '7.5-z4',
  title: `Losowa para przy d = ${fmtNum(D2)}`,
  prompt: `Mocny sprzęt, d = ${fmtFixed(D2, 2)} (scena: ${fmtInt(N_A)} sesji przed i ${fmtInt(N_A)} po). **Jak często losowa sesja po jest szybsza od losowej sesji przed?** Ustaw suwak.`,
  input: { type: 'slider', min: 50, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: ['Pomyśl, jak bardzo nachodzą na siebie chmury przesunięte o mniej niż pół odchylenia.', 'Różnica dwóch losowych sesji ma rozrzut odchylenie × pierwiastek z 2; sesja po wygrywa, gdy ta różnica wypada na plus.', `Z dzwonu: ${fmtFixed(D2, 2)} / ${fmtNum(round(Math.SQRT2, 3), 3)} = ${fmtFixed(D2 / round(Math.SQRT2, 3), 2)}, więc zero leży tyle odchyleń pod środkiem dzwonu różnic. Po stronie plusa jest połowa dzwonu i pasek od zera do środka: razem ok. ${fmtPct(SUP4)}.`],
  explanation: `d = ${fmtFixed(D2, 2)} daje szansę przewagi ok. ${fmtPct(SUP4)}: niecałe dwie pary na trzy wygrywa sesja po. Poprawa jest prawdziwa, ale w pojedynczych parach często jej nie widać.`,
  reveal: (answer, state) => {
    const s = state as Sessions;
    const g = Number(answer), verdict = task4Verdict(g);
    const live = pairsFaster(s) / (s.before.length * s.after.length);
    const truthText = `${fmtPct(SUP4)} z dzwonu (w tej scenie z par: ${fmtPct(live, 1)})`;
    if (g >= 80) return { truthText, verdict, comment: `d = ${fmtFixed(D2, 2)} to chmury nachodzące w większości: poprawa średniej nie znaczy, że prawie każda para wypada lepiej.` };
    if (verdict === 'trafione') return { truthText, verdict, comment: `Dobre wyczucie: przesunięcie o ${fmtFixed(D2, 2)} odchylenia to niewiele ponad połowę wygranych par.` };
    return { truthText, verdict, comment: g < SUP4_PCT ? 'Trochę za nisko: nawet małe przesunięcie przechyla szalę ponad połowę.' : 'Za wysoko: przy tak dużym nachodzeniu chmur wiele par idzie „pod prąd”.' };
  },
  demo: {
    params: [],
    init: (env) => strongSessions(env),
    view: (s: Sessions) => {
      const mb = round(mean(s.before), 2), ma = round(mean(s.after), 2);
      return histScene({ s, mb, ma, sdPooled: round(Math.sqrt((sdOf(s.before, 1) ** 2 + sdOf(s.after, 1) ** 2) / 2), 2), camera: CAM_TASK, base: -2.6, caption: `Mocny sprzęt: ${fmtInt(s.before.length)} sesji przed (niebieskie) i ${fmtInt(s.after.length)} po (pomarańczowe).` });
    },
  },
  samples: { correct: SUP4_PCT, wrong: 88 },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const z5: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '7.5-z5',
  title: 'Raport kwartalny',
  prompt: 'Które fragmenty raportu zawierają błąd? Zaznacz wszystkie.',
  context: 'Raport kwartalny zespołu wydajności Stacji.',
  segments: [
    { id: 's1', text: 'Czas ładowania spadł o 0,02 s (0,6%), p < 0,001, 300 000 sesji.', isError: false, why: 'Dobrze: wielkość w jednostkach, zmiana względna, p i liczba sesji. Nic tu nie jest przesadzone.' },
    { id: 's2', text: 'Wynik wysoce istotny, więc to nasza największa optymalizacja kwartału.', isError: true, why: 'Błąd: p nie mierzy wielkości. Przy 300 000 sesji nawet 0,6% jest „wysoce istotne”; o wielkości mówi 0,02 s, nie p.' },
    { id: 's3', text: 'Awarie spadły z 50% do 40% — iloraz szans 0,67, czyli o 33% mniej awarii.', isError: true, why: 'Błąd: 0,67 to zmiana kursu. Odsetek awarii spadł o 20% (40 / 50 = 0,8); iloraz szans przesadza przy częstym zdarzeniu.' },
    { id: 's4', text: 'Zmiana awarii o 10 punktów procentowych to względnie 20%.', isError: false, why: 'Dobrze: 10 punktów procentowych z 50% to 10 / 50 = 0,2, czyli 20% względnie.' },
  ],
  correctReasoning: 'Czas ładowania: pewna, ale mała zmiana (0,02 s, 0,6%) — „wysoce istotna” tylko dzięki liczbie sesji. Awarie: 50% → 40% to −10 punktów procentowych, ryzyko względne 0,80 (o 20% mniej); iloraz szans 0,67 dotyczy kursów, nie odsetków.',
  hints: ['Sprawdź, które zdania wyciągają wniosek o wielkości z wartości p.', 'Przy 50% awarii iloraz szans i ryzyko względne wyraźnie się różnią.', 'Ryzyko względne = 40 / 50 = 0,8, czyli o 20% mniej; 0,67 to iloraz kursów. Błędne są dwa fragmenty: s2 i s3.'],
  explanation: 'Błędne są s2 (p nie mierzy wielkości) i s3 (iloraz szans czytany jak ryzyko względne). s1 i s4 są poprawne.',
  samples: { correct: ['s2', 's3'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
