/**
 * Lekcja 8.G2 — zadania: trzy stałe (fabryki szablonu karty) + predykcja efektywnej liczebności i wybór metody.
 * Liczby zadań liczone tu z tych samych stałych i funkcji co w karcie.
 */
import { fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { breakAssumptionTask, byHandTask, findErrorTask, type FixedTasks } from '../../engine/testCard';
import type { ChoiceTask, Env, PredictTask, Task } from '../../engine/types';
import { ljungBox } from '../../stats/htest-assoc';
import {
  ALPHA, H, JUMP_AT, JUMP_SD, JUMP_THRESHOLD, JUMP_VALUES, JUMP_WORLDS, MINUTES, N, STREAM_JUMP, acfList, bandOf, effectiveN, jumpRates,
  lagProducts, meanOf, sumSquares,
} from './model';

// ───────────── stałe 1: autokorelacja ręcznie ─────────────
export const Z1 = [18, 19, 21, 22, 20, 20];
const z1Mean = meanOf(Z1);
const z1Dev = Z1.map((v) => v - z1Mean);
const z1Ss = sumSquares(Z1);
const z1Num = lagProducts(Z1, 1);
const z1Lb = ljungBox(Z1, 1);
/** Zwykła korelacja par (t, t + 1) — każda kolumna z własną średnią (typowa pomyłka). */
function pairsCorr(xs: number[]): number {
  const a = xs.slice(0, -1);
  const b = xs.slice(1);
  const ma = meanOf(a);
  const mb = meanOf(b);
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  a.forEach((v, i) => {
    sab += (v - ma) * (b[i] - mb);
    saa += (v - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  });
  return sab / Math.sqrt(saa * sbb);
}
const prods = z1Dev.slice(0, -1).map((d, i) => d * z1Dev[i + 1]);
const signed = (v: number, i: number): string => (i === 0 ? fmtNum(v) : v < 0 ? `− ${fmtNum(-v)}` : `+ ${fmtNum(v)}`);

const byHand = byHandTask({
  id: '8.G2-z1',
  title: 'Autokorelacja ręcznie',
  prompt: `${fmtInt(Z1.length)} kolejnych minut czasu klatki: ${Z1.map((v) => fmtNum(v)).join('; ')} ms. Policz autokorelację przy opóźnieniu 1.`,
  result: z1Lb,
  answer: z1Num / z1Ss,
  digits: 2,
  tolerance: 0.01,
  solution: [
    `Średnia całego szeregu: ${fmtNum(z1Mean)} ms. Odchylenia: ${z1Dev.map((d) => fmtNum(d)).join('; ')}.`,
    `Suma kwadratów odchyleń: ${z1Dev.map((d) => fmtNum(d * d)).join(' + ')} = ${fmtNum(z1Ss)}.`,
    `Iloczyny odchyleń sąsiednich minut: ${prods.map((v) => fmtNum(v)).join('; ')}; ich suma: ${prods.map(signed).join(' ')} = ${fmtNum(z1Num)}.`,
    `autokorelacja(1) = ${fmtNum(z1Num)} / ${fmtNum(z1Ss)} = ${fmtFixed(z1Num / z1Ss, 2)}.`,
  ],
  mistakes: [
    { value: z1Num / (Z1.length - 1), message: 'Suma iloczynów została podzielona przez liczbę par. Autokorelacja dzieli przez sumę kwadratów odchyleń całego szeregu.' },
    { value: pairsCorr(Z1), message: 'To zwykła korelacja par, w której każda kolumna ma własną średnią, a nie autokorelacja z kroku 3. Autokorelacja bierze jedną średnią całego szeregu i jeden mianownik.' },
  ],
  hints: [
    'Najpierw średnia całego szeregu i odchylenie każdej minuty od niej.',
    `Mnożymy każde odchylenie przez następne — wychodzi ${fmtInt(Z1.length - 1)} iloczynów.`,
    `Suma iloczynów ${fmtNum(z1Num)}, suma kwadratów ${fmtNum(z1Ss)}: ${fmtNum(z1Num)} / ${fmtNum(z1Ss)}.`,
  ],
  explanation: `Ljung–Box z jednym opóźnieniem: Q = ${fmtFixed(z1Lb.statistic, 2)}, p = ${fmtP(z1Lb.pValue)}. Przy ${fmtInt(Z1.length)} minutach autokorelacja ${fmtFixed(z1Num / z1Ss, 1)} nic jeszcze nie znaczy.`,
});

// ───────────── stałe 2: znajdź błąd ─────────────
const ACF = acfList(MINUTES, H);
const BAND = bandOf(N);
const NEFF = effectiveN(N, ACF[0]);
const E_LAG = 6;

const findError = findErrorTask({
  id: '8.G2-z2',
  context: `Notatka analityka o ${fmtInt(N)} minutach czasu klatki w Arenie.`,
  segments: [
    { text: `${fmtInt(N)} minut, więc błąd standardowy = odchylenie / pierwiastek z ${fmtInt(N)}.`, isError: true, why: `Minuty nie są niezależne: przy autokorelacji ${fmtFixed(ACF[0], 2)} są warte ok. ${fmtInt(Math.round(NEFF))} pomiarów, więc dzielimy przez pierwiastek z efektywnej liczebności.` },
    { text: 'Przed testem odjąłem znany skok poziomu po popołudniowym wdrożeniu.', isError: false, why: 'Dobrze: znana zmiana poziomu sama udaje pamięć (zadanie 3), więc trzeba ją najpierw usunąć.' },
    { text: `Autokorelacja przy opóźnieniu ${fmtInt(E_LAG)} = ${fmtFixed(ACF[E_LAG - 1], 2)}, prawie na granicy — mamy cykl co ${fmtInt(E_LAG)} minut.`, isError: true, why: `Słupek ${fmtFixed(ACF[E_LAG - 1], 3)} leży w pasie ± ${fmtFixed(BAND, 3)}. Przy wielu słupkach pojedynczy „prawie alarm” to norma (pułapka 1).` },
    { text: `h = ${fmtInt(H)} ustaliłem przed spojrzeniem na korelogram.`, isError: false, why: 'Dobrze: h wybrane po obejrzeniu korelogramu podkręca wynik.' },
  ],
  correctReasoning: `Błąd standardowy = odchylenie / pierwiastek z efektywnej liczebności (ok. ${fmtInt(Math.round(NEFF))}, nie ${fmtInt(N)}); słupek przy opóźnieniu ${fmtInt(E_LAG)} jest w pasie, więc o cyklu nic nie wiemy. Reszta notatki jest poprawna.`,
  hints: [
    `Co zakłada dzielenie przez pierwiastek z ${fmtInt(N)}?`,
    'Ile słupków oglądamy naraz i gdzie leży ten jeden?',
    'Błędne są zdania o błędzie standardowym i o cyklu.',
  ],
  explanation: 'Dwa typowe skróty: liczenie minut jak niezależnych pomiarów i czytanie pojedynczego słupka jak odkrycia.',
});

// ───────────── stałe 3: skok poziomu udaje pamięć ─────────────
const jumpMemo = new Map<number, { raw: number[]; demeaned: number[] }>();
function jumpsFor(env: Env): { raw: number[]; demeaned: number[] } {
  let r = jumpMemo.get(env.seed);
  if (!r) {
    r = jumpRates(env.rng(STREAM_JUMP));
    jumpMemo.set(env.seed, r);
  }
  return r;
}

const breakAssumption = breakAssumptionTask({
  id: '8.G2-z3',
  title: 'Złam stały poziom',
  prompt: `Minuty są naprawdę niezależne (szum ${fmtNum(JUMP_SD, 1)} ms), ale po minucie ${fmtInt(JUMP_AT)} wdrożono zmianę: poziom skacze. Znajdź **najmniejszy** skok, przy którym Ljung–Box (h = ${fmtInt(H)}) alarmuje w ponad ${fmtPct(JUMP_THRESHOLD)} szeregów — choć minuty nie mają żadnej pamięci.`,
  param: { id: 'skok', label: 'skok poziomu', values: JUMP_VALUES, format: (v) => `${fmtNum(v, 1)} ms` },
  rates: (env) => jumpsFor(env).raw,
  threshold: JUMP_THRESHOLD,
  pick: 'smallest',
  expected: 0.8,
  worlds: JUMP_WORLDS,
  rateName: 'alarmy Ljunga–Boxa',
  readouts: (value, env) => {
    const k = JUMP_VALUES.indexOf(value);
    const d = jumpsFor(env).demeaned[k];
    return [{ label: 'po odjęciu średnich przed i po skoku', text: fmtPct(d, 1), value: d }];
  },
  hints: [
    `Przy skoku 0 odsetek jest bliski nominalnym ${fmtPct(ALPHA)}.`,
    'Po skoku minuty leżą po jednej stronie średniej całego szeregu — sąsiedzi wyglądają na podobnych.',
    `Przejście przez próg leży między ${fmtNum(JUMP_VALUES[1], 1)} a ${fmtNum(JUMP_VALUES[2], 1)} ms.`,
  ],
  explanation: 'Skok stawia połowę minut nad średnią całego szeregu, a połowę pod nią: odchylenia sąsiadów mają ten sam znak, więc autokorelacje rosną przy wszystkich opóźnieniach. Po odjęciu średnich przed i po skoku odsetek wraca w okolice nominalnego (drugi odczyt) — znaną zmianę usuń przed testem.',
});

// ───────────── predykcja: inny szereg ─────────────
const P_N = 120;
const P_R = 0.8;
const pTruth = effectiveN(P_N, P_R);

const predictNeff: PredictTask = {
  kind: 'predykcja',
  id: '8.G2-z4',
  title: 'Ile warte są dwie godziny minut?',
  prompt: `Szereg ${fmtInt(P_N)} minut ma autokorelację przy opóźnieniu 1 równą ${fmtNum(P_R, 1)}. **Ile niezależnych pomiarów jest wart?**`,
  input: { type: 'number', min: 1, max: P_N, step: 1 },
  hints: [
    'Ten sam wzór co w kroku o efektywnej liczebności, inne liczby.',
    `(1 − ${fmtNum(P_R, 1)}) / (1 + ${fmtNum(P_R, 1)}): na ile „nowej informacji” starcza jedna minuta.`,
    `${fmtInt(P_N)} × ${fmtNum(1 - P_R, 1)} / ${fmtNum(1 + P_R, 1)} = ${fmtFixed(pTruth, 1)}.`,
  ],
  explanation: `Efektywna liczebność = ${fmtInt(P_N)} × (1 − ${fmtNum(P_R, 1)}) / (1 + ${fmtNum(P_R, 1)}) = ${fmtFixed(pTruth, 1)}. Silna pamięć zjada prawie całą długość szeregu: dwa razy więcej minut niż w karcie, a niezależnych pomiarów mniej.`,
  reveal: (answer) => {
    const a = Number(answer);
    const d = Math.abs(a - pTruth);
    const verdict = a >= P_N / 2 ? 'daleko' : d <= 2 ? 'trafione' : d <= 6 ? 'blisko' : 'daleko';
    const comment = a >= P_N / 2
      ? `„Trochę mniej niż ${fmtInt(P_N)}” to typowa intuicja. Przy autokorelacji ${fmtNum(P_R, 1)} każda minuta prawie powtarza poprzednią.`
      : verdict === 'trafione' ? 'Dobrze.' : 'Licz wzorem: liczba × (1 − autokorelacja) / (1 + autokorelacja).';
    return { truthText: fmtFixed(pTruth, 1), verdict, comment };
  },
  samples: { correct: Math.round(pTruth), wrong: P_N - 20 },
};

// ───────────── wybór metody ─────────────
const BLOCK = 10;

const choice: ChoiceTask = {
  kind: 'wybor',
  id: '8.G2-z5',
  title: 'Porównanie przed/po na szeregu z pamięcią',
  prompt: `Ljung–Box na minutowym czasie klatki odrzucił (p ${fmtP(ljungBox(MINUTES, H).pValue)}). Co robisz, żeby porównać godzinę przed i godzinę po wdrożeniu?`,
  options: [
    { id: 'bloki', text: `liczę na blokach (np. średnich ${fmtInt(BLOCK)}-minutowych) albo bootstrapem blokowym, albo przedziałem z efektywną liczebnością`, correct: true, why: 'Tak: blok jest prawie niezależny, a pamięć zostaje w jego środku. Tak samo działa bootstrap blokowy (zob. 6.9) i przerwany szereg (zob. 11.7).' },
    { id: 'ttest', text: `test t na ${fmtInt(N)} + ${fmtInt(N)} minutach`, correct: false, why: `Kusi, bo danych jest dużo. Ale test liczy minuty jak niezależne, więc szum wychodzi za mały i fałszywych alarmów jest dużo więcej niż ${fmtPct(ALPHA)} (zob. 7.11).` },
    { id: 'co-druga', text: 'wyrzucam co drugą minutę', correct: false, why: `Kusi, bo „rozrzedza” szereg. Ale przy pamięci ${fmtFixed(ACF[0], 2)} minuty odległe o dwie mają jeszcze autokorelację ${fmtFixed(ACF[1], 2)}, a połowa danych przepada.` },
    { id: 'normalnosc', text: 'odrzucam test, bo dane nie są normalne', correct: false, why: 'Kusi, bo to brzmi jak założenie. Ale Ljung–Box pytał o zależność między minutami, a nie o kształt rozkładu.' },
  ],
  hints: ['Jednostką niezależną nie jest minuta.', 'Co zachowuje pamięć w środku kawałka szeregu?', 'Bootstrap blokowy i średnie z bloków (zob. 6.9).'],
  explanation: 'Gdy minuty mają pamięć, niezależne są dopiero dłuższe kawałki szeregu. Liczymy na nich albo poprawiamy liczebność.',
  samples: { correct: ['bloki'], wrong: ['ttest'] },
};

export const fixedTasks: FixedTasks = { byHand, findError, breakAssumption };
export const extraTasks: Task[] = [predictNeff, choice];
export const TASK_ORDER = ['8.G2-z1', '8.G2-z2', '8.G2-z3', '8.G2-z4', '8.G2-z5'];
