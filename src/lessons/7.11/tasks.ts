/**
 * Lekcja 7.11 — zadania: ranking szkodliwości, dobór założenia do scenariusza, predykcja 8 × 50,
 * efektywna liczebność, znajdź błąd w notatce.
 */
import { fmtCount, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, FindErrorTask, MethodTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { ANCHOR, EXPERIMENTS, ICC_SHOWN, PROBKI, ROZRZUTY, SCN, STREAM, SZEREG, countAlarms, deff, drawWorld, runBatch, type Alarms, type Scenario, type World } from './model';
import { sceneOf } from './scene';

const N100 = fmtInt(EXPERIMENTS);
const pct = (x: number): string => fmtPct(x);

// ───────────────────────────── 1. kolejność ─────────────────────────────

export const P8 = { sessions: 8, samples: 50 } as const;
const order: OrderTask = {
  kind: 'kolejnosc',
  id: '7.11-z1',
  title: 'Które naruszenie szkodzi najbardziej',
  prompt: `Cztery porównania bez prawdziwego efektu, każde łamie jedno założenie. Ułóż je od najgroźniejszego (najwięcej fałszywych alarmów na ${N100} eksperymentów) do najmniej groźnego.`,
  items: [
    { id: 'probki', text: `Próbki czasu klatki: ${fmtInt(P8.sessions)} sesji na grupę po ${fmtInt(P8.samples)} próbek, liczone jak niezależne obserwacje.`, why: `W symulacji offline ok. ${pct(ANCHOR.p8x50)} fałszywych alarmów: test widzi ${fmtInt(P8.sessions * P8.samples)} wartości w grupie, a niezależnych sesji jest ${fmtInt(P8.sessions)}.` },
    { id: 'minuty', text: `Minuty jednego szeregu z pamięcią ${fmtNum(SZEREG.phi)}: ${fmtInt(SZEREG.minutes)} przed i ${fmtInt(SZEREG.minutes)} po wdrożeniu, liczone jak niezależne.`, why: `Ok. ${pct(ANCHOR.szereg)}: sąsiednie minuty są podobne, więc minut niezależnych jest dużo mniej, niż minut w ogóle. To też niezależność, tylko w czasie.` },
    { id: 'rozrzuty', text: `Mała grupa „po” (${fmtInt(ROZRZUTY.small)} sesji) o ${fmtInt(ROZRZUTY.ratio)} razy większym rozrzucie niż duża grupa „przed” (${fmtInt(ROZRZUTY.big)} sesji).`, why: `Ok. ${pct(ANCHOR.r80)}: wspólne odchylenie pochodzi głównie z dużej, spokojnej grupy, więc test zaniża błąd standardowy.` },
    { id: 'ogon', text: 'Długi ogon długości sesji przy równych grupach o podobnym kształcie.', why: `Ok. ${pct(ANCHOR.ksztalt)}, czyli obietnica trzymana: średnie grup mają kształt bliski dzwonu. Długi ogon kosztuje moc, nie fałszywe alarmy.` },
  ],
  hints: [
    'Które naruszenie zmienia liczbę niezależnych obserwacji, a które tylko kształt?',
    'Przypomnij sobie kroki 2–5: próbki, minuty, rozrzuty, długi ogon.',
    `Liczby z symulacji: ${pct(ANCHOR.p8x50)}, ${pct(ANCHOR.szereg)}, ${pct(ANCHOR.r80)} i ${pct(ANCHOR.ksztalt)}.`,
  ],
  explanation: `Niezależność jest na szczycie: próbki i minuty dają ${pct(ANCHOR.szereg)}–${pct(ANCHOR.p8x50)} alarmów zamiast ${pct(ANCHOR.ksztalt)}. Różne rozrzuty przy nierównych grupach są w środku, długi ogon na końcu.`,
  samples: { correct: ['probki', 'minuty', 'rozrzuty', 'ogon'], wrong: ['ogon', 'rozrzuty', 'minuty', 'probki'] },
};

// ───────────────────────────── 2. dobierz założenie ─────────────────────────────

const method: MethodTask = {
  kind: 'dobierz-metode',
  id: '7.11-z2',
  title: 'Które założenie jest złamane',
  prompt: 'Do każdego porównania wybierz założenie, które łamie (albo „nic nie złamane”).',
  options: [
    { id: 'niezaleznosc', label: 'niezależność' },
    { id: 'rozrzuty', label: 'równość rozrzutów' },
    { id: 'ksztalt', label: 'kształt rozkładu' },
    { id: 'nic', label: 'nic nie złamane' },
  ],
  scenarios: [
    { id: 'a', text: `Porównujemy ${fmtInt(12000)} próbek pozycji z ${fmtInt(30)} sesji przed i ${fmtInt(30)} po.`, correct: 'niezaleznosc', why: 'Próbki tej samej sesji są do siebie podobne; jednostką jest sesja, nie próbka.' },
    { id: 'b', text: `Czas klatki: ${fmtInt(300)} sesji przed, ${fmtInt(40)} po wdrożeniu na kanale beta; na becie rozrzut dwa razy większy.`, correct: 'rozrzuty', why: 'Mała grupa ma większy rozrzut, a liczebności są nierówne: test ze wspólnym odchyleniem alarmuje za często. Lekarstwo: osobne błędy standardowe.' },
    { id: 'c', text: `Długość sesji, ${fmtInt(500)} + ${fmtInt(500)} losowych sesji, długi ogon w obu grupach.`, correct: 'ksztalt', why: 'Kształt odbiega od dzwonu, ale przy dużych, równych grupach o podobnym kształcie to zwykle nieszkodliwe dla fałszywych alarmów.' },
    { id: 'd', text: `Średni czas klatki sesji, ${fmtInt(200)} + ${fmtInt(200)} losowych sesji różnych graczy, podobne rozrzuty.`, correct: 'nic', why: 'Jednostki są niezależne, rozrzuty podobne, grupy duże i równe: test dotrzymuje obietnicy.' },
    { id: 'e', text: `Sesje ${fmtInt(50)} graczy, każdy ma ok. ${fmtInt(20)} sesji w każdym okresie; test na ${fmtInt(1000)} + ${fmtInt(1000)} sesjach.`, correct: 'niezaleznosc', why: 'Sesje jednego gracza są do siebie podobne (ten sam sprzęt, te same nawyki); jednostką jest gracz.' },
  ],
  hints: [
    'Zacznij od pytania: co jest jednym wierszem i czy wiersze są od siebie niezależne?',
    'Dwa scenariusze łamią niezależność, jeden nic nie łamie.',
    'a i e: niezależność (próbki w sesjach, sesje w graczach); b: równość rozrzutów; c: kształt; d: nic.',
  ],
  explanation: 'Najpierw jednostka: próbki w sesjach i sesje w graczach to zależność. Potem rozrzuty przy nierównych grupach. Kształt na końcu i zwykle bez szkody dla fałszywych alarmów.',
  samples: { correct: { a: 'niezaleznosc', b: 'rozrzuty', c: 'ksztalt', d: 'nic', e: 'niezaleznosc' }, wrong: { a: 'ksztalt', b: 'nic', c: 'rozrzuty', d: 'niezaleznosc', e: 'nic' } },
};

// ───────────────────────────── 3. predykcja 8 × 50 ─────────────────────────────

export const SCN_P8: Scenario = { ...SCN.probki, sessions: P8.sessions, samples: P8.samples };
interface P8State {
  world: World;
  alarms: Alarms;
}
const p8Demo: Demo<P8State> = {
  params: [],
  init: (env) => ({ world: drawWorld(SCN_P8, env.rng(STREAM.p8x50).fork(0)), alarms: runBatch(SCN_P8, ['wspolny'], env.rng(STREAM.p8x50))[0] }),
  view: (d) =>
    sceneOf({
      strip: { s: SCN_P8, w: d.world },
      grid: null,
      bars: [{ key: 'fa', label: 'próbki', rate: null, color: 'accent' }],
      barsTitle: 'odsetek alarmów',
      ranking: false,
      caption: `Każda kolumna to jedna sesja z ${fmtInt(P8.samples)} próbkami. Efektu nie ma.`,
    }),
};
export const P8_NAIVE = 10;
export const P8_RANGE = [55, 85] as const;
const predict: PredictTask = {
  kind: 'predykcja',
  id: '7.11-z3',
  title: `${fmtInt(P8.sessions)} sesji po ${fmtInt(P8.samples)} próbek`,
  prompt: `Na scenie ${fmtInt(P8.sessions)} sesji na grupę, w każdej ${fmtInt(P8.samples)} próbek czasu klatki. Efektu nie ma. **Ile fałszywych alarmów padnie na ${N100} eksperymentów, gdy test traktuje próbki jak niezależne?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: `na ${N100}` },
  hints: [
    'Ile niezależnych jednostek naprawdę jest w każdej grupie?',
    `Efekt schematu przy ${fmtInt(P8.samples)} próbkach w sesji i korelacji ${fmtNum(ICC_SHOWN)} jest ogromny: ok. ${fmtNum(deff(P8.samples), 1)}.`,
    `Test zaniża błąd standardowy ok. ${krotnie(Math.sqrt(deff(P8.samples)))}, więc alarmuje w większości eksperymentów; symulacja offline daje ok. ${pct(ANCHOR.p8x50)}.`,
  ],
  explanation: `Próbek jest ${fmtInt(2 * P8.sessions * P8.samples)}, ale sesji tylko ${fmtInt(2 * P8.sessions)}. Test liczy różnicę średnich tak, jakby miał setki niezależnych obserwacji, więc większość przypadkowych różnic między sesjami bierze za efekt.`,
  demo: p8Demo,
  reveal: (answer, state) => {
    const k = countAlarms((state as P8State).alarms);
    const g = Number(answer);
    const verdict = g <= P8_NAIVE ? 'daleko' : g >= P8_RANGE[0] && g <= P8_RANGE[1] ? 'trafione' : Math.abs(g - k) <= 20 ? 'blisko' : 'daleko';
    const comment = g <= P8_NAIVE
      ? `Próbek jest ${fmtInt(2 * P8.sessions * P8.samples)}, ale sesji ${fmtInt(2 * P8.sessions)}: test liczy nie to, co trzeba.`
      : verdict === 'trafione'
        ? `Tak: w symulacji offline ok. ${pct(ANCHOR.p8x50)}, a w tym losowaniu wyszło ${fmtCount(k, 'alarm', 'alarmy', 'alarmów')}.`
        : `Symulacja offline daje ok. ${pct(ANCHOR.p8x50)}: im więcej próbek z tych samych sesji, tym pewniej fałszywy alarm.`;
    return { truthText: `${fmtCount(k, 'alarm', 'alarmy', 'alarmów')} na ${N100}`, verdict, comment };
  },
  samples: { correct: Math.round(ANCHOR.p8x50 * EXPERIMENTS), wrong: 5 },
};

// ───────────────────────────── 4. efektywna liczebność ─────────────────────────────

const SAMPLES_N = PROBKI.sessions * PROBKI.samples;
const DEFF4 = Math.round(deff(PROBKI.samples) * 100) / 100;
export const EFF4 = SAMPLES_N / DEFF4;
const numeric: NumericTask = {
  kind: 'liczbowe',
  id: '7.11-z4',
  title: 'Ile niezależnych obserwacji',
  prompt: `${fmtInt(PROBKI.sessions)} sesji, w każdej ${fmtInt(PROBKI.samples)} próbek czasu klatki; korelacja próbek w sesji wynosi ${fmtNum(ICC_SHOWN)}. Ile niezależnych obserwacji niesie ${fmtInt(SAMPLES_N)} próbek?`,
  answer: EFF4,
  tolerance: 1.5,
  answerText: fmtNum(EFF4, 1),
  mistakes: [
    { value: PROBKI.sessions, tolerance: 1.5, message: 'To liczba sesji: tyle byłoby niezależnych obserwacji, gdyby próbki jednej sesji były identyczne (korelacja 1).' },
    { value: SAMPLES_N, tolerance: 1.5, message: 'To liczba próbek, jakby korelacji w sesji nie było.' },
    { value: SAMPLES_N / ((PROBKI.samples - 1) * ICC_SHOWN), tolerance: 1, message: 'Brakuje jedynki w efekcie schematu: 1 + (próbki w sesji − 1) × korelacja.' },
  ],
  hints: [
    'Skorzystaj ze wzoru na efekt schematu z 5.8.',
    `Efekt schematu = 1 + (${fmtInt(PROBKI.samples)} − 1) × ${fmtNum(ICC_SHOWN)} = ${fmtNum(DEFF4)}.`,
    `efektywna liczebność = liczba próbek / efekt schematu = ${fmtInt(SAMPLES_N)} / ${fmtNum(DEFF4)} = ${fmtNum(EFF4, 1)}`,
  ],
  solution: [
    `efekt schematu = 1 + (próbki w sesji − 1) × korelacja w sesji = 1 + ${fmtInt(PROBKI.samples - 1)} × ${fmtNum(ICC_SHOWN)} = ${fmtNum(DEFF4)}`,
    `efektywna liczebność = liczba próbek / efekt schematu = ${fmtInt(SAMPLES_N)} / ${fmtNum(DEFF4)} = ${fmtNum(EFF4, 1)}`,
  ],
  explanation: `${fmtInt(SAMPLES_N)} próbek z ${fmtInt(PROBKI.sessions)} sesji niesie tyle informacji co ok. ${fmtCount(Math.round(EFF4), 'niezależna próbka', 'niezależne próbki', 'niezależnych próbek')}, czyli ${krotnie(DEFF4)} mniej, niż myśli test liczący próbki. To dokładnie tyle, ile niosą średnie ${fmtInt(PROBKI.sessions)} sesji: średnia sesji waha się mniej niż pojedyncza próbka, więc ${fmtInt(PROBKI.sessions)} średnich znaczy tyle co ${fmtInt(Math.round(EFF4))} pojedynczych, niezależnych próbek.`,
  samples: { correct: fmtNum(EFF4, 1), wrong: fmtInt(SAMPLES_N) },
};

// ───────────────────────────── 5. znajdź błąd ─────────────────────────────

const F_SESSIONS = 4000;
const F_PLAYERS = 150;
const F_ICC = 0.3;
const F_PER = Math.round(F_SESSIONS / F_PLAYERS);
const F_DEFF = Math.round((1 + (F_PER - 1) * F_ICC) * 10) / 10;
const findError: FindErrorTask = {
  kind: 'znajdz-blad',
  id: '7.11-z5',
  title: 'Notatka o założeniach',
  prompt: 'Wskaż błędne fragmenty notatki analityka.',
  context: `Analityk porównuje czas klatki przed i po buildzie na ${fmtInt(F_SESSIONS)} sesjach i sprawdza założenia testu.`,
  segments: [
    { id: 's1', text: `Test Shapiro–Wilka na ${fmtInt(F_SESSIONS)} sesji: p < 0,001, dane nienormalne.`, isError: false, why: 'To fakt: przy tysiącach sesji test normalności odrzuca nawet drobne odchylenia od dzwonu.' },
    { id: 's2', text: 'Dlatego wynik testu średnich jest bezwartościowy.', isError: true, why: 'Pochopny wniosek: przy dużych, równych grupach kształt prawie nie wpływa na fałszywe alarmy, bo średnie grup mają kształt bliski dzwonu.' },
    { id: 's3', text: `Dane to ${fmtInt(F_SESSIONS)} sesji od ${fmtInt(F_PLAYERS)} graczy; sprawdziłem, czy sesje jednego gracza są do siebie podobne.`, isError: false, why: 'Dobrze: to sprawdzenie niezależności z projektu, czyli najważniejszego założenia.' },
    { id: 's4', text: `Korelacja wewnątrz gracza wynosi ${fmtNum(F_ICC)}, ale mamy dużą próbę, więc to bez znaczenia.`, isError: true, why: `Błąd: przy ok. ${fmtInt(F_PER)} sesjach na gracza efekt schematu = 1 + ${fmtInt(F_PER - 1)} × ${fmtNum(F_ICC)} = ${fmtNum(F_DEFF)}. Efektywna liczebność to ok. ${fmtInt(Math.round(F_SESSIONS / F_DEFF))}, nie ${fmtInt(F_SESSIONS)}; duża próba tego nie naprawia.` },
  ],
  correctReasoning: `Kształt przy tysiącach sesji i równych grupach to drobiazg; liczy się jednostka. Sesje jednego gracza są skorelowane, więc test trzeba policzyć na graczach (albo bootstrapem grupowym po graczach). Efekt schematu ${fmtNum(F_DEFF)} oznacza, że błąd standardowy liczony na sesjach jest ok. ${krotnie(Math.sqrt(F_DEFF))} za mały.`,
  hints: [
    'Które zdanie wyciąga wniosek z kształtu, a które lekceważy zależność?',
    'Jeden błąd dotyczy kształtu, drugi niezależności.',
    `s2: kształt przy dużych równych grupach nie psuje fałszywych alarmów; s4: efekt schematu 1 + ${fmtInt(F_PER - 1)} × ${fmtNum(F_ICC)} = ${fmtNum(F_DEFF)}.`,
  ],
  explanation: 'Notatka ocenia założenia w odwrotnej kolejności: przecenia kształt, a lekceważy zależność sesji jednego gracza.',
  samples: { correct: ['s2', 's4'], wrong: ['s1'] },
};

export const tasks: Task[] = [order, method, predict, numeric, findError];
