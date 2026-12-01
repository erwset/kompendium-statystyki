/**
 * Lekcja 7.7 — zadania. Klucze liczone tymi samymi funkcjami co kroki (model.ts); przeliczone w Pythonie.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { MEAN, PER_DAY, PLAN0, POWER, SD, WEEK, ceilN, shownPlan, mdeOf, multOf, nNeeded, nPropExact, powerOf, round, varSum, zCrit, zPower } from './model';
import { weeksScene } from './scene';

const SD2 = round(SD, 2);
const M = multOf(PLAN0), ZC = round(zCrit(PLAN0), 2), ZP = round(zPower(PLAN0), 2), M2 = round(ZC + ZP, 2);

// ───────────────────────────── 1. główne zadanie planu ─────────────────────────────

export const Z1_PCT = 2;
const z1Eff = (Z1_PCT / 100) * MEAN;
/** Klucz = liczba z kroków (dokładne mnożniki i odchylenie, 1 469); rachunek ręczny z 2,80 i 3,88 daje 1 468, w tolerancji. */
const Z1_RAW = (2 * M2 * M2 * SD2 * SD2) / (z1Eff * z1Eff);
const Z1_S = shownPlan(z1Eff);
export const Z1_N = Z1_S.n;
const Z1_RULE16 = (16 * SD2 * SD2) / (z1Eff * z1Eff);
const z1: NumericTask = {
  kind: 'liczbowe', id: '7.7-z1', title: 'Plan dla celu buildu', unit: 'sesji',
  prompt: `Arena: średni czas klatki ${fmtFixed(MEAN, 2)} ms, odchylenie sesji ${fmtFixed(SD2, 2)} ms. **Ile sesji na grupę** trzeba zebrać, żeby wykryć skrócenie czasu klatki o ${fmtNum(Z1_PCT)}% z mocą ${fmtPct(POWER)} przy poziomie istotności 0,05 (dwustronnie)? Mnożniki: ${fmtNum(ZC)} (próg) i ${fmtNum(ZP)} (moc).`,
  answer: Z1_N, tolerance: 40, answerText: `${fmtInt(Z1_N)} sesji na grupę (reguła 16 daje ok. ${fmtInt(Math.round(Z1_RULE16))})`,
  mistakes: [
    { value: Z1_RAW / 2, message: 'Brakuje „2 ×” we wzorze. Różnica dwóch średnich ma dwa źródła rozrzutu: grupę przed i grupę po.' },
    { value: 2 * Z1_N, message: 'To obie grupy razem. Pytanie dotyczy jednej grupy: tyle samo sesji przed i tyle samo po.' },
    { value: (2 * M2 * M2 * SD2 * SD2) / (Z1_PCT * Z1_PCT), message: `Efekt wpisany jako ${fmtNum(Z1_PCT)} ms. Cel to ${fmtNum(Z1_PCT)}% średniej, więc najpierw zamień procenty na milisekundy.` },
  ],
  hints: [
    `Zamień ${fmtNum(Z1_PCT)}% na milisekundy: efekt to ułamek średniego czasu klatki.`,
    `Efekt = ${fmtNum(Z1_PCT / 100)} × ${fmtFixed(MEAN, 2)} = ${fmtNum(z1Eff, 3)} ms. Potrzebny błąd standardowy różnicy = efekt / (${fmtNum(ZC)} + ${fmtNum(ZP)}).`,
    `sesji na grupę = 2 × (${fmtNum(ZC)} + ${fmtNum(ZP)})² × odchylenie² / efekt² = 2 × ${fmtNum(M2)}² × ${fmtFixed(SD2, 2)}² / ${fmtNum(z1Eff, 3)}² = ${fmtNum(2 * M2 * M2, 2)} × ${fmtNum(SD2 * SD2, 4)} / ${fmtNum(z1Eff * z1Eff, 6)} ≈ ${fmtInt(ceilN(Z1_RAW))}${ceilN(Z1_RAW) === Z1_N ? '' : ` (z dokładniejszymi mnożnikami ${fmtInt(Z1_N)})`}.`,
  ],
  solution: [
    `efekt = ${fmtNum(Z1_PCT / 100)} × średnia = ${fmtNum(Z1_PCT / 100)} × ${fmtFixed(MEAN, 2)} = ${fmtNum(z1Eff, 3)} ms`,
    `sesji na grupę = 2 × (${fmtNum(ZC)} + ${fmtNum(ZP)})² × odchylenie² / efekt² = 2 × ${fmtNum(M2)}² × ${fmtFixed(SD2, 2)}² / ${fmtNum(z1Eff, 3)}²`,
    `= ${fmtNum(2 * M2 * M2, 2)} × ${fmtNum(SD2 * SD2, 4)} / ${fmtNum(z1Eff * z1Eff, 6)} = ${fmtFixed(Z1_RAW, 2)}, w górę do pełnej sesji: ${fmtInt(ceilN(Z1_RAW))}`,
    `Z dokładniejszymi liczbami (mnożnik ${fmtNum(Z1_S.mult, 4)}, odchylenie ${fmtFixed(Z1_S.sd, 3)}): ${fmtFixed(Z1_S.k, 3)} × ${fmtFixed(Z1_S.v, 3)} / ${fmtNum(Z1_S.e2, 6)} = ${fmtFixed(Z1_S.raw, 2)}, w górę: ${fmtInt(Z1_N)}, jak w lekcji. Oba wyniki są zaliczane.`,
    `Reguła 16: 16 × ${fmtNum(SD2 * SD2, 4)} / ${fmtNum(z1Eff * z1Eff, 6)} = ${fmtFixed(Z1_RULE16, 2)}, też zaliczone.`,
  ],
  explanation: `Plan zaczyna się od efektu w milisekundach. Potem jedna odległość: w efekcie muszą zmieścić się ${fmtNum(M2)} błędu standardowego różnicy. ${fmtInt(Z1_N)} sesji na grupę to przy ${fmtInt(PER_DAY)} sesjach dziennie tydzień przed i tydzień po.`,
  samples: { correct: fmtInt(Z1_N), wrong: fmtInt(2 * Z1_N) },
};

// ───────────────────────────── 2. predykcja: cztery razy więcej sesji ─────────────────────────────

export const Z2_FROM = 40, Z2_TO = 160;
const Z2_RATIO = Math.sqrt(Z2_TO / Z2_FROM), Z2_WRONG = Z2_TO / Z2_FROM;
export function z2Verdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  if (Math.abs(g - Z2_WRONG) <= 0.25) return 'daleko'; // „cztery razy więcej sesji = cztery razy mniejszy efekt”
  const d = Math.abs(g - Z2_RATIO);
  return d <= 0.1 ? 'trafione' : d <= 0.5 ? 'blisko' : 'daleko';
}
const z2: PredictTask = {
  kind: 'predykcja', id: '7.7-z2', title: 'Cztery razy więcej sesji',
  prompt: `Badanie z lekcji 7.1 miało ${fmtInt(Z2_FROM)} sesji na grupę. Zbieramy ${fmtInt(Z2_TO)} sesji na grupę. **Ile razy mniejszy będzie najmniejszy wykrywalny efekt?** Odchylenie, próg i moc się nie zmieniają.`,
  input: { type: 'number', min: 1, max: 20, step: 0.1, format: (v) => krotnie(v) },
  hints: [
    'Najmniejszy wykrywalny efekt jest proporcjonalny do szerokości dzwonu.',
    'Szerokość dzwonu zależy od √(2 / sesje na grupę), a nie od samej liczby sesji.',
    `√(${fmtInt(Z2_TO)} / ${fmtInt(Z2_FROM)}) = √${fmtInt(Z2_WRONG)} = ${fmtNum(Z2_RATIO)}, czyli ${fmtFixed(mdeOf(SD, Z2_FROM), 2)} ms → ${fmtFixed(mdeOf(SD, Z2_TO), 2)} ms.`,
  ],
  explanation: `Liczba sesji rośnie ${fmtNum(Z2_WRONG)} razy, a szerokość dzwonu maleje jak pierwiastek z liczby sesji: √${fmtInt(Z2_WRONG)} = ${fmtNum(Z2_RATIO)}. Najmniejszy wykrywalny efekt spada z ${fmtFixed(mdeOf(SD, Z2_FROM), 2)} ms do ${fmtFixed(mdeOf(SD, Z2_TO), 2)} ms.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = z2Verdict(g);
    const comment = verdict === 'trafione' ? `Tak: ${fmtNum(Z2_WRONG)} razy więcej sesji to ${fmtNum(Z2_RATIO)} razy węższy dzwon.`
      : Math.abs(g - Z2_WRONG) <= 0.25 ? `Kusi proporcja: ${fmtNum(Z2_WRONG)} razy więcej sesji, ${fmtNum(Z2_WRONG)} razy mniejszy efekt. Ale szerokość dzwonu maleje jak 1 / √(liczba sesji), więc ${fmtNum(Z2_WRONG)} razy więcej sesji zwęża go tylko ${fmtNum(Z2_RATIO)} razy.`
        : 'Szerokość dzwonu maleje jak 1 / √(liczba sesji). Policz pierwiastek ze stosunku liczby sesji.';
    return { truthText: `${fmtNum(Z2_RATIO)} razy (${fmtFixed(mdeOf(SD, Z2_FROM), 2)} → ${fmtFixed(mdeOf(SD, Z2_TO), 2)} ms)`, verdict, comment };
  },
  samples: { correct: Z2_RATIO, wrong: Z2_WRONG },
};

// ───────────────────────────── 3. manipulacja: ile tygodni ─────────────────────────────

export const Z3_PCT = 1.5, Z3_MAX_WEEKS = 6;
const z3Eff = (Z3_PCT / 100) * MEAN;
const sessionsOfWeeks = (w: number): number => w * WEEK * PER_DAY;
const z3Power = (w: number): number => powerOf(z3Eff, SD, sessionsOfWeeks(w));
/** Najkrótsze zbieranie z mocą ≥ 80%, liczone po wszystkich ustawieniach suwaka. */
export const Z3_BEST = Array.from({ length: Z3_MAX_WEEKS }, (_, i) => i + 1).find((w) => z3Power(w) >= POWER) ?? Z3_MAX_WEEKS;
/** Moc nigdy nie wynosi 100%: powyżej 99,5% „ponad 99%”. */
export const powerText = (p: number): string => (p > 0.995 ? 'ponad 99%' : fmtPct(p));
const weeksWord = (w: number): string => fmtCount(w, 'tydzień', 'tygodnie', 'tygodni');
const z3Demo: Demo<Record<string, never>> = {
  params: [{ id: 'tygodnie', label: 'Tygodnie zbierania na każdą stronę', kind: 'slider', default: 1, min: 1, max: Z3_MAX_WEEKS, step: 1, format: (v) => weeksWord(v) }],
  init: () => ({}),
  view: (_s, env) => {
    const w = Number(env.params.tygodnie);
    return weeksScene(w, Z3_MAX_WEEKS, z3Power(w), POWER, `${weeksWord(w)} przed i tyle samo po: ${fmtInt(sessionsOfWeeks(w))} sesji na grupę.`);
  },
  readouts: (_s, env) => {
    const w = Number(env.params.tygodnie);
    return [
      { label: 'sesji na grupę', text: fmtInt(sessionsOfWeeks(w)), value: sessionsOfWeeks(w) },
      z3Power(w) > 0.995 ? { label: 'moc', text: powerText(z3Power(w)), strong: true } : { label: 'moc', text: powerText(z3Power(w)), value: z3Power(w), strong: true },
    ];
  },
};
const z3: ManipulationTask = {
  kind: 'manipulacja', id: '7.7-z3', title: 'Ile tygodni zbierać',
  prompt: `Arena ma ${fmtInt(PER_DAY)} sesji dziennie. Build ma skrócić czas klatki o ${fmtNum(Z3_PCT)}% średniej (${fmtFixed(MEAN, 2)} ms). **Ustaw najkrótszy czas zbierania** (w pełnych tygodniach na każdą stronę), który wykryje tę poprawę z mocą co najmniej ${fmtPct(POWER)} przy poziomie istotności 0,05 dwustronnie.`,
  demo: z3Demo,
  check: (_s, env) => {
    const w = Number(env.params.tygodnie), p = z3Power(w);
    const status = `${weeksWord(w)}: ${fmtInt(sessionsOfWeeks(w))} sesji na grupę, moc ${powerText(p)}.`;
    if (p < POWER) return { ok: false, status: `${status} Za mało.` };
    return w === Z3_BEST ? { ok: true, status: `${status} Wystarcza, a krócej się nie da.` } : { ok: false, status: `${status} Wystarcza, ale sprawdź, czy krócej też by wystarczyło.` };
  },
  hints: [
    `Policz najpierw efekt w milisekundach i potrzebną liczbę sesji na grupę, potem zamień ją na tygodnie.`,
    `Efekt = ${fmtNum(Z3_PCT / 100, 3)} × ${fmtFixed(MEAN, 2)} = ${fmtNum(z3Eff, 5)} ms. Tydzień to ${fmtInt(WEEK)} × ${fmtInt(PER_DAY)} = ${fmtInt(sessionsOfWeeks(1))} sesji.`,
    `sesji na grupę = 2 × ${fmtNum(M, 4)}² × ${fmtFixed(SD, 3)}² / ${fmtNum(z3Eff, 5)}² ≈ ${fmtInt(nNeeded(z3Eff, SD))}; ${fmtInt(nNeeded(z3Eff, SD))} / ${fmtInt(PER_DAY)} = ${fmtFixed(nNeeded(z3Eff, SD) / PER_DAY, 1)} dnia, w górę do pełnych tygodni: ${weeksWord(Z3_BEST)}.`,
  ],
  explanation: `Potrzeba ${fmtInt(nNeeded(z3Eff, SD))} sesji na grupę, czyli ${fmtFixed(nNeeded(z3Eff, SD) / PER_DAY, 1)} dnia. Jeden tydzień (${fmtInt(sessionsOfWeeks(1))} sesji) daje moc tylko ${fmtPct(z3Power(1))}; ${weeksWord(Z3_BEST)} (${fmtInt(sessionsOfWeeks(Z3_BEST))} sesji) dają ${fmtPct(z3Power(Z3_BEST))}. Pełne tygodnie, bo obie grupy mają mieć te same dni tygodnia.`,
  samples: { correct: { tygodnie: Z3_BEST }, wrong: { tygodnie: 1 } },
};

// ───────────────────────────── 4. odsetek awarii ─────────────────────────────

export const Z4_P1 = 0.15, Z4_P2 = 0.13;
const M2sq = round(M2 * M2, 2), Z4_V = varSum(Z4_P1, Z4_P2), Z4_D2 = round((Z4_P1 - Z4_P2) ** 2, 6);
/** Z pokazanymi mnożnikami (2,80² = 7,84) — jak w specyfikacji: 4 716; z pełną dokładnością 4 722. */
export const Z4_N = ceilN((M2sq * Z4_V) / Z4_D2);
const Z4_FULL = ceilN(nPropExact(Z4_P1, Z4_P2));
const Z4_WRONG = (M2sq * Z4_P1 * (1 - Z4_P1)) / Z4_D2;
const z4: NumericTask = {
  kind: 'liczbowe', id: '7.7-z4', title: 'Plan dla odsetka awarii', unit: 'sesji',
  prompt: `Odsetek sesji z awarią wynosi ${fmtPct(Z4_P1)}. Chcemy wykryć spadek do ${fmtPct(Z4_P2)} z mocą ${fmtPct(POWER)} przy poziomie istotności 0,05 (dwustronnie; mnożniki ${fmtNum(ZC)} i ${fmtNum(ZP)}). **Ile sesji na grupę?**`,
  answer: Z4_N, tolerance: 60, answerText: `ok. ${fmtInt(Z4_N)} sesji na grupę`,
  mistakes: [
    { value: Z4_WRONG, message: 'Wzięta tylko wariancja grupy „przed”. Różnica dwóch odsetków ma rozrzut z obu grup: dodaj wariancję grupy „po”.' },
  ],
  hints: [
    'Wariancja odsetka to odsetek × (1 − odsetek); tu gra rolę odchylenia².',
    `Dodaj wariancje obu grup: ${fmtNum(Z4_P1)} × ${fmtNum(1 - Z4_P1)} + ${fmtNum(Z4_P2)} × ${fmtNum(1 - Z4_P2)} = ${fmtNum(Z4_V, 4)}. Efekt to różnica odsetków.`,
    `sesji na grupę = (${fmtNum(ZC)} + ${fmtNum(ZP)})² × ${fmtNum(Z4_V, 4)} / ${fmtNum(Z4_P1 - Z4_P2)}² = ${fmtNum(M2sq)} × ${fmtNum(Z4_V, 4)} / ${fmtNum(Z4_D2, 4)} ≈ ${fmtInt(Math.round((M2sq * Z4_V) / Z4_D2))}.`,
  ],
  solution: [
    `wariancje = ${fmtNum(Z4_P1)} × ${fmtNum(1 - Z4_P1)} + ${fmtNum(Z4_P2)} × ${fmtNum(1 - Z4_P2)} = ${fmtNum(Z4_P1 * (1 - Z4_P1), 4)} + ${fmtNum(Z4_P2 * (1 - Z4_P2), 4)} = ${fmtNum(Z4_V, 4)}`,
    `sesji na grupę = (mnożnik progu + mnożnik mocy)² × wariancje / różnica² = ${fmtNum(M2sq)} × ${fmtNum(Z4_V, 4)} / ${fmtNum(Z4_D2, 4)} ≈ ${fmtInt(Math.round((M2sq * Z4_V) / Z4_D2))}`,
    `W górę do pełnej sesji: ${fmtInt(Z4_N)}. Z mnożnikami liczonymi dokładniej wychodzi ${fmtInt(Z4_FULL)}; oba wyniki są zaliczane.`,
  ],
  explanation: `Wzór dla odsetków ma ten sam kształt co dla średnich. Zamiast 2 × odchylenie² stoi suma wariancji obu grup, a efekt to różnica odsetków. Mały spadek odsetka wymaga kilku tysięcy sesji na grupę, czyli ok. ${fmtInt(Math.ceil(Z4_N / PER_DAY))} dni przy ${fmtInt(PER_DAY)} sesjach dziennie.`,
  samples: { correct: fmtInt(Z4_N), wrong: fmtInt(Math.round(Z4_WRONG)) },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const Z5_EFF = 0.5, Z5_SD = 3.9, Z5_DAYS = 4;
const Z5_N = (16 * Z5_SD * Z5_SD) / (Z5_EFF * Z5_EFF), Z5_PER_DAY = Math.ceil(Z5_N / Z5_DAYS / 5) * 5;
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '7.7-z5', title: 'Plan testu buildu 1.7',
  context: `Plan testu buildu 1.7 w Arenie, napisany przed wdrożeniem. Rachunek: 16 × ${fmtNum(Z5_SD)}² / ${fmtNum(Z5_EFF)}² = ${fmtNum(Z5_N)}.`,
  prompt: '**Wskaż błędne fragmenty planu.**',
  segments: [
    { id: 's1', text: `Efekt, który nas obchodzi: ${fmtNum(Z5_EFF)} ms (próg ważności).`, isError: false,
      why: 'Dobrze: plan zaczyna się od efektu, który ma znaczenie, ustalonego przed zebraniem danych.' },
    { id: 's2', text: `Odchylenie bierzemy z danych sprzed wdrożenia: ${fmtNum(Z5_SD)} ms.`, isError: false,
      why: 'Dobrze: rozrzut sesji szacuje się z danych, które już są, a nie z badania, które dopiero powstanie.' },
    { id: 's3', text: `Potrzeba ok. ${fmtInt(Math.round(Z5_N / 10) * 10)} sesji na grupę, więc zbieramy po ${fmtInt(Z5_DAYS)} dni (${fmtInt(Z5_PER_DAY)} sesji dziennie): przed wdrożeniem od poniedziałku do czwartku, po wdrożeniu od piątku do poniedziałku.`, isError: true,
      why: 'Błąd: liczba sesji się zgadza, ale okna nie. Grupa „przed” ma same dni robocze, a grupa „po” obejmuje weekend; różnica dni tygodnia miesza się z efektem buildu (pułapka z lekcji 7.1). Zbiera się w pełnych tygodniach, tych samych dniach po obu stronach.' },
    { id: 's4', text: 'Jeśli wyjdzie nieistotnie, policzymy moc z obserwowanego efektu i zdecydujemy, czy przedłużyć.', isError: true,
      why: 'Błąd: moc po fakcie to tylko inny zapis wartości p, a przedłużanie po zajrzeniu do wyniku to podglądanie (lekcja 7.10), które podnosi odsetek fałszywych alarmów.' },
  ],
  correctReasoning: `Efekt ${fmtNum(Z5_EFF)} ms i odchylenie ${fmtNum(Z5_SD)} ms dają ok. ${fmtInt(Math.round(Z5_N))} sesji na grupę. Zbieramy pełny tydzień przed i pełny tydzień po (albo dwa, jeśli tydzień nie wystarcza), a liczbę sesji ustalamy z góry i nie zmieniamy jej po zajrzeniu do wyniku.`,
  hints: [
    'Dwa fragmenty są w porządku. Sprawdź, co plan mówi o dniach i o tym, co zrobić po wyniku.',
    'Jeden błąd dotyczy kalendarza: które dni trafiają do grupy „przed”, a które do „po”?',
    'Błędne są fragmenty o czterodniowych oknach (weekend tylko w grupie „po”) i o mocy z obserwowanego efektu z przedłużaniem.',
  ],
  explanation: 'Plan ustala efekt, rozrzut i liczbę sesji przed badaniem, zbiera dane w pełnych tygodniach i nie zmienia planu po zajrzeniu do wyniku.',
  samples: { correct: ['s3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
