import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, CameraSpec, Demo, Env, FindErrorTask, NumericTask, PredictTask, Readout, Task, Vec3 } from '../../engine/types';
import {
  ASK_MS, N_FRAMES, PER, REPORT_INTERVAL, REQUIRED, SIGMA_TRUE, STREAM_BIG, STREAM_BOOT, STREAM_REC, TAIL_RATE, THRESHOLD, XI_TRUE,
  fitTail, generate, intervalOf, levelOf, oddsPieces, round, truePerMillion,
  type Boot, type TailFit,
} from './model';

const fx = (x: number, d = 1): string => fmtFixed(x, d);

// ───────────── z1: ile klatek ponad 200 ms na milion ─────────────
export const Z1 = { threshold: 60, rate: 0.004, xi: 0.25, sigma: 14 } as const;
const z1Fit: TailFit = { threshold: Z1.threshold, xi: Z1.xi, sigma: Z1.sigma, count: 0, rate: Z1.rate, n: 0, cov: [NaN, NaN, NaN] };
const z1Odds = oddsPieces(z1Fit, ASK_MS), z1Base = z1Odds.base, z1Power = z1Odds.power;
const Z1_K = Z1.rate * PER;
export const Z1_ANSWER = Z1_K / z1Odds.odds;
const z1: NumericTask = {
  kind: 'liczbowe', id: '14.17-z1', title: `Klatki ponad ${fmtInt(ASK_MS)} ms na milion`, unit: 'na milion',
  prompt: `Przy progu ${fmtInt(Z1.threshold)} ms ponad progiem leży ${fmtNum(Z1.rate * 100)}% klatek. Dopasowanie nadwyżek daje kształt ξ = ${fmtNum(Z1.xi)} i skalę σ = ${fmtInt(Z1.sigma)} ms. **Ile klatek dłuższych niż ${fmtInt(ASK_MS)} ms spodziewamy się na milion klatek?** Wzór: przekroczenia progu na milion klatek / ile razy rzadziej, gdzie ile razy rzadziej = (1 + ξ × (czas − próg) / σ) do potęgi 1 / ξ.`,
  answer: round(Z1_ANSWER, 1), tolerance: 0.5, answerText: `${fx(Z1_ANSWER, 1)} na milion`,
  mistakes: [
    { value: Z1_ANSWER / PER, tolerance: 5e-7, message: 'To szansa dla jednej klatki. Pytanie dotyczy miliona klatek.' },
    { value: Z1_ANSWER / 1000, tolerance: 5e-4, message: 'To liczba na tysiąc klatek, a nie na milion.' },
    { value: Z1_K, tolerance: 20, message: 'To sam udział klatek ponad próg, przeliczony na milion. Brakuje czynnika, który mówi, jak rzadko klatka przekracza jeszcze większy czas.' },
    { value: PER / z1Odds.odds, tolerance: 40, message: `To szansa przekroczenia ${fmtInt(ASK_MS)} ms wśród przycięć, przeliczona na milion przycięć. Brakuje przemnożenia przez udział klatek ponad próg.` },
  ],
  hints: [
    `Najpierw policz, jak rzadko klatka ponad progiem przekracza jeszcze ${fmtInt(ASK_MS)} ms, potem uwzględnij udział klatek ponad progiem i przelicz na milion.`,
    `Podstawa to 1 + ${fmtNum(Z1.xi)} × ${fmtInt(ASK_MS - Z1.threshold)} / ${fmtInt(Z1.sigma)}. Wykładnik to 1 / ${fmtNum(Z1.xi)}.`,
    `1 + ${fmtNum(Z1.xi)} × ${fmtInt(ASK_MS - Z1.threshold)} / ${fmtInt(Z1.sigma)} = ${fmtNum(z1Base)}, a ${fmtNum(z1Base)} do potęgi ${fmtNum(z1Power)} = ${fx(z1Odds.odds, 2)}. Wtedy ${fmtNum(Z1.rate, 3)} × ${fmtInt(PER)} / ${fx(z1Odds.odds, 2)} = ${fx(Z1_ANSWER, 1)}.`,
  ],
  solution: [
    `podstawa = 1 + kształt × (czas − próg) / skala = 1 + ${fmtNum(Z1.xi)} × ${fmtInt(ASK_MS - Z1.threshold)} / ${fmtInt(Z1.sigma)} = ${fmtNum(z1Base)}`,
    `ile razy rzadziej = podstawa do potęgi (1 / kształt) = ${fmtNum(z1Base)} do potęgi ${fmtNum(z1Power)} = ${fx(z1Odds.odds, 2)}`,
    `na milion = przekroczenia progu na milion klatek / ile razy rzadziej = ${fmtInt(Z1_K)} / ${fx(z1Odds.odds, 2)} = ${fx(Z1_ANSWER, 1)}`,
  ],
  explanation: `Z samych przycięć wychodzi, że jedna na około ${fmtNum(z1Odds.odds, 0)} przekracza jeszcze ${fmtInt(ASK_MS)} ms. Przycięć jest ${fmtInt(Z1_K)} na milion klatek, więc klatek ponad ${fmtInt(ASK_MS)} ms jest około ${fx(Z1_ANSWER, 0)} na milion. Rachunek idzie od ogona ku milionowi, a nie od liczenia klatek w nagraniu.`,
  samples: { correct: fx(Z1_ANSWER, 1), wrong: fmtInt(Z1_K) },
};

// ───────────── z2: poziom raz na 100 000 klatek ─────────────
export const Z2_N = 100_000, Z2_WRONG_N = 10_000;
const z2Level = levelOf({ ...z1Fit }, Z2_N)!, z2Wrong = levelOf({ ...z1Fit }, Z2_WRONG_N)!;
const z2NoMinus = round(Z1.threshold + z2Level.a * (z2Level.udzialN ** Z1.xi), 1);
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.17-z2', title: `Czas, który zdarza się raz na ${fmtInt(Z2_N)} klatek`, unit: 'ms',
  prompt: `Te same parametry: próg ${fmtInt(Z1.threshold)} ms, ${fmtNum(Z1.rate * 100)}% klatek ponad progiem, ξ = ${fmtNum(Z1.xi)}, σ = ${fmtInt(Z1.sigma)} ms. **Jaki czas klatki zdarza się średnio raz na ${fmtInt(Z2_N)} klatek?** Wzór: próg + σ / ξ × ((udział ponad próg × N) do potęgi ξ − 1), gdzie N to liczba klatek, raz na którą ma się to zdarzyć.`,
  answer: z2Level.level, tolerance: 2, answerText: `${fx(z2Level.level, 1)} ms`,
  mistakes: [
    { value: z2NoMinus, tolerance: 2, message: 'W nawiasie brakuje odjęcia jedynki. Bez niego poziom wychodzi za wysoki.' },
    { value: z2Wrong.level, tolerance: 2, message: `Z takim udziałem klatek ponad próg i N = ${fmtInt(Z2_WRONG_N)} wychodzi poziom raz na ${fmtInt(Z2_WRONG_N)} klatek, a pytanie dotyczy większego N.` },
  ],
  hints: [
    'Użyj wzoru na poziom raz na N klatek. Zacznij od policzenia, ile przekroczeń progu spodziewasz się w N klatkach.',
    `Udział ponad próg × N = ${fmtNum(Z1.rate, 3)} × ${fmtInt(Z2_N)} = ${fmtInt(z2Level.udzialN)}. Potem trzeba podnieść ${fmtInt(z2Level.udzialN)} do potęgi ${fmtNum(Z1.xi)}, czyli wyciągnąć pierwiastek czwartego stopnia.`,
    `${fmtInt(z2Level.udzialN)} do potęgi ${fmtNum(Z1.xi)} = ${fmtNum(z2Level.b + 1, 4)}, więc czynnik = ${fmtNum(z2Level.b + 1, 4)} − 1 = ${fmtNum(z2Level.b, 3)}. σ / ξ = ${fmtInt(Z1.sigma)} / ${fmtNum(Z1.xi)} = ${fmtInt(z2Level.a)}. Poziom = ${fmtInt(Z1.threshold)} + ${fmtInt(z2Level.a)} × ${fmtNum(z2Level.b, 3)} = ${fx(z2Level.level, 1)}.`,
  ],
  solution: [
    `udział × N = ${fmtNum(Z1.rate, 3)} × ${fmtInt(Z2_N)} = ${fmtInt(z2Level.udzialN)}`,
    `czynnik = ${fmtInt(z2Level.udzialN)} do potęgi ${fmtNum(Z1.xi)} − 1 = ${fmtNum(z2Level.b + 1, 4)} − 1 = ${fmtNum(z2Level.b, 3)}`,
    `poziom = próg + σ / ξ × czynnik = ${fmtInt(Z1.threshold)} + ${fmtInt(z2Level.a)} × ${fmtNum(z2Level.b, 3)} = ${fx(z2Level.level, 1)} ms`,
  ],
  explanation: `Raz na ${fmtInt(Z2_N)} klatek zdarza się klatka o ok. ${fx(z2Level.level, 0)} ms. Wzór obowiązuje tylko ponad progiem: gdy udział × N jest mniejszy od jedności, poziom wypadałby poniżej progu i nie ma sensu.`,
  samples: { correct: fx(z2Level.level, 0), wrong: fx(z2NoMinus, 0) },
};

// ───────────── z3: ile razy węższy przedział (predykcja na scenie) ─────────────
export const SIZE_RATIO = 10;
interface RatioState { small: Boot; large: Boot; widthSmall: number; widthLarge: number; ratio: number; xMax: number }
const NICE = [20, 40, 50, 60, 80, 100, 150, 200, 300, 400, 500, 800, 1000, 2000, 5000, 10_000, 100_000];
const CAM_TASK: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [0, 0, 0], viewHeight: 16.6, viewWidth: 22 };
const TRUTH = truePerMillion(XI_TRUE, SIGMA_TRUE, ASK_MS);

function ratioInit(env: Env): RatioState {
  const run = (n: number, stream: number): Boot => {
    const rec = generate(n, env.rng(stream), XI_TRUE, SIGMA_TRUE), fit = fitTail(rec, THRESHOLD)!;
    return intervalOf(rec, fit, ASK_MS, env.rng(STREAM_BOOT));
  };
  const small = run(N_FRAMES, STREAM_REC), large = run(N_FRAMES * SIZE_RATIO, STREAM_BIG);
  const widthSmall = round(small.upper - small.lower, 1), widthLarge = round(large.upper - large.lower, 1);
  const xMax = NICE.find((m) => m >= 1.1 * Math.max(small.upper, large.upper, REQUIRED, TRUTH)) ?? NICE[NICE.length - 1];
  return { small, large, widthSmall, widthLarge, ratio: round(widthSmall / widthLarge, 1), xMax };
}
function ratioView(s: RatioState) {
  const x0 = -7.4, x1 = 10, yAxis = -5, sx = linearScale([0, s.xMax], [x0, x1]);
  const v = (x: number, y: number, z = 0): Vec3 => [x, y, z];
  const row = (id: string, y: number, label: string, b: Boot): ActorSpec[] => [
    { kind: 'lines', id: `p-${id}`, series: [{ key: 'przedzial', points: [v(sx(b.lower), y), v(sx(b.upper), y)], color: 'orange', width: 6 }] },
    { kind: 'blocks', id: `k-${id}`, shape: 'sphere', items: [
      { key: 'dolny', pos: v(sx(b.lower), y, 0.1), size: 0.3, color: 'orange' },
      { key: 'gorny', pos: v(sx(b.upper), y, 0.1), size: 0.3, color: 'orange' }] },
    { kind: 'labels', id: `t-${id}`, items: [{ key: 'opis', pos: v(x0 + 0.1, y + 1.0), text: label, anchor: 'left', style: 'normal' }] },
  ];
  const sizeText = (n: number): string => `${fmtInt(n)} klatek`;
  return {
    camera: CAM_TASK,
    actors: [
      { kind: 'axis', id: 'os-x', from: v(x0, yAxis), to: v(x1, yAxis), ticks: axisTicks([0, s.xMax], 5, fmtInt), title: `klatek ponad ${fmtInt(ASK_MS)} ms na milion`, tickDir: [0, -1, 0] },
      { kind: 'lines', id: 'odniesienia', series: [
        { key: 'prawda', points: [v(sx(Math.min(TRUTH, s.xMax)), yAxis), v(sx(Math.min(TRUTH, s.xMax)), 5.6)], color: 'accent', width: 3 },
        { key: 'wymaganie', points: [v(sx(Math.min(REQUIRED, s.xMax)), yAxis), v(sx(Math.min(REQUIRED, s.xMax)), 5.6)], color: 'ink', width: 2, dashed: true }] },
      { kind: 'labels', id: 'podpisy', items: [
        { key: 'prawda', pos: v(sx(TRUTH) - 0.15, 6.4), text: `prawda: ${fx(TRUTH, 1)}`, anchor: 'right', color: 'accent' },
        { key: 'wymaganie', pos: v(sx(REQUIRED) + 0.15, 6.4), text: `wymaganie: ${fmtInt(REQUIRED)}`, anchor: 'left', color: 'ink' }] },
      ...row('mala', 2.4, `${sizeText(N_FRAMES)}: od ${fx(s.small.lower, 1)} do ${fx(s.small.upper, 1)}`, s.small),
      ...row('duza', -1.8, `${sizeText(N_FRAMES * SIZE_RATIO)}: od ${fx(s.large.lower, 1)} do ${fx(s.large.upper, 1)}`, s.large),
    ] as ActorSpec[],
    caption: 'Przedział 95% dla tej samej wielkości przy małym i dużym nagraniu.',
  };
}
const ratioDemo: Demo<RatioState> = {
  params: [], init: ratioInit, view: (s) => ratioView(s),
  readouts: (s): Readout[] => [
    { label: `szerokość przedziału, ${fmtInt(N_FRAMES)} klatek`, text: fx(s.widthSmall, 1), value: s.widthSmall },
    { label: `szerokość przedziału, ${fmtInt(N_FRAMES * SIZE_RATIO)} klatek`, text: fx(s.widthLarge, 1), value: s.widthLarge },
    { label: 'ile razy węższy', text: fx(s.ratio, 1), value: s.ratio, strong: true },
  ],
};
export const PREDICT_RATIO = '14.17-z3';
const z3: PredictTask = {
  kind: 'predykcja', id: PREDICT_RATIO, title: 'Ile razy węższy przedział',
  prompt: `Zwiększasz nagranie z ${fmtInt(N_FRAMES)} do ${fmtInt(N_FRAMES * SIZE_RATIO)} klatek, w tym samym świecie i z tym samym progiem. **Ile razy węższy będzie przedział dla „klatek ponad ${fmtInt(ASK_MS)} ms na milion”?**`,
  input: { type: 'number', min: 1, max: 100, step: 0.5, unit: 'razy', format: (v) => krotnie(v, 1) },
  hints: [
    'Niepewność ogona zależy od liczby przekroczeń progu, a nie od liczby wszystkich klatek.',
    `${fmtInt(SIZE_RATIO)} razy więcej klatek to ${fmtInt(SIZE_RATIO)} razy więcej przekroczeń. Przedział zwęża się mniej więcej jak pierwiastek z liczby przekroczeń, a nie proporcjonalnie do niej.`,
    `Pierwiastek z ${fmtInt(SIZE_RATIO)} to ${fx(Math.sqrt(SIZE_RATIO), 2)}, więc przedział jest ok. ${fx(Math.sqrt(SIZE_RATIO), 1)} raza węższy.`,
  ],
  explanation: `Dziesięć razy więcej klatek to dziesięć razy więcej przekroczeń, ale przedział zwęża się o pierwiastek z tej liczby, czyli ok. ${fx(Math.sqrt(SIZE_RATIO), 1)} raza (przy tak małej liczbie przekroczeń zwykle nieco mniej). Dlatego żeby zwęzić przedział dziesięciokrotnie, trzeba ${fmtInt(SIZE_RATIO ** 2)} razy dłuższego nagrania.`,
  demo: ratioDemo,
  reveal: (answer, state) => {
    const s = state as RatioState, a = Number(answer);
    const truthText = `przedział dla ${fmtInt(N_FRAMES)} klatek ma szerokość ${fx(s.widthSmall, 1)}, dla ${fmtInt(N_FRAMES * SIZE_RATIO)} klatek ${fx(s.widthLarge, 1)}: ${krotnie(s.ratio, 1)} węższy`;
    const root = Math.sqrt(SIZE_RATIO), named = Math.abs(a - SIZE_RATIO) < 1;
    const byRule = a >= 2 && a <= 4.5, byDraw = a >= s.ratio / 1.5 && a <= s.ratio * 1.5;
    const verdict = named ? 'daleko' : byRule || byDraw ? 'trafione' : (a >= 1.5 && a <= 6) || (a >= s.ratio / 2 && a <= s.ratio * 2) ? 'blisko' : 'daleko';
    const comment = named
      ? `Tyle razy więcej jest klatek, ale przedział nie zwęża się proporcjonalnie: liczy się liczba przekroczeń progu, a niepewność maleje jak jej pierwiastek (pierwiastek z ${fmtInt(SIZE_RATIO)} to ${fx(root, 2)}).`
      : verdict === 'trafione'
        ? `${byRule ? `Zgodne z rachunkiem: pierwiastek z ${fmtInt(SIZE_RATIO)} to ${fx(root, 1)} raza.` : 'Trafione w wynik tego losowania.'} W tym losowaniu wyszło ${krotnie(s.ratio, 1)}, bo przedział z pojedynczego nagrania sam jest losowy. Pierwiastek to reguła dla dużej liczby przekroczeń; przy kilkuset przekroczeniach dolna granica przedziału opiera się o zero, więc w wielu powtórzeniach zwężenie wychodzi zwykle trochę mniejsze (ok. 2,5–3 razy).`
        : 'Kierunek jest dobry, ale zwężenie to mniej więcej pierwiastek z liczby razy, jaką urosła liczba przekroczeń, a nie ona sama.';
    return { truthText, verdict, comment };
  },
  samples: { correct: 3, wrong: SIZE_RATIO },
};

// ───────────── z4: znajdź błąd w raporcie ─────────────
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.17-z4', title: 'Raport o ogonie czasu klatki',
  prompt: 'Który wniosek z raportu jest błędny? Zaznacz wszystkie błędne fragmenty.',
  context: `Raport o buildzie 1.8: nagranie ${fmtInt(N_FRAMES)} klatek, próg ${fmtInt(THRESHOLD)} ms, ${fmtInt(TAIL_RATE * N_FRAMES)} przekroczeń, kształt ξ = ${fx(XI_TRUE, 1)}, skala σ = ${fmtInt(SIGMA_TRUE)} ms, oszacowanie ${fx(TRUTH, 1)} klatek ponad ${fmtInt(ASK_MS)} ms na milion, przedział z bootstrapu od ${fmtInt(REPORT_INTERVAL[0])} do ${fmtInt(REPORT_INTERVAL[1])}. Wymaganie wydawcy: nie więcej niż ${fmtInt(REQUIRED)} na milion.`,
  segments: [
    { id: 's1', text: `Próg ${fmtInt(THRESHOLD)} ms wybraliśmy, bo od niego wykres średniej nadwyżki układa się wzdłuż prostej.`, isError: false,
      why: 'Dobrze: prosta oznacza, że od tego progu ogon zachowuje się jak rozkład uogólniony Pareto. Niższy próg mieszałby ciało z ogonem, wyższy zostawiłby za mało klatek.' },
    { id: 's2', text: `Kształt ξ = ${fx(XI_TRUE, 1)} jest większy od zera, więc ogon jest ciężki: szansa na długie klatki maleje wolniej niż wykładniczo.`, isError: false,
      why: 'Dobrze: dodatni kształt oznacza ogon wolniejszy od wykładniczego, a dla zera ogon byłby dokładnie wykładniczy.' },
    { id: 's3', text: `Oszacowanie ${fx(TRUTH, 1)} na milion jest mniejsze niż ${fmtInt(REQUIRED)}, więc build spełnia wymaganie.`, isError: true,
      why: `Przedział od ${fmtInt(REPORT_INTERVAL[0])} do ${fmtInt(REPORT_INTERVAL[1])} obejmuje ${fmtInt(REQUIRED)}. Oszacowanie punktowe nie wystarcza: wymaganie jest najpewniej spełnione, ale tego nie wykazano (ten sam kłopot co przy teście „nie gorzej niż”).` },
    { id: 's4', text: `Czas, który zdarza się raz na ${fmtInt(Z2_WRONG_N)} klatek, policzyliśmy z nagrania jako piątą od góry klatkę.`, isError: true,
      why: 'Tak liczy się wprost z danych, ale pięć klatek to bardzo chwiejny wynik z szerokim przedziałem. Model ogona korzysta ze wszystkich przekroczeń i daje stabilniejszą liczbę.' },
  ],
  correctReasoning: `Próg ${fmtInt(THRESHOLD)} ms jest dobrze wybrany, a kształt ${fx(XI_TRUE, 1)} oznacza ciężki ogon. Oszacowanie ${fx(TRUTH, 1)} na milion jest poniżej ${fmtInt(REQUIRED)}, ale przedział od ${fmtInt(REPORT_INTERVAL[0])} do ${fmtInt(REPORT_INTERVAL[1])} sięga wyżej, więc wniosek brzmi: najpewniej spełnione, nie wykazane. Poziom raz na ${fmtInt(Z2_WRONG_N)} klatek bierzemy z modelu ogona, a nie z piątej od góry klatki.`,
  hints: [
    'Dwa fragmenty są poprawne. Przy każdym zapytaj, czy wniosek wynika z samej liczby, czy z liczby razem z jej niepewnością.',
    `Spójrz na fragment o wymaganiu: porównaj ${fmtInt(REQUIRED)} z całym przedziałem, a nie z samym oszacowaniem.`,
    'Błędne są dwa fragmenty: trzeci (przedział obejmuje wymaganie, więc nie wykazano jego spełnienia) i czwarty (piąta od góry klatka to zbyt chwiejny wynik, model ogona jest stabilniejszy).',
  ],
  explanation: 'Rzadkich zdarzeń nie wystarczy porównać z progiem jedną liczbą. Do wniosku potrzebny jest przedział, a skrajny poziom lepiej brać z modelu ogona niż z kilku największych klatek.',
  samples: { correct: ['s3', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
