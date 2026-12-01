import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import { normalSf } from '../../stats/dist';
import {
  AA_ANCHOR, AA_MEAN, AA_N, AA_RUNS, AA_SHARE, AA_SIGMA, ARPU, LEVEL_ALPHA, MEAN_A, MEAN_B, N_PLAYERS, PAYERS_A, PAYERS_B, SE_ANCHOR, SHARE_A, SHARE_B, STREAM_TASK, TOTAL,
  drawPurchases, meanTest, type Group,
} from './model';
import { clipNote, fmtArppu, fmtArpu, fmtPv, fmtSharePct, sceneHist } from './scene';

const r = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────────────────── 1: studium (build 1.7) ─────────────────────────
export const S = { n: 20_000, payA: 600, payB: 560, revA: 18_000, revB: 19_600 } as const;
const arpuA = S.revA / S.n, arpuB = S.revB / S.n, arppuA = S.revA / S.payA, arppuB = S.revB / S.payB, shA = S.payA / S.n, shB = S.payB / S.n;
const intro = `Build 1.7. Przed: ${fmtInt(S.n)} graczy, ${fmtInt(S.payA)} płacących, przychód ${fmtInt(S.revA)} zł. Po: ${fmtInt(S.n)} graczy, ${fmtInt(S.payB)} płacących, przychód ${fmtInt(S.revB)} zł.`;
const s1: NumericTask = {
  kind: 'liczbowe', id: '14.6-z1-a', title: 'Przychód na gracza po', unit: 'zł',
  prompt: `${intro} Ile wynosi przychód na gracza po buildzie?`,
  answer: arpuB, tolerance: 0.005, answerText: `${fmtArpu(arpuB)} zł`,
  mistakes: [
    { value: arppuB, tolerance: 0.05, message: 'To średnia na płacącego: suma podzielona przez płacących. Przychód na gracza dzieli przez wszystkich graczy.' },
    { value: arpuA, message: 'To przychód na gracza przed buildem. Pytanie dotyczy grupy „po”.' },
  ],
  hints: ['Przychód na gracza dzieli sumę wpłat przez wszystkich graczy, także tych z zerem.', `Suma wpłat po buildzie: ${fmtInt(S.revB)} zł, graczy: ${fmtInt(S.n)}.`, `przychód na gracza = ${fmtInt(S.revB)} / ${fmtInt(S.n)} = ${fmtArpu(arpuB)} zł`],
  solution: [`przychód na gracza = suma wpłat / liczba graczy = ${fmtInt(S.revB)} / ${fmtInt(S.n)} = ${fmtArpu(arpuB)} zł`],
  explanation: `Przed: ${fmtInt(S.revA)} / ${fmtInt(S.n)} = ${fmtArpu(arpuA)} zł, więc przychód na gracza wzrósł.`,
  samples: { correct: fmtArpu(arpuB), wrong: fmtNum(arppuB) },
};
const s2: NumericTask = {
  kind: 'liczbowe', id: '14.6-z1-b', title: 'Średnia na płacącego po', unit: 'zł',
  prompt: `${intro} Ile wynosi średnia na płacącego po buildzie?`,
  answer: arppuB, tolerance: 0.05, answerText: `${fmtArppu(arppuB)} zł`,
  mistakes: [
    { value: arppuA, message: 'To średnia na płacącego przed buildem.' },
    { value: arpuB, tolerance: 0.005, message: 'To przychód na gracza. Średnia na płacącego dzieli tylko przez płacących.' },
  ],
  hints: ['Dziel przez płacących, nie przez wszystkich.', `Płacących po buildzie: ${fmtInt(S.payB)}.`, `średnia na płacącego = ${fmtInt(S.revB)} / ${fmtInt(S.payB)} = ${fmtArppu(arppuB)} zł (przed: ${fmtInt(S.revA)} / ${fmtInt(S.payA)} = ${fmtArppu(arppuA)} zł)`],
  solution: [`średnia na płacącego = suma wpłat / liczba płacących = ${fmtInt(S.revB)} / ${fmtInt(S.payB)} = ${fmtArppu(arppuB)} zł`, `przed: ${fmtInt(S.revA)} / ${fmtInt(S.payA)} = ${fmtArppu(arppuA)} zł`],
  explanation: 'Płacący wydają średnio więcej niż przed buildem.',
  samples: { correct: fmtNum(arppuB), wrong: fmtNum(arppuA) },
};
const rs = r(shB / shA, 3), rm = r(arppuB / arppuA, 3);
const s3: ChoiceTask = {
  kind: 'wybor', id: '14.6-z1-c', title: 'Co się zmieniło',
  prompt: `${intro} Co się zmieniło po buildzie?`,
  options: [
    { id: 'dobra', text: `Płaci mniej graczy (${fmtSharePct(shB)} zamiast ${fmtSharePct(shA)}), ale średnia na płacącego wzrosła (${fmtArppu(arppuB)} zamiast ${fmtArppu(arppuA)} zł); przychód na gracza wzrósł z ${fmtArpu(arpuA)} do ${fmtArpu(arpuB)} zł.`, correct: true, why: `Obie części ruszyły się w przeciwne strony: iloraz odsetków ${fmtFixed(rs, 3)}, iloraz średnich na płacącego ${fmtFixed(rm, 3)}.` },
    { id: 'przybylo', text: 'Przybyło płacących, stąd wyższy przychód.', correct: false, why: `Kusi, bo przychód wzrósł. Ale płacących jest ${fmtInt(S.payB)}, mniej niż ${fmtInt(S.payA)} przed buildem.` },
    { id: 'nic', text: `Nic, bo różnica ${fmtCount(Math.round((arpuB - arpuA) * 100), 'grosza', 'grosze', 'groszy')} jest mała.`, correct: false, why: `Kusi, bo grosze brzmią jak nic. Ale to ${fmtPct(arpuB / arpuA - 1, 1)} przychodu, a dwie części ruszyły się w przeciwne strony. Każdą trzeba sprawdzić testem.` },
  ],
  hints: ['Policz odsetek płacących przed i po.', `${fmtSharePct(shA)} przed i ${fmtSharePct(shB)} po.`, `iloraz odsetków × iloraz średnich na płacącego = ${fmtFixed(rs, 3)} × ${fmtFixed(rm, 3)} = ${fmtFixed(rs * rm, 3)}`],
  explanation: `Odsetek płacących spadł, średnia na płacącego wzrosła bardziej, więc przychód na gracza wzrósł: ${fmtFixed(rs, 3)} × ${fmtFixed(rm, 3)} = ${fmtFixed(rs * rm, 3)}.`,
  samples: { correct: ['dobra'], wrong: ['przybylo'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '14.6-z1', title: 'Która część rozbicia zmieniła się po buildzie', intro,
  prompt: 'Rozbij przychód na gracza na dwie części i sprawdź, która się ruszyła.',
  hints: ['Policz obie części przed i po.', 'Odsetek płacących = płacący / gracze; średnia na płacącego = przychód / płacący.', `Przed: ${fmtSharePct(shA)} × ${fmtArppu(arppuA)} zł; po: ${fmtSharePct(shB)} × ${fmtArppu(arppuB)} zł.`],
  explanation: 'Przychód na gracza wzrósł, choć płacących ubyło: średnia na płacącego wzrosła bardziej, niż spadł odsetek płacących.',
  stages: [s1, s2, s3],
};

// ───────────────────────── 2: wieloryb za 3 000 zł ─────────────────────────
export const W2 = 3_000;
const tot2 = TOTAL - MEAN_A + W2;
const z2: NumericTask = {
  kind: 'liczbowe', id: '14.6-z2', title: `Wieloryb za ${fmtInt(W2)} zł`, unit: 'zł',
  prompt: `Przed: ${fmtInt(N_PLAYERS)} graczy, ${fmtInt(PAYERS_A)} płacących, przychód ${fmtInt(TOTAL)} zł. Jeden gracz zamiast ${fmtInt(MEAN_A)} zł wydaje ${fmtInt(W2)} zł. Ile wynosi teraz przychód na gracza?`,
  answer: tot2 / N_PLAYERS, tolerance: 0.005, answerText: `${fmtNum(tot2 / N_PLAYERS, 3)} zł (ok. ${fmtArpu(tot2 / N_PLAYERS)} zł)`,
  mistakes: [
    { value: ARPU, message: 'To przychód sprzed zmiany. Jedna wpłata zmienia sumę, więc zmienia średnią.' },
    { value: tot2 / PAYERS_A, tolerance: 0.05, message: 'To średnia na płacącego: podzieliłeś przez płacących zamiast przez wszystkich graczy.' },
  ],
  hints: ['O ile wzrosła suma wpłat?', `O ${fmtInt(W2 - MEAN_A)} zł, do ${fmtInt(tot2)} zł.`, `przychód na gracza = ${fmtInt(tot2)} / ${fmtInt(N_PLAYERS)} = ${fmtNum(tot2 / N_PLAYERS, 3)} zł`],
  solution: [`suma wpłat = ${fmtInt(TOTAL)} + ${fmtInt(W2 - MEAN_A)} = ${fmtInt(tot2)} zł`, `przychód na gracza = ${fmtInt(tot2)} / ${fmtInt(N_PLAYERS)} = ${fmtNum(tot2 / N_PLAYERS, 3)} zł`],
  explanation: `Jedna osoba podniosła przychód na gracza o ${fmtPct(tot2 / TOTAL - 1)}.`,
  samples: { correct: fmtArpu(tot2 / N_PLAYERS), wrong: fmtArpu(ARPU) },
};

// ───────────────────────── 3: dobierz metodę ─────────────────────────
const z3: MethodTask = {
  kind: 'dobierz-metode', id: '14.6-z3', title: 'Który test do której części',
  prompt: 'Do każdego pytania dobierz test.',
  options: [
    { id: 'odsetki', label: 'test dwóch odsetków' },
    { id: 'welch-log', label: 'test t Welcha na logarytmach kwot płacących' },
    { id: 'bootstrap', label: 'bootstrap różnicy średniej' },
    { id: 'ucinana', label: 'średnia winsoryzowana (ucięcie kwot do progu)' },
  ],
  scenarios: [
    { id: 'a', text: 'Czy więcej graczy coś kupiło?', correct: 'odsetki', why: 'To pytanie tak/nie dla każdego gracza: porównujemy dwa odsetki.' },
    { id: 'b', text: 'Czy płacący wydają więcej, skoro kwoty mają długi ogon?', correct: 'welch-log', why: 'Logarytm zamienia długi ogon kwot w dzwon, a test Welcha nie zakłada równych rozrzutów.' },
    { id: 'c', text: 'Czy przychód na gracza (z zerami) się zmienił? Chcemy przedział dla różnicy w złotych.', correct: 'bootstrap', why: 'Bootstrap daje przedział dla różnicy średnich wprost w złotych, bez założenia o kształcie rozkładu.' },
    { id: 'd', text: 'Zarząd pyta o przychód „typowego płacącego” bez wpływu trzech rekordowych wpłat, z regułą ustaloną przed testem.', correct: 'ucinana', why: 'Zastąpienie kwot powyżej progu ustalonego z góry samym progiem (winsoryzacja) odcina wpływ rekordów; pytanie zmienia się na „przychód bez skrajnych wpłat”.' },
  ],
  hints: ['Najpierw rozpoznaj, czy pytanie dotyczy „czy płaci”, „ile płaci płacący”, czy całości.', 'Pytanie o całość w złotych to średnia z zerami; pytanie bez rekordów to ucinanie.', 'a: odsetki; b: logarytmy kwot; c: bootstrap; d: średnia winsoryzowana.'],
  explanation: 'Model dwuczęściowy to dwa pierwsze testy razem. Bootstrap odpowiada na pytanie o całą średnią, ucinanie o średnią bez skrajnych wpłat.',
  samples: { correct: { a: 'odsetki', b: 'welch-log', c: 'bootstrap', d: 'ucinana' }, wrong: { a: 'welch-log', b: 'odsetki', c: 'ucinana', d: 'bootstrap' } },
};

// ───────────────────────── 4: predykcja A/A ─────────────────────────
interface AaState { a: Group; b: Group; count: number }
const aaCache = new Map<number, AaState>();
export const aaDemo: Demo<AaState> = {
  params: [],
  init: (env) => {
    const hit = aaCache.get(env.seed);
    if (hit) return hit;
    const rr = env.rng(STREAM_TASK);
    let count = 0, first: { a: Group; b: Group } | null = null;
    for (let i = 0; i < AA_RUNS; i++) {
      const a = drawPurchases(AA_N, rr.fork(), AA_SHARE, AA_MEAN, AA_SIGMA), b = drawPurchases(AA_N, rr.fork(), AA_SHARE, AA_MEAN, AA_SIGMA);
      if (!first) first = { a, b };
      if (meanTest(a, b) < LEVEL_ALPHA) count++;
    }
    const out = { ...first!, count };
    aaCache.set(env.seed, out);
    return out;
  },
  view: (s) => sceneHist({ a: s.a, b: s.b, scale: [s.a, s.b] }, `Pierwszy ze ${fmtInt(AA_RUNS)} eksperymentów: obie grupy z tego samego rozkładu.${clipNote([s.a, s.b])}`),
};
export function aaVerdict(answer: number): 'trafione' | 'blisko' | 'daleko' {
  if (answer === LEVEL_ALPHA * 100) return 'daleko'; // nazwana pomyłka: „zawsze 5%”
  if (answer >= 1 && answer <= 4) return 'trafione';
  return answer === 0 ? 'blisko' : 'daleko'; // 6–7: rozumowanie w złą stronę („alarmuje częściej”)
}
const z4: PredictTask = {
  kind: 'predykcja', id: '14.6-z4', title: 'Fałszywe alarmy testu t',
  prompt: `${fmtInt(AA_RUNS)} eksperymentów bez żadnej zmiany ([[test a/a]]): test t na przychodzie na gracza, ${fmtInt(AA_N)} graczy na grupę, płaci ${fmtPct(AA_SHARE)}, średnio ${fmtInt(AA_MEAN)} zł, σ logarytmu kwot ${fmtFixed(AA_SIGMA, 1)} (bardzo długi ogon). **W ilu eksperymentach wyjdzie p < ${fmtNum(LEVEL_ALPHA)}?**`,
  input: { type: 'number', min: 0, max: 100, step: 1, unit: 'na 100' },
  hints: [`Test na poziomie ${fmtNum(LEVEL_ALPHA)} obiecuje fałszywe alarmy w ${fmtInt(LEVEL_ALPHA * 100)} na 100 eksperymentów, ale tylko wtedy, gdy rozkład średniej jest bliski dzwonu.`, `Przy bardzo długim ogonie i ok. ${fmtInt(AA_N * AA_SHARE)} płacących na grupę o różnicy średnich zwykle decyduje kilka największych wpłat. Gdy wielka wpłata trafi do jednej z grup, rośnie naraz różnica średnich i jej błąd, więc t rzadko odchodzi daleko od zera.`, `Symulacja 50 000 takich eksperymentów daje ok. ${fmtCount(AA_ANCHOR, 'alarm', 'alarmy', 'alarmów')} na 100.`],
  explanation: `Test jest tu zachowawczy: alarmuje rzadziej, niż obiecuje (ok. ${fmtInt(AA_ANCHOR)} zamiast ${fmtInt(LEVEL_ALPHA * 100)} na 100), więc traci też moc przy prawdziwej zmianie. A jego werdykt zależy od pojedynczych graczy (pułapka „Test t na przychodzie na gracza”).`,
  reveal: (answer, state) => {
    const c = (state as AaState).count, a = Number(answer), verdict = aaVerdict(a);
    const truthText = `w tym losowaniu ${fmtInt(c)} na ${fmtInt(AA_RUNS)}; średnio ok. ${fmtInt(AA_ANCHOR)} na 100 (50 000 symulacji)`;
    const comment = a === LEVEL_ALPHA * 100
      ? `„Zawsze ${fmtPct(LEVEL_ALPHA)}” to obietnica testu przy ładnych danych. Przy takim ogonie test t nie trzyma poziomu: wielka wpłata podnosi naraz różnicę średnich i jej błąd, więc t rzadko przekracza próg i test alarmuje rzadziej.`
      : verdict === 'trafione' ? `Dobrze: test alarmuje rzadziej niż obiecane ${fmtInt(LEVEL_ALPHA * 100)} na 100. Liczba z jednego losowania skacze wokół średniej, więc może wypaść trochę inaczej.` : `Średnio wychodzi ok. ${fmtInt(AA_ANCHOR)} na 100: mniej niż obiecane ${fmtInt(LEVEL_ALPHA * 100)}, ale nie zero.`;
    return { truthText, verdict, comment };
  },
  demo: aaDemo,
  samples: { correct: AA_ANCHOR, wrong: LEVEL_ALPHA * 100 },
};

// ───────────────────────── 5: znajdź błąd ─────────────────────────
const pooled = (PAYERS_A + PAYERS_B) / (2 * N_PLAYERS);
const P_PROP = 2 * normalSf((SHARE_B - SHARE_A) / Math.sqrt(pooled * (1 - pooled) * (2 / N_PLAYERS)));
const HALF = 2 * r(SE_ANCHOR, 2);
const z5: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.6-z5', title: 'Raport po buildzie 1.6',
  prompt: 'Wskaż błędne zdania w raporcie analityka.',
  context: `Przed: ${fmtInt(PAYERS_A)} płacących z ${fmtInt(N_PLAYERS)}, średnio ${fmtArppu(MEAN_A)} zł. Po: ${fmtInt(PAYERS_B)} z ${fmtInt(N_PLAYERS)}, średnio ${fmtArppu(MEAN_B)} zł. Przychód na gracza ${fmtArpu(ARPU)} zł w obu grupach.`,
  segments: [
    { id: 's1', text: `Odsetek płacących wzrósł z ${fmtSharePct(SHARE_A)} do ${fmtSharePct(SHARE_B)} (p = ${fmtPv(P_PROP)}).`, isError: false, why: 'Dobrze: test dwóch odsetków na tych liczbach daje właśnie taki wynik.' },
    { id: 's2', text: `Średnia na płacącego spadła z ${fmtArppu(MEAN_A)} do ${fmtArppu(MEAN_B)} zł, więc dotychczasowi płacący wydają mniej.`, isError: true, why: 'Błąd: zmienił się skład płacących. Nowi drobni kupujący obniżają średnią, nawet gdy dotychczasowi wydają tyle samo (pułapka „Zera to szum”).' },
    { id: 's3', text: `Przychód na gracza: różnica 0,00 zł, przedział ±${fmtArpu(HALF)} zł.`, isError: false, why: 'Dobrze: tak wychodzi z błędu różnicy przy tym ogonie.' },
    { id: 's4', text: 'Zatem build nie wpłynął na przychód o więcej niż grosz.', isError: true, why: `Błąd: przedział dopuszcza zmianę o ±${fmtPct(HALF / ARPU)} przychodu. Brak istotnej różnicy to nie dowód braku zmiany.` },
  ],
  correctReasoning: `Płacących przybyło, a średnia na płacącego spadła, ale nie wiemy, czy dotychczasowi płacą mniej, czy doszli drobni kupujący. Przychód na gracza stoi, z niepewnością ±${fmtArpu(HALF)} zł, czyli ±${fmtPct(HALF / ARPU)}.`,
  hints: ['Szukaj wniosków, które idą dalej niż dane.', 'Średnia na płacącego liczy się z innej grupy ludzi przed i po; przedział mówi, czego nie umiemy wykluczyć.', 'Błędne są zdania o „dotychczasowych płacących” i o „nie więcej niż grosz”.'],
  explanation: 'Dwa błędy: wniosek o tych samych ludziach z porównania różnych grup oraz „brak istotności” czytany jak „brak zmiany”.',
  samples: { correct: ['s2', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
