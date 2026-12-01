// Lekcja 10.7 — Wykrywanie punktu zmiany: koszt podziału, dolina kosztu, szanse dat, podział binarny z karą.
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { sum } from '../../stats/describe';
import {
  CONF, DAYS, DEFAULT_SEED_107, FIRST, GAIN_FIRST, GAIN_THIRD, NOISE_SD, N_ALL, N_FIRST, PENALTY_ASK, PENALTY_DEFAULT, PENALTY_SHOW,
  SCAN_FIRST, SEG_DEFAULT, SIM_COUNT, SPLIT_DEMO, SPLIT_HI, SPLIT_LO, STREAM_STEP5, TRUE_CHANGES, diffNoise, noiseVar, rangeVerdict,
  round2, scanOf, segmentDays, sumSq, splitAt, stepFiveSeries, stepNo, topDates, weightOf, widthOf, widthStudy,
} from './model';
import { sandbox } from './sandbox';
import { chartScene, fadeScene, fmtDays, fmtV, treeOverlay } from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  /** Ile kroków wykonano (0 = przed krokiem 1). */
  phase: number;
  /** Krok 3: dzień podziału z suwaka. */
  split: number;
  /** Krok 5: wielkość zmiany i szereg z generatora. */
  size: number;
  series5: number[];
  /** Krok 7: kara z suwaka. */
  penalty: number;
}

export const PREDICT_RANGE = '10.7-p-zakres';
export const PREDICT_PENALTY = '10.7-p-kara';
const P_DATE = SCAN_FIRST;
const BEST = P_DATE.changeIndex, [LO, HI] = P_DATE.dateRange;
const S2 = noiseVar(P_DATE, N_FIRST);
const cm = (n: number): string => fmtCount(n, 'zmiana', 'zmiany', 'zmian');
const dniCount = (n: number): string => fmtCount(n, 'dzień', 'dni', 'dni');
/** Różnica średnich liczona z pokazanych (zaokrąglonych) średnich. */
const diffShown = (before: number, after: number): number => round2(after) - round2(before);
const signed2 = (x: number): string => (x > 0 ? `+${fmtV(x)}` : fmtV(x));

const setup = (_env: Env): State => ({ phase: 0, split: BEST, size: 0.8, series5: [], penalty: round2(PENALTY_DEFAULT) });

function view(s: State): SceneSpec {
  const base = { xs: DAYS.slice(0, N_FIRST), axisDays: N_ALL };
  switch (s.phase) {
    case 0: case 1: return chartScene({ ...base, caption: `Każda kropka to średni czas klatki jednego dnia w Arenie (dni 0–${N_FIRST - 1}).` });
    case 2: return chartScene({ ...base, changes: [SPLIT_DEMO], deviations: true, meanLabels: true, caption: 'Niebieska kreska: średnia „przed”, pomarańczowa: średnia „po”. Cienkie kreski to odchylenia.' });
    case 3: return chartScene({ ...base, changes: [s.split], deviations: true, meanLabels: true, valley: { cost: P_DATE.cost, lo: SPLIT_LO, hi: SPLIT_HI, tau: s.split }, caption: 'Na dole: koszt podziału dla każdego dnia. Suwak przesuwa kreskę podziału.' });
    case 4: return chartScene({ ...base, changes: [BEST], meanLabels: true, valley: { cost: P_DATE.cost, lo: SPLIT_LO, hi: SPLIT_HI, tau: BEST }, probs: { p: P_DATE.probability, lo: LO, hi: HI }, caption: `Słupki: szansa każdej daty. Klamra: przedział ${fmtPct(CONF)}.` });
    case 5: {
      const sc = scanOf(s.series5);
      return chartScene({ ...base, xs: s.series5, changes: [sc.changeIndex], meanLabels: true, truth: [TRUE_CHANGES[0]], probs: { p: sc.probability, lo: sc.dateRange[0], hi: sc.dateRange[1] }, caption: 'Szereg z generatora. Przerywana kreska: prawdziwy dzień zmiany.' });
    }
    case 6: case 8: return chartScene({ xs: DAYS, axisDays: N_ALL, changes: SEG_DEFAULT.changes, meanLabels: true, tree: treeOverlay(SEG_DEFAULT), caption: 'Trzy odcinki ze średnimi. Na dole: drzewo podziałów.' });
    default: {
      const r = segmentDays(s.penalty);
      return chartScene({ xs: DAYS, axisDays: N_ALL, changes: r.changes, meanLabels: r.changes.length <= 4, tree: treeOverlay(r), caption: `Kara ${fmtNum(s.penalty, 2)}: ${cm(r.changes.length)}.` });
    }
  }
}

// ── wzory ──
function costFormula(tau: number): LiveFormula {
  const sp = splitAt(FIRST, tau), b = round2(sp.ssBefore), a = round2(sp.ssAfter);
  return {
    result: { label: `koszt podziału przed dniem ${fmtInt(tau)}`, value: b + a, text: fmtV(b + a), tag: 'koszt' },
    expr: [{ label: 'suma kwadratów odchyleń „przed” od ich średniej', value: b, text: fmtV(b), tag: 'przed' }, '+', { label: 'suma kwadratów odchyleń „po” od ich średniej', value: a, text: fmtV(a), tag: 'po' }],
  };
}
function shiftFormula(tau: number): LiveFormula {
  const sp = splitAt(FIRST, tau), d = diffShown(sp.meanBefore, sp.meanAfter);
  return {
    result: { label: 'zmiana poziomu (ms)', value: d, text: fmtV(d) },
    expr: [{ label: 'średnia „po”', value: round2(sp.meanAfter), text: fmtV(sp.meanAfter), tag: 'po' }, '−', { label: 'średnia „przed”', value: round2(sp.meanBefore), text: fmtV(sp.meanBefore), tag: 'przed' }],
  };
}
const S2_SHOWN = Math.round(S2 * 1000) / 1000, BEST_SHOWN = round2(P_DATE.bestCost);
const noiseFormula: LiveFormula = {
  result: { label: 'wariancja szumu', value: BEST_SHOWN / (N_FIRST - 2), text: fmtFixed(S2, 3) },
  expr: [{ label: 'najmniejszy koszt', value: BEST_SHOWN, text: fmtV(P_DATE.bestCost), tag: 'koszt' }, '/', { label: '(liczba dni − 2)', value: N_FIRST - 2, text: fmtInt(N_FIRST - 2) }],
};
const NEXT = topDates(P_DATE, 2)[1];
const weightFormula: LiveFormula = {
  result: { label: `waga dnia ${fmtInt(NEXT)}`, value: weightOf(P_DATE, N_FIRST, NEXT), text: fmtV(weightOf(P_DATE, N_FIRST, NEXT)), tag: 'szansa' },
  expr: ['e do potęgi (−(', { label: `koszt dnia ${fmtInt(NEXT)}`, value: round2(P_DATE.cost[NEXT]), text: fmtV(P_DATE.cost[NEXT]), tag: 'koszt' }, '−', { label: 'najmniejszy koszt', value: BEST_SHOWN, text: fmtV(P_DATE.bestCost), tag: 'koszt' }, ') / (2 ×', { label: 'wariancja szumu', value: S2_SHOWN, text: fmtFixed(S2, 3) }, '))'],
  note: 'Najlepszy dzień ma wagę 1; daty z kosztem o kilka dziesiątych wyżej mają wagę niewiele mniejszą.',
};
let wSum = 0;
for (let t = SPLIT_LO; t <= SPLIT_HI; t++) wSum += weightOf(P_DATE, N_FIRST, t);
const W_SUM = round2(wSum);
const chanceFormula: LiveFormula = {
  result: { label: `szansa dnia ${fmtInt(BEST)}`, value: 1 / W_SUM, text: fmtPct(1 / W_SUM), tag: 'szansa' },
  expr: [{ label: `waga dnia ${fmtInt(BEST)}`, value: 1, text: '1' }, '/', { label: 'suma wag wszystkich dni', value: W_SUM, text: fmtV(W_SUM) }],
};
const ROOT = SEG_DEFAULT.root;
/** Koszty z 3 miejscami, żeby zysk zgadzał się z „4,11” w tekście i drzewie (4,114). */
const round3 = (x: number): number => Math.round(x * 1000) / 1000;
const NO_SPLIT = round3(sumSq(DAYS)), WITH_SPLIT = round3(splitAt(DAYS, ROOT.tau!).cost);
const gainFormula: LiveFormula = {
  result: { label: `zysk podziału przed dniem ${fmtInt(ROOT.tau!)}`, value: NO_SPLIT - WITH_SPLIT, text: fmtFixed(NO_SPLIT - WITH_SPLIT, 3), tag: 'podzial' },
  expr: [{ label: `koszt bez podziału (${fmtInt(N_ALL)} dni)`, value: NO_SPLIT, text: fmtFixed(NO_SPLIT, 3) }, '−', { label: 'koszt z podziałem', value: WITH_SPLIT, text: fmtFixed(WITH_SPLIT, 3), tag: 'podzial' }],
};
const SECOND_HUMP = topDates(P_DATE, 3)[2];
const segShift = (before: number, after: number, k: number): LiveFormula => ({
  result: { label: `zmiana ${k} (ms)`, value: diffShown(before, after), text: signed2(diffShown(before, after)), tag: 'podzial' },
  expr: [{ label: `średnia odcinka ${k + 1}`, value: round2(after), text: fmtV(after), tag: `odcinek${k + 1}` }, '−', { label: `średnia odcinka ${k}`, value: round2(before), text: fmtV(before), tag: `odcinek${k}` }],
});
/** Krok 8: typowy rozrzut różnicy średnich odcinka 1 i 3 (wariancja szumu z kroku 4). */
const BACK_N1 = SEG_DEFAULT.changes[0], BACK_N3 = N_ALL - SEG_DEFAULT.changes[SEG_DEFAULT.changes.length - 1];
const BACK_INV = Math.round((1 / BACK_N1 + 1 / BACK_N3) * 10000) / 10000;
const BACK_SE = Math.sqrt(S2_SHOWN * (1 / BACK_N1 + 1 / BACK_N3)), BACK_SE_SHOWN = round2(BACK_SE);
const backSeFormula: LiveFormula = {
  result: { label: 'typowy rozrzut różnicy średnich odcinków 1 i 3 (ms)', value: BACK_SE, text: fmtV(BACK_SE) },
  expr: ['√(', { label: `wariancja szumu (krok ${stepNo('szanse')})`, value: S2_SHOWN, text: fmtFixed(S2, 3) }, '× (1 /', { label: 'dni odcinka 1', value: BACK_N1, text: fmtInt(BACK_N1) }, '+ 1 /', { label: 'dni odcinka 3', value: BACK_N3, text: fmtInt(BACK_N3) }, '))'],
  note: `= √(${fmtFixed(S2, 3)} × ${fmtNum(BACK_INV, 4)}). Średnia z mniejszej liczby dni waha się bardziej; wariancja różnicy dwóch niezależnych średnich to suma ich wariancji.`,
};
const DN = diffNoise(DAYS), SD_SHOWN = Math.round(DN.sd * 1000) / 1000, V_SHOWN = Math.round(DN.v * 1000) / 1000, LN_SHOWN = round2(Math.log(N_ALL));
const GEN_VAR = NOISE_SD * NOISE_SD;
const sdFormula: LiveFormula = {
  result: { label: 'odporny rozrzut różnic', value: SD_SHOWN, text: fmtFixed(DN.sd, 3) },
  expr: ['1,4826', '×', { label: 'MAD różnic dzień do dnia', value: DN.mad, text: fmtFixed(DN.mad, 2) }],
};
const varFormula: LiveFormula = {
  result: { label: 'wariancja szumu z różnic', value: V_SHOWN, text: fmtFixed(DN.v, 3) },
  expr: [{ label: 'odporny rozrzut różnic', value: SD_SHOWN, text: fmtFixed(DN.sd, 3) }, '×', { label: 'odporny rozrzut różnic', value: SD_SHOWN, text: fmtFixed(DN.sd, 3) }, '/', '2'],
  note: `Różnica dwóch sąsiednich dni ma dwa razy większą wariancję niż jeden dzień, stąd dzielenie przez 2. Sam skok poziomu psuje tylko jedną różnicę. ${DN.v < S2 ? 'To mniej' : 'To więcej'} niż ${fmtFixed(S2, 3)} z kroku ${stepNo('szanse')}, choć obie liczby szacują tę samą wariancję szumu. Mediana różnic z danych zaokrąglonych do 0,1 jest zgrubna (tu MAD wyszedł ${fmtFixed(DN.mad, 2)}), więc kara z tych danych jest ${DN.v < GEN_VAR ? 'niższa' : 'wyższa'} niż zwykle: przy wariancji szumu z generatora (${fmtNum(NOISE_SD)}² = ${fmtNum(GEN_VAR)}) wyszłoby 3 × ${fmtNum(GEN_VAR)} × ${fmtV(Math.log(N_ALL))} = ${fmtV(3 * GEN_VAR * LN_SHOWN)}.`,
};
const penaltyFormula: LiveFormula = {
  result: { label: 'kara domyślna', value: PENALTY_DEFAULT, text: fmtV(PENALTY_DEFAULT), tag: 'podzial' },
  expr: ['3', '×', { label: 'wariancja szumu z różnic', value: V_SHOWN, text: fmtFixed(DN.v, 3) }, '×', { label: 'ln(liczba dni)', value: LN_SHOWN, text: fmtV(Math.log(N_ALL)) }],
  note: `ln to logarytm naturalny: potęga, do której trzeba podnieść e ≈ 2,718, żeby dostać ${fmtInt(N_ALL)}. Rośnie powoli z liczbą dni, bo dłuższy szereg daje więcej miejsc na przypadkowy „podział”.`,
};

// ── predykcje ──
const predictRange: PredictTask = {
  kind: 'predykcja', id: PREDICT_RANGE, title: 'Kiedy zmienił się poziom',
  prompt: 'Popatrz na kropki. **Zaznacz zakres dni, w którym — Twoim zdaniem — poziom się zmienił.** Zakres może być wąski albo szeroki: wybierz taki, za który ręczysz.',
  input: { type: 'range', min: 0, max: N_FIRST - 1, step: 1, format: (v) => fmtInt(v) },
  hints: ['Szukaj miejsca, od którego kropki trzymają się innego poziomu, a nie pojedynczej najniższej kropki.', 'Przed zmianą kropki skaczą wokół jednego poziomu, po zmianie wokół drugiego. Szum dnia jest duży, więc granica jest rozmyta.', 'Policz w pamięci średnią kilku dni z każdej strony kandydata. Granica między dwoma poziomami leży gdzieś w środku miesiąca, a pewność daty wynosi kilka dni, nie jeden.'],
  explanation: `Algorytm wskazuje przedział ${fmtDays(LO, HI)}: szum dnia jest podobny do wielkości zmiany, więc żaden pojedynczy dzień nie jest pewny.`,
  revealAt: 'pewnosc',
  reveal: (answer) => {
    const r = answer as [number, number], lo = Math.min(...r), hi = Math.max(...r);
    const verdict = rangeVerdict(r, TRUE_CHANGES[0], widthOf(P_DATE));
    const algo = `Algorytm: ${fmtDays(LO, HI)}, najpewniejszy ${fmtInt(BEST)} (szansa ${fmtPct(P_DATE.probability[BEST])}); prawdziwy dzień zmiany z generatora: ${fmtInt(TRUE_CHANGES[0])}.`;
    const c = verdict === 'trafione' ? 'Twój zakres obejmuje prawdziwy dzień i nie jest dużo szerszy niż przedział algorytmu.'
      : verdict === 'blisko' ? `Zakres obejmuje prawdziwy dzień, ale ma ${dniCount(hi - lo + 1)}: oko nie odważyło się zawęzić tak, jak pozwalają dane.`
        : 'Zakres nie obejmuje dnia zmiany. Najniższe kropki to szum na nowym poziomie, a zmiana zaczyna się wcześniej, tam, gdzie kropki zaczynają się trzymać niżej.';
    return { truthText: fmtDays(LO, HI), verdict, comment: `${algo} ${c}` };
  },
  samples: { correct: [LO, HI], wrong: [26, 27] },
};
const ZERO_AT_ASK = segmentDays(PENALTY_ASK).changes.length;
const predictPenalty: PredictTask = {
  kind: 'predykcja', id: PREDICT_PENALTY, title: 'Duża kara',
  prompt: `Przy karze domyślnej algorytm znalazł dwie zmiany. **Co się stanie przy karze ${fmtNum(PENALTY_ASK)}?**`,
  input: { type: 'choice', options: [
    { id: 'zero', text: 'Nie znajdzie żadnej zmiany' },
    { id: 'jedna', text: 'Zostanie jedna zmiana, ta większa' },
    { id: 'dwie', text: 'Nadal dwie zmiany' },
    { id: 'wiecej', text: 'Znajdzie więcej zmian' },
  ] },
  hints: ['Algorytm zagląda w kawałki tylko wtedy, gdy przyjmie pierwszy podział.', 'Popatrz na zysk pierwszego podziału w drzewie i porównaj go z nową karą.', `Pierwszy podział ma zysk ${fmtV(GAIN_FIRST)}, mniej niż kara ${fmtNum(PENALTY_ASK)}: nie zostaje przyjęty, więc kawałki nie są w ogóle sprawdzane.`],
  explanation: `Pierwszy podział ma zysk tylko ${fmtV(GAIN_FIRST)}: dwie zmiany w przeciwne strony częściowo się znoszą, więc całość podzielona raz zyskuje mało.`,
  reveal: (answer) => {
    const ok = answer === 'zero';
    const comment = ok
      ? `Tak. Zysk pierwszego podziału (${fmtV(GAIN_FIRST)}) nie przekracza kary, więc algorytm kończy na całości, choć w kawałku ${fmtDays(ROOT.children[0].a, ROOT.children[0].b - 1)} czeka zmiana z zyskiem ${fmtV(ROOT.children[0].gain)}.`
      : answer === 'jedna'
        ? `Kusi, bo zmiana przed dniem ${fmtInt(TRUE_CHANGES[0])} ma większy zysk (${fmtV(ROOT.children[0].gain)}). Ale algorytm do niej nie dojdzie: najpierw musi przyjąć podział całości, a ten ma zysk tylko ${fmtV(GAIN_FIRST)}.`
        : `Kara ${fmtNum(PENALTY_ASK)} jest większa niż zysk pierwszego podziału (${fmtV(GAIN_FIRST)}), więc nie zostaje żadna zmiana.`;
    return { truthText: cm(ZERO_AT_ASK), verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'zero', wrong: 'jedna' },
};

// ── kroki ──
const S30 = splitAt(FIRST, SPLIT_DEMO), S_BEST = splitAt(FIRST, BEST), NEAR = splitAt(FIRST, NEXT);
const ALL41 = splitAt(FIRST, 0).cost;
const sumShown = (xs: readonly number[]): string => fmtFixed(sum(xs), 1);
const ONE = scanOf(DAYS);
/** Krok 5, „Po co”: wnioski z badania szerokości przedziału (mediana z 1 000 szeregów na każdą wielkość zmiany). */
function certaintyText(): string {
  const w = widthStudy(), small = w[0], one = w.find((r) => r.width <= 1), last = w[w.length - 1];
  const smallTxt = small.size < NOISE_SD
    ? `Zmiana mniejsza niż jedno odchylenie szumu (${fmtNum(NOISE_SD)} ms) rozmywa się na ${small.width >= 20 ? 'prawie cały miesiąc' : 'wiele dni'} (przy ${fmtNum(small.size)} ms przedział ma typowo ${dniCount(small.width)}).`
    : `Przy zmianie ${fmtNum(small.size)} ms przedział ma typowo ${dniCount(small.width)}.`;
  const oneTxt = one
    ? `Do jednego dnia da się ją przypisać dopiero przy zmianie o ${fmtNum(one.size)} ms (${fmtNum(one.size / NOISE_SD, 1)} odchylenia szumu).`
    : `Nawet przy zmianie o ${fmtNum(last.size)} ms przedział ma typowo ${dniCount(last.width)}.`;
  return `${smallTxt} ${oneTxt}`;
}

const steps: Array<Step<State>> = [
  {
    id: 'pytanie', title: `Pierwsze ${fmtInt(N_FIRST)} dni`, predict: predictRange,
    what: `Na wykresie jest ${dniCount(N_FIRST)} (0–${N_FIRST - 1}) średniego czasu klatki w Arenie. Gdzieś na przełomie trzeciego i czwartego tygodnia weszła poprawka wydajności. Czy był skok, sprawdziliśmy w 8.G6. Teraz pytamy: **kiedy** i **o ile**.`,
    why: `Najpierw oko, potem rachunek. Twój zakres zestawimy z wynikiem w kroku ${stepNo('pewnosc')}: zobaczysz, czy oko było zbyt pewne, czy zbyt ostrożne.`,
    apply: (s) => ({ ...s, phase: 1 }),
  },
  {
    id: 'koszt', title: 'Koszt jednego podziału',
    what: `Dzielimy szereg przed dniem ${fmtInt(SPLIT_DEMO)}: „przed” to dni 0–${SPLIT_DEMO - 1}, średnia = ${sumShown(FIRST.slice(0, SPLIT_DEMO))} / ${fmtInt(SPLIT_DEMO)} = ${fmtV(S30.meanBefore)} ms; „po” to dni ${SPLIT_DEMO}–${N_FIRST - 1}, średnia = ${sumShown(FIRST.slice(SPLIT_DEMO))} / ${fmtInt(N_FIRST - SPLIT_DEMO)} = ${fmtV(S30.meanAfter)} ms. Cienkie kreski to odchylenia kropek od średniej ich części. Podnosimy je do kwadratu i sumujemy w obu częściach: to [[koszt podziału]] (segmentation cost). Bez podziału (jedna średnia dla wszystkich dni) suma kwadratów wynosi ${fmtV(ALL41)}.`,
    why: `Dobry podział zostawia obie części „płaskie” wokół własnych średnich, więc zostaje mało niewyjaśnionego rozrzutu. To ta sama suma kwadratów odchyleń co w wariancji (zob. 1.4). Podział przed dniem ${fmtInt(SPLIT_DEMO)} zbija ją z ${fmtV(ALL41)} do ${fmtV(round2(S30.ssBefore) + round2(S30.ssAfter))}. W kroku ${stepNo('dolina')} sprawdzimy każdy dzień.`,
    formulas: () => [costFormula(SPLIT_DEMO)],
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'dolina', title: 'Dolina kosztu', controls: ['podzial'],
    what: (s) => `Kreska podziału przechodzi przez dni ${SPLIT_LO}–${SPLIT_HI}, a dolny wykres zapisuje koszt każdego podziału. Najniższy koszt wypada przed dniem ${fmtInt(BEST)}: koszt = ${fmtV(S_BEST.ssBefore)} + ${fmtV(S_BEST.ssAfter)} = ${fmtV(round2(S_BEST.ssBefore) + round2(S_BEST.ssAfter))}, a zmiana = ${fmtV(S_BEST.meanAfter)} − ${fmtV(S_BEST.meanBefore)} = ${fmtV(diffShown(S_BEST.meanBefore, S_BEST.meanAfter))} ms. Suwak „dzień podziału” ustawia kreskę ręcznie: teraz stoi przed dniem ${fmtInt(s.split)}.`,
    why: `Najlepsza data to dno doliny. Ale dno jest płaskie: przed dniem ${fmtInt(NEXT)} koszt wynosi ${fmtV(NEAR.cost)}, prawie tyle samo co ${fmtV(S_BEST.cost)}. Krok ${stepNo('szanse')} zamieni tę płaskość na liczbę.`,
    formulas: (s) => [costFormula(s.split), shiftFormula(BEST)],
    apply: (s, env) => ({ ...s, phase: 3, split: Math.round(Number(env.params.podzial ?? BEST)) }),
    animate: {
      duration: 3, lead: `Kreska podziału przesuwa się od dnia ${SPLIT_LO} do dnia ${SPLIT_HI}; pod spodem rośnie wykres kosztu.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        const k = Math.round(SPLIT_LO + ease(t) * (SPLIT_HI - SPLIT_LO));
        return chartScene({ xs: FIRST, axisDays: N_ALL, changes: [k], deviations: true, meanLabels: true, valley: { cost: P_DATE.cost, lo: SPLIT_LO, hi: SPLIT_HI, tau: k, upto: k }, caption: view(next).caption ?? '' });
      },
    },
  },
  {
    id: 'szanse', title: 'Od kosztu do szansy daty',
    what: `Każdemu dniowi podziału dajemy wagę: waga daty = e do potęgi (−(koszt − najmniejszy koszt) / (2 × wariancja szumu)). Liczba e ≈ 2,718 to ta sama stała co we wzorze rozkładu normalnego (zob. 3.9). Wariancję szumu bierzemy z najlepszego podziału. Dzień ${fmtInt(SPLIT_DEMO)} ma wagę ${fmtFixed(weightOf(P_DATE, N_FIRST, SPLIT_DEMO), 3)}. Wagi dzielimy przez ich sumę i dostajemy szanse: ${fmtList(topDates(P_DATE, 4).map((d) => `dzień ${fmtInt(d)} → ${fmtPct(P_DATE.probability[d])}`))}. Najmniejszy zbiór najbardziej prawdopodobnych dat o łącznej szansie co najmniej ${fmtPct(CONF)} obejmuje ${fmtDays(LO, HI)}: to [[przedział daty zmiany]] (change-point date interval).`,
    why: `Różnica kosztu o kilka dziesiątych to tyle, ile robi sam szum, więc taka data jest „prawie tak samo dobra”. Szanse liczy się podobnie jak przy aktualizacji przekonania (zob. 2.7), gdy na starcie każda data jest jednakowo możliwa. Przedział nie musi być symetryczny: drugi garb przy dniu ${fmtInt(SECOND_HUMP)} to też kandydat.`,
    formulas: () => [noiseFormula, weightFormula, chanceFormula],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'pewnosc', title: 'Od czego zależy pewność daty', controls: ['wielkosc'],
    what: (s) => {
      const sc = scanOf(s.series5), w = widthStudy();
      return `Teraz szereg z generatora: ${dniCount(N_FIRST)}, szum dnia ${fmtNum(NOISE_SD)} ms, zmiana o −${fmtFixed(s.size, 1)} ms od dnia ${fmtInt(TRUE_CHANGES[0])}. W tym losowaniu przedział ${fmtPct(CONF)} to ${fmtDays(sc.dateRange[0], sc.dateRange[1])} (${dniCount(widthOf(sc))}), najpewniejszy dzień ${fmtInt(sc.changeIndex)} (szansa ${fmtPct(sc.probability[sc.changeIndex])}). W ${fmtInt(SIM_COUNT)} takich szeregach typowa szerokość przedziału (mediana) wynosi: ${fmtList(w.map((r) => `przy zmianie ${fmtNum(r.size)} ms — ${dniCount(r.width)}`))}. Przedział obejmuje prawdziwy dzień w ${fmtPct(Math.min(...w.map((r) => r.cover)))}–${fmtPct(Math.max(...w.map((r) => r.cover)))} szeregów.`;
    },
    why: (s) => `Data jest tak pewna, jak duża jest zmiana względem szumu dnia. ${certaintyText()} Teraz zmiana ma ${fmtFixed(s.size / NOISE_SD, 1)} odchylenia szumu. Porównaj ten przedział ze swoim zakresem z kroku 1.`,
    formulas: (s) => [{ result: { label: 'zmiana w odchyleniach szumu', value: s.size / NOISE_SD, text: fmtFixed(s.size / NOISE_SD, 1) }, expr: [{ label: 'wielkość zmiany (ms)', value: s.size, text: fmtFixed(s.size, 1) }, '/', { label: 'szum dnia (ms)', value: NOISE_SD, text: fmtFixed(NOISE_SD, 1) }] }],
    apply: (s, env) => {
      const size = Number(env.params.wielkosc ?? 0.8);
      return { ...s, phase: 5, size, series5: stepFiveSeries(env.rng(STREAM_STEP5), size) };
    },
  },
  {
    id: 'binarny', title: 'Więcej niż jedna zmiana: podział binarny',
    what: `Dochodzą dni ${N_FIRST}–${N_ALL - 1}, a poziom wraca w górę. Jedna zmiana „na siłę” na całych ${fmtInt(N_ALL)} dniach wypada przed dniem ${fmtInt(ONE.changeIndex)} z przedziałem ${fmtDays(ONE.dateRange[0], ONE.dateRange[1])}: szeroko i myląco, bo model jednej zmiany nie pasuje do danych. Dlatego [[podział binarny]] (binary segmentation): dziel całość w najlepszym miejscu, jeśli zysk = koszt bez podziału − koszt z podziałem przekracza [[kara|karę]] (penalty); potem powtórz w każdym kawałku; skończ, gdy żaden podział nie jest wart kary. Przebieg przy karze ${fmtV(PENALTY_DEFAULT)}: przed dniem ${fmtInt(ROOT.tau!)} (zysk ${fmtV(ROOT.gain)}), w kawałku ${fmtDays(ROOT.children[0].a, ROOT.children[0].b - 1)} przed dniem ${fmtInt(ROOT.children[0].tau!)} (zysk ${fmtV(ROOT.children[0].gain)}), w kawałku ${fmtDays(ROOT.children[1].a, ROOT.children[1].b - 1)} najlepszy przed dniem ${fmtInt(ROOT.children[1].tau!)} (zysk ${fmtV(ROOT.children[1].gain)}, odrzucony).`,
    why: `Każdy kolejny podział zawsze trochę obniża koszt, nawet w czystym szumie. Kara mówi, ile musi obniżyć, żebyśmy uwierzyli w nową zmianę. Skąd ${fmtV(PENALTY_DEFAULT)} — w kroku ${stepNo('kara')}.`,
    formulas: () => [gainFormula],
    apply: (s) => ({ ...s, phase: 6 }),
    animate: {
      duration: 2.5, lead: `Szereg z generatora gaśnie, wracają dni lekcji, a za nimi dochodzą dni ${N_FIRST}–${N_ALL - 1}.`,
      frame: (prev, next, t) => {
        if (t <= 0) return view(prev);
        if (t >= 1) return view(next);
        if (t < 0.3) return fadeScene(view(prev), 1 - ease(phase(t, 0, 0.3)));
        const sc = chartScene({ xs: DAYS, axisDays: N_ALL, shown: N_FIRST, appear: ease(phase(t, 0.5, 1)), changes: phase(t, 0.5, 1) > 0.5 ? SEG_DEFAULT.changes : [], meanLabels: true, caption: view(next).caption ?? '' });
        return fadeScene(sc, ease(phase(t, 0.3, 0.5)));
      },
    },
  },
  {
    id: 'kara', title: 'Ile zmian „istnieje” — zależy od kary', controls: ['kara'], predict: predictPenalty,
    what: (s) => {
      const r = segmentDays(s.penalty);
      const shown = PENALTY_SHOW.map((p) => `${fmtNum(p)} → ${cm(segmentDays(p).changes.length)}`);
      return `Kara domyślna = 3 × wariancja szumu × ln(liczba dni). Wariancję szumu liczymy tu z różnic dzień do dnia, odpornie: tak nie psują jej same zmiany poziomu. Suwak „kara” zmienia próg. Przy tych samych danych: ${fmtList(shown, 'i')}; od ${fmtV(GAIN_THIRD)} do ${fmtV(GAIN_FIRST)} — dokładnie dwie. Teraz kara ${fmtNum(s.penalty, 2)}: ${cm(r.changes.length)}${r.changes.length ? ` (przed ${r.changes.length === 1 ? 'dniem' : 'dniami'} ${fmtList(r.changes.map((c) => fmtInt(c)))})` : ''}.`;
    },
    why: 'Karę ustala się z góry, jak próg alarmu w lekcji 10.6, a nie po obejrzeniu wyniku. Kto przesuwa karę, aż wyjdzie „ładna” liczba zmian, chodzi po ogrodzie ścieżek (zob. 7.9). Kara domyślna zakłada też, że szum dni jest niezależny: bez pamięci i bez rytmu tygodnia. Przy szumie z pamięcią (zob. 10.2) wolne wędrówki szumu wyglądają jak zmiany poziomu i algorytm je tnie, dlatego po podziale sprawdza się autokorelację reszt.',
    formulas: () => [sdFormula, varFormula, penaltyFormula],
    apply: (s, env) => ({ ...s, phase: 7, penalty: Number(env.params.kara ?? round2(PENALTY_DEFAULT)) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => {
      const [m1, m2, m3] = SEG_DEFAULT.means, d1 = diffShown(m1, m2), d2 = diffShown(m2, m3);
      const top2 = topDates(P_DATE, 2).sort((a, b) => a - b);
      const gap = Math.abs(diffShown(m1, m3)), noise = gap < 2 * BACK_SE_SHOWN;
      const back = noise
        ? `poprawka została cofnięta. Poziom po dniu ${fmtInt(SEG_DEFAULT.changes[1])} (${fmtV(m3)} ms) różni się od poziomu sprzed dnia ${fmtInt(SEG_DEFAULT.changes[0])} (${fmtV(m1)} ms) tylko o ${fmtV(gap)} ms. Typowy rozrzut różnicy średnich takich odcinków to ok. ${fmtV(BACK_SE_SHOWN)} ms, więc to szum, a nie ${round2(m3) > round2(m1) ? 'nadwyżka' : 'niedobór'}`
        : round2(m3) > round2(m1) ? 'poprawka została cofnięta, i to z nadwyżką' : 'poprawka została cofnięta częściowo';
      return `Poziom zmienił się dwa razy. Od dnia ${fmtInt(SEG_DEFAULT.changes[0])} (najpewniej dni ${fmtInt(top2[0])}–${fmtInt(top2[1])}, przedział ${fmtPct(CONF)}: ${fmtDays(LO, HI)}) w dół: zmiana = ${fmtV(m2)} − ${fmtV(m1)} = ${fmtV(d1)} ms. Od dnia ${fmtInt(SEG_DEFAULT.changes[1])} z powrotem w górę: zmiana = ${fmtV(m3)} − ${fmtV(m2)} = ${signed2(d2)} ms. Wniosek: ${back}.`;
    },
    why: 'Datę wdrożenia szukamy w dzienniku wdrożeń w całym przedziale, nie w jednym dniu. Czy zmiana była skutkiem wdrożenia, a nie czegoś równoległego, rozstrzygają lekcje 11.7 i 11.14.',
    formulas: () => { const [m1, m2, m3] = SEG_DEFAULT.means; return [segShift(m1, m2, 1), segShift(m2, m3, 2), backSeFormula]; },
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '10.7', title: 'Kiedy dokładnie klatka przyspieszyła — i czy tylko raz?', part: 10, level: 'rdzeń', requires: ['10.1'], defaultSeed: DEFAULT_SEED_107,
  question: `Przez ${fmtInt(N_ALL)} dni zapisywano średni dzienny czas klatki w Arenie (dni 0–${N_ALL - 1}). Gdzieś na przełomie trzeciego i czwartego tygodnia weszła poprawka wydajności, a później coś mogło ją częściowo cofnąć. Którego dnia poziom się zmienił, jak pewna jest ta data i czy zmian było więcej niż jedna?`,
  params: [
    { id: 'podzial', label: 'dzień podziału', help: 'Pierwszy dzień części „po”.', kind: 'slider', default: BEST, min: SPLIT_LO, max: SPLIT_HI, step: 1, format: (v) => `przed dniem ${fmtInt(v)}` },
    { id: 'wielkosc', label: 'wielkość zmiany', kind: 'slider', default: 0.8, min: 0.2, max: 2, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'kara', label: 'kara', kind: 'slider', default: round2(PENALTY_DEFAULT), min: 0.1, max: 10, step: 0.01, scale: 'log', format: (v) => fmtNum(v, 2) },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
