/**
 * Lekcja 3.19 — zadania: który skrót wolno, najmniejsze n dla dzwonu, wynik z z poprawką,
 * rodzaj strzałki, błąd w progu alarmu.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, FindErrorTask, ManipulationTask, MethodTask, NumericTask, Task } from '../../engine/types';
import { binomialDist, normalDist } from '../../stats/dist';
import { ALARM_AT, ALARM_MEAN, AT_LEAST, CHECK_N, CRASH_P, MANIP_LIMIT, MANIP_RANGE, NPQ_MIN, alarmTail, caseB, num, pairGap, shownGap, smallestN, stepNo } from './model';
import { PANEL_CAM, SMALL_BOX, fmtGap, pairPanel, panelActors } from './scene';

const B = caseB();
const T = alarmTail();
const ROUND2 = (x: number): number => { const e = Math.floor(Math.log10(x)) - 1; return Math.round(x / 10 ** e) * 10 ** e; };

// ─────────────────────────── 1. który skrót wolno ───────────────────────────

const S1 = { n: 5000, p: 0.001 }, S2 = { n: 400, p: 0.3 }, S3 = { draws: 20, pool: 2000 }, S4 = { n: 60 }, S5 = { draws: 20, pool: 60 };
const shortcut: MethodTask = {
  kind: 'dobierz-metode', id: '3.19-z1', title: 'Który skrót wolno zastosować?',
  prompt: 'Do każdej sytuacji dobierz przybliżenie, którego wolno użyć — albo „żaden”, gdy trzeba liczyć dokładnie.',
  options: [
    { id: 'poisson', label: 'Poissona zamiast dwumianowego' },
    { id: 'dzwon', label: 'dzwon zamiast dwumianowego' },
    { id: 'dwumian', label: 'dwumianowy zamiast hipergeometrycznego' },
    { id: 'dzwon-t', label: 'dzwon zamiast t' },
    { id: 'zaden', label: 'żaden — licz dokładnie' },
  ],
  scenarios: [
    { id: 'a', text: `${fmtInt(S1.n)} sesji, błąd zdarza się w 1 na ${fmtInt(1 / S1.p)} sesji. Liczba sesji z błędem.`, correct: 'poisson',
      why: `Szansa pojedynczego zdarzenia ${fmtNum(S1.p, 3)} jest dużo mniejsza od 0,05, więc Poisson ze średnią ${fmtInt(S1.n)} × ${fmtNum(S1.p, 3)} = ${fmtNum(S1.n * S1.p)} pasuje. Dzwon nie: n × p × (1 − p) ≈ ${fmtNum(S1.n * S1.p * (1 - S1.p), 1)}, poniżej ${fmtInt(NPQ_MIN)}.` },
    { id: 'b', text: `${fmtInt(S2.n)} sesji, szansa powrotu gracza ${fmtPct(S2.p)}. Liczba powrotów.`, correct: 'dzwon',
      why: `n × p × (1 − p) = ${fmtInt(S2.n)} × ${fmtNum(S2.p)} × ${fmtNum(1 - S2.p)} = ${fmtNum(S2.n * S2.p * (1 - S2.p))}, dużo powyżej ${fmtInt(NPQ_MIN)}: dzwon z poprawką pasuje. Poisson nie, bo szansa ${fmtPct(S2.p)} nie jest mała.` },
    { id: 'c', text: `${fmtInt(S3.draws)} sesji do ręcznego przeglądu, losowanych bez zwracania z puli ${fmtInt(S3.pool)}. Ile ma błąd.`, correct: 'dwumian',
      why: `Próba to ${fmtInt(S3.draws)} / ${fmtInt(S3.pool)} = ${fmtPct(S3.draws / S3.pool)} puli — dużo poniżej 5–10%, więc brak zwracania prawie nic nie zmienia.` },
    { id: 'd', text: `Średni czas klatki z ${fmtInt(S4.n)} sesji, granica 95% dla tej średniej.`, correct: 'dzwon-t',
      why: `${fmtInt(S4.n)} sesji to ${fmtInt(S4.n - 1)} stopni swobody — powyżej ok. 30, więc granice t i dzwonu prawie się pokrywają.` },
    { id: 'e', text: `${fmtInt(S5.draws)} sesji do przeglądu z puli ${fmtInt(S5.pool)}. Ile ma błąd.`, correct: 'zaden',
      why: `Próba to ${fmtInt(S5.draws)} / ${fmtInt(S5.pool)} = ${fmtPct(S5.draws / S5.pool)} puli. Bez zwracania skład puli wyraźnie się zmienia — trzeba liczyć rozkładem hipergeometrycznym.` },
    { id: 'f', text: `${fmtInt(CHECK_N)} sesji, szansa awarii ${fmtPct(CRASH_P)}. Szansa „co najmniej ${fmtInt(AT_LEAST)} awarii”.`, correct: 'zaden',
      why: `n × p × (1 − p) = ${fmtNum(B.variance)}, daleko od ${fmtInt(NPQ_MIN)}; szansa ${fmtPct(CRASH_P)} nie jest też mała dla Poissona. Rozkład dwumianowy liczy się dokładnie w ułamku sekundy.` },
  ],
  hints: [
    'Dla każdej sytuacji sprawdź warunek przybliżenia z tabeli w ostatnim kroku.',
    `Poisson: szansa pojedynczego zdarzenia ≤ 0,05. Dzwon dla dwumianowego: n × p × (1 − p) ≥ ${fmtInt(NPQ_MIN)}. Dwumianowy zamiast hipergeometrycznego: próba ≤ 5–10% puli. Dzwon zamiast t: od ok. 30 stopni swobody.`,
    `Rzadki błąd → Poisson; ${fmtInt(S2.n)} sesji przy ${fmtPct(S2.p)} → dzwon; ${fmtInt(S3.draws)} z ${fmtInt(S3.pool)} → dwumianowy; średnia z ${fmtInt(S4.n)} sesji → dzwon; ${fmtInt(S5.draws)} z ${fmtInt(S5.pool)} → żaden; ${fmtInt(CHECK_N)} sesji przy ${fmtPct(CRASH_P)} → żaden.`,
  ],
  explanation: 'Każde przybliżenie ma jeden warunek do sprawdzenia. Gdy żaden nie jest spełniony, dokładny rozkład i tak jest pod ręką (scipy, BigQuery z Pythonem).',
  samples: { correct: { a: 'poisson', b: 'dzwon', c: 'dwumian', d: 'dzwon-t', e: 'zaden', f: 'zaden' }, wrong: { a: 'dzwon', b: 'dzwon', c: 'dwumian', d: 'dzwon-t', e: 'dwumian', f: 'dzwon' } },
};

// ─────────────────────────── 2. najmniejsze n ───────────────────────────

const BEST_N = smallestN();
const gapN = (n: number): number => shownGap(pairGap('binomial>normal', n, true));
const NEAR = [BEST_N - 1, BEST_N, BEST_N + 1, BEST_N + 2, BEST_N + 3, BEST_N + 4];
const manipDemo: Demo<{ n: number }> = {
  params: [{ id: 'n', label: 'Liczba sesji n', kind: 'slider', default: CHECK_N, min: MANIP_RANGE.min, max: MANIP_RANGE.max, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Math.round(num(env.params.n, CHECK_N)) }),
  view: (s) => {
    const p = { from: binomialDist(s.n, CRASH_P), to: normalDist(s.n * CRASH_P, Math.sqrt(s.n * CRASH_P * (1 - CRASH_P))), offset: 0, scale: 1 };
    const gp = pairGap('binomial>normal', s.n, true);
    return { camera: PANEL_CAM, actors: panelActors(pairPanel(p, gp, fmtGap(shownGap(gp))), SMALL_BOX), caption: `Szansa awarii ${fmtNum(CRASH_P)}, n = ${fmtInt(s.n)}: słupki — dwumianowy, linia — dzwon z poprawką na ciągłość.` };
  },
  readouts: (s) => [{ label: 'największa różnica dystrybuant', text: fmtGap(gapN(s.n)), value: gapN(s.n), strong: true }],
};
const manip: ManipulationTask = {
  kind: 'manipulacja', id: '3.19-z2', title: 'Najmniejsze n dla dzwonu',
  prompt: `Szansa awarii ${fmtPct(CRASH_P)}. **Ustaw najmniejszą liczbę sesji, przy której dzwon z poprawką na ciągłość różni się od rozkładu dwumianowego o mniej niż ${fmtNum(MANIP_LIMIT)}.**`,
  demo: manipDemo,
  check: (state) => {
    const n = (state as { n: number }).n, d = pairGap('binomial>normal', n, true).diff, t = fmtGap(gapN(n));
    if (d >= MANIP_LIMIT) return { ok: false, status: `Różnica ${t} — jeszcze nie mniej niż ${fmtNum(MANIP_LIMIT)}.` };
    if (n > BEST_N) return { ok: false, status: `Różnica ${t} jest mniejsza od ${fmtNum(MANIP_LIMIT)} — spełnione, ale da się mniejszą liczbą sesji.` };
    return { ok: true, status: `Różnica ${t} przy n = ${fmtInt(n)} — to najmniejsza taka liczba sesji.` };
  },
  hints: [
    'Patrz na odczyt największej różnicy pod sceną.',
    `Przy n = 50 różnica wynosi ${fmtGap(gapN(50))}, przy n = ${fmtInt(CHECK_N)} — ${fmtGap(gapN(CHECK_N))}.`,
    `Schodź w dół od 50 po jednej sesji. Uwaga, różnica nie maleje równo: ${NEAR.map((n) => `n = ${fmtInt(n)} → ${fmtGap(gapN(n))}`).join('; ')}.`,
  ],
  explanation: `Najmniejsze jest n = ${fmtInt(BEST_N)} (różnica ${fmtGap(gapN(BEST_N))}); przy n = ${fmtInt(BEST_N - 1)} jest ${fmtGap(gapN(BEST_N - 1))}. Różnica skacze nierówno, bo schodki dwumianowego przesuwają się względem dzwonu — dlatego regułę „n × p × (1 − p) ≥ ${fmtInt(NPQ_MIN)}” warto mieć z zapasem.`,
  samples: { correct: { n: BEST_N }, wrong: { n: BEST_N - 1 } },
};

// ─────────────────────────── 3. wynik z z poprawką ───────────────────────────

/**
 * Odstępstwo od specyfikacji („co najmniej 6”): ten rachunek pokazuje krok 4 i ściąga, więc zadanie odwraca kierunek progu:
 * „co najwyżej 1” → prawy brzeg słupka 1,5. Python: (1,5 − 3) / 1,597 = −0,939; bez poprawki −1,252; w złą stronę −1,565.
 */
export const AT_MOST = 1;
const Z3_EDGE = AT_MOST + 0.5;
const Z3 = {
  corr: (Z3_EDGE - B.mean) / B.sd3,
  plain: (AT_MOST - B.mean) / B.sd3,
  wrong: (AT_MOST - 0.5 - B.mean) / B.sd3,
  exact: binomialDist(CHECK_N, CRASH_P).cdf(AT_MOST),
  bell: normalDist(B.mean, B.sd).cdf(Z3_EDGE),
};
const zTask: NumericTask = {
  kind: 'liczbowe', id: '3.19-z3', title: 'Wynik z z poprawką na ciągłość',
  prompt: `${fmtInt(CHECK_N)} sprawdzonych sesji, szansa awarii ${fmtNum(CRASH_P)}: średnia ${fmtNum(B.mean)}, odchylenie ${fmtFixed(B.sd3, 3)}. **Ile wynosi wynik z dla „co najwyżej ${fmtInt(AT_MOST)} awaria” z poprawką na ciągłość?** (dwa miejsca po przecinku)`,
  answer: Z3.corr, tolerance: 0.01, answerText: fmtFixed(Z3.corr, 2),
  mistakes: [
    { value: Z3.plain, tolerance: 0.01, message: 'To wynik z bez poprawki: dzwon liczy od samej liczby awarii, a słupek tej liczby kończy się pół jednostki dalej.' },
    { value: Z3.wrong, tolerance: 0.01, message: 'Poprawka poszła w złą stronę: „co najwyżej” kończy się na PRAWYM brzegu słupka, nie na lewym.' },
  ],
  hints: [
    `„Co najwyżej ${fmtInt(AT_MOST)}” kończy się na prawym brzegu słupka nad ${fmtInt(AT_MOST)}.`,
    `Ten brzeg to ${fmtNum(Z3_EDGE)}.`,
    `${fmtNum(Z3_EDGE)} − ${fmtNum(B.mean)} = ${fmtNum(Z3_EDGE - B.mean)}; wynik z = ${fmtNum(Z3_EDGE - B.mean)} / ${fmtFixed(B.sd3, 3)} = ${fmtFixed(Z3.corr, 2)}`,
  ],
  solution: [
    `próg z poprawką = ${fmtInt(AT_MOST)} + 0,5 = ${fmtNum(Z3_EDGE)}`,
    `wynik z = (próg − średnia) / odchylenie = (${fmtNum(Z3_EDGE)} − ${fmtNum(B.mean)}) / ${fmtFixed(B.sd3, 3)} = ${fmtNum(Z3_EDGE - B.mean)} / ${fmtFixed(B.sd3, 3)} = ${fmtFixed(Z3.corr, 2)}`,
  ],
  explanation: `Szansa „co najwyżej ${fmtInt(AT_MOST)}” to pole dzwonu na lewo od ${fmtNum(Z3_EDGE)}: dzwon daje ${fmtFixed(Z3.bell, 3)}, a dokładny rozkład dwumianowy ${fmtFixed(Z3.exact, 3)}. Przy „co najwyżej” poprawka przesuwa próg w prawo, przy „co najmniej” (krok ${stepNo('dzwon')}) w lewo.`,
  samples: { correct: fmtFixed(Z3.corr, 2), wrong: fmtFixed(Z3.plain, 2) },
};

// ─────────────────────────── 4. rodzaj strzałki ───────────────────────────

const kinds: MethodTask = {
  kind: 'dobierz-metode', id: '3.19-z4', title: 'Jaki to związek?',
  prompt: 'Do każdego opisu dobierz rodzaj strzałki z mapy.',
  options: [{ id: 'suma', label: 'suma' }, { id: 'szczegolny', label: 'przypadek szczególny' }, { id: 'granica', label: 'granica' }, { id: 'przeksztalcenie', label: 'przekształcenie' }],
  scenarios: [
    { id: 'a', text: 'Kilka kolumn tak/nie (awaria w sesji) zsumowanych w liczbę awarii.', correct: 'suma', why: 'Suma niezależnych zero-jedynkowych to dwumianowy — dokładnie, bez przybliżenia.' },
    { id: 'b', text: 'Weibull o kształcie 1.', correct: 'szczegolny', why: 'Przy kształcie 1 ryzyko odejścia jest stałe i Weibull to dokładnie wykładniczy.' },
    { id: 'c', text: 't przy 200 stopniach swobody.', correct: 'granica', why: 't zbliża się do dzwonu, gdy stopni swobody przybywa, ale nigdy nie staje się nim dokładnie.' },
    { id: 'd', text: 'Logarytm długości sesji.', correct: 'przeksztalcenie', why: 'Każdą wartość przeliczamy logarytmem: logarytmiczno-normalny przechodzi w normalny.' },
    { id: 'e', text: 'Czas do 5. interakcji przy stałym tempie.', correct: 'suma', why: 'To suma pięciu niezależnych czasów wykładniczych — rozkład Erlanga.' },
    { id: 'f', text: 'Beta(1, 1).', correct: 'szczegolny', why: 'Beta z oboma parametrami równymi 1 to dokładnie jednostajny na odcinku 0…1.' },
    { id: 'g', text: 'Poissona ze średnią 400.', correct: 'granica', why: 'Przy dużej średniej słupki Poissona układają się w dzwon, ale to tylko przybliżenie (w ogonach słabsze).' },
  ],
  hints: [
    'Zapytaj: czy oba rozkłady są DOKŁADNIE tym samym, czy tylko coraz bardziej podobne?',
    'Dokładne związki to suma, przypadek szczególny i przekształcenie. Granica zawsze zostawia małą różnicę.',
    'Kolumny tak/nie i czas do 5. interakcji → suma; Weibull o kształcie 1 i beta(1, 1) → przypadek szczególny; t przy 200 stopniach i Poisson ze średnią 400 → granica; logarytm długości → przekształcenie.',
  ],
  explanation: 'Granica to jedyny rodzaj strzałki, przy którym trzeba sprawdzać różnicę — pozostałe są dokładne.',
  samples: { correct: { a: 'suma', b: 'szczegolny', c: 'granica', d: 'przeksztalcenie', e: 'suma', f: 'szczegolny', g: 'granica' }, wrong: { a: 'granica', b: 'szczegolny', c: 'granica', d: 'przeksztalcenie', e: 'suma', f: 'granica', g: 'szczegolny' } },
};

// ─────────────────────────── 5. znajdź błąd ───────────────────────────

const MID = pairGap('poisson>normal', ALARM_MEAN, true);
const HOURS = { exact: ROUND2(1 / T.exact), bell: ROUND2(1 / T.bell) };
const findErr: FindErrorTask = {
  kind: 'znajdz-blad', id: '3.19-z5', title: 'Próg alarmu z dzwonu',
  prompt: 'Wskaż błędne fragmenty wniosku.',
  context: `Alarm błędów serwera: średnio ${fmtInt(ALARM_MEAN)} błędów na godzinę, alarm przy co najmniej ${fmtInt(ALARM_AT)}. Analityk pisze:`,
  segments: [
    { id: 'a', text: `Odchylenie liczby błędów to √${fmtInt(ALARM_MEAN)} ≈ ${fmtFixed(Math.sqrt(ALARM_MEAN), 2)}.`, isError: false, why: 'W rozkładzie Poissona wariancja równa się średniej, więc odchylenie to pierwiastek ze średniej.' },
    { id: 'b', text: `Przy średniej ${fmtInt(ALARM_MEAN)} dzwon pasuje do Poissona z największą różnicą dystrybuant ${fmtGap(shownGap(MID))}.`, isError: false, why: 'To prawda — ale ta liczba mówi o środku rozkładu.' },
    { id: 'c', text: `Więc szansę ≥ ${fmtInt(ALARM_AT)} liczę z dzwonu: ${fmtPct(T.bell, 2)}.`, isError: true, why: `W ogonie dzwon zaniża ${krotnie(T.ratio)}: dokładnie jest ${fmtPct(T.exact, 2)}.` },
    { id: 'd', text: `Fałszywy alarm zdarzy się raz na ok. ${fmtInt(HOURS.bell)} godzin.`, isError: true, why: `Z dokładnej szansy: raz na ok. ${fmtInt(HOURS.exact)} godzin, czyli mniej więcej co ${fmtInt(Math.round(HOURS.exact / 168))} tygodnie.` },
  ],
  correctReasoning: `Odchylenie i różnica dystrybuant się zgadzają, ale mała różnica w środku nie gwarantuje ogona. Szansę ≥ ${fmtInt(ALARM_AT)} liczymy dokładnie: \`poisson.sf(${ALARM_AT - 1}, ${ALARM_MEAN})\` = ${fmtFixed(T.exact, 5)}, czyli ${fmtPct(T.exact, 2)}. Alarm bez powodu zadzwoni raz na ok. ${fmtInt(HOURS.exact)} godzin.`,
  hints: [
    'Dwa pierwsze zdania to fakty. Szukaj w tym, co z nich wynika.',
    'Czy mała różnica dystrybuant mówi coś o szansie daleko w ogonie?',
    `Dokładnie: ${fmtFixed(T.exact, 5)}, z dzwonu: ${fmtFixed(T.bell, 5)}. Odwrotności: ok. ${fmtInt(HOURS.exact)} i ${fmtInt(HOURS.bell)} godzin.`,
  ],
  explanation: 'Błędne są dwa ostatnie fragmenty: szansa ogona z dzwonu i liczba godzin, która z niej wynika.',
  samples: { correct: ['c', 'd'], wrong: ['b'] },
};

export const tasks: Task[] = [shortcut, manip, zTask, kinds, findErr];
