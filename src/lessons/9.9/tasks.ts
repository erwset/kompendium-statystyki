/** Zadania 9.9: model na liczbach, predykcja bez składnika czasu obserwacji, dobór metody, znajdź błąd. */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, krotnie } from '../../engine/format';
import type { Demo, FindErrorTask, MethodTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  BASE_OPTS, BUILD_A_NAME as A, BUILD_B_NAME as B, COEF, D_COEF, D_RATIO, GROUP_A, GROUP_B, MINUTES_RATIO, RATE_RATIO, RATIO_HI, RATIO_LO, SESSION_RATIO,
  TASK_B0, TASK_B1, TASK_MINUTES, coefWithoutOffset, drawSessions, envRng, perSession, poissonFit, taskRate, twoGroup, type Sessions,
} from './model';
import { FULL, mainScene } from './scene';

const sB = (x: number): string => fmtFixed(x, 3);
/** Składnik z operatorem: „− 0,182” albo „+ 0,182”. */
const op3 = (x: number): string => `${x < 0 ? '−' : '+'} ${fmtFixed(Math.abs(x), 3)}`;
const ratioText = `${fmtFixed(perSession(GROUP_B), 1)} / ${fmtFixed(perSession(GROUP_A), 1)} = ${fmtFixed(SESSION_RATIO, 2)}`;

// ───────────── z1: przewidywanie modelu ─────────────

const predicted = (build: 0 | 1): number => TASK_MINUTES * taskRate(build);
const z1: NumericTask = {
  kind: 'liczbowe', id: '9.9-z1', title: `Przycięcia w ${fmtInt(TASK_MINUTES)}-minutowej sesji`,
  prompt: `Model: ln(oczekiwane przycięcia) = ln(minuty) ${op3(TASK_B0)} ${op3(TASK_B1)} × build, gdzie kolumna build ma 0 dla buildu ${A} i 1 dla buildu ${B} (współczynniki zaokrąglone do trzech miejsc). Ile przycięć model przewiduje dla ${fmtInt(TASK_MINUTES)}-minutowej sesji na buildzie ${B}?`,
  answer: predicted(1), tolerance: 0.1, answerText: `${fmtFixed(predicted(1), 1)} przycięcia`,
  mistakes: [
    { value: taskRate(1), tolerance: 0.02, message: 'To tempo na minutę, a pytanie dotyczy całej sesji. Trzeba je pomnożyć przez liczbę minut.' },
    { value: perSession(GROUP_B), tolerance: 0.1, message: 'To średnia na sesję z raportu. Model liczy z minut: długość sesji wchodzi do wzoru.' },
    { value: predicted(0), tolerance: 0.1, message: 'To przewidywanie dla buildu z zerem w kolumnie build. Brakuje współczynnika buildu.' },
  ],
  hints: [
    'Najpierw tempo: e do potęgi (przesunięcie + współczynnik buildu × build).',
    `W wykładniku: ${fmtFixed(TASK_B0, 3)} ${op3(TASK_B1)} = ${fmtFixed(TASK_B0 + TASK_B1, 3)}, więc tempo to e^${fmtFixed(TASK_B0 + TASK_B1, 3)} = ${fmtFixed(taskRate(1), 3)} przycięcia na minutę.`,
    `${fmtFixed(taskRate(1), 3)} × ${fmtInt(TASK_MINUTES)} = ${fmtFixed(predicted(1), 1)} przycięcia.`,
  ],
  solution: [
    `tempo = e^(przesunięcie + współczynnik buildu × build) = e^(${fmtFixed(TASK_B0, 3)} ${op3(TASK_B1)}) = e^${fmtFixed(TASK_B0 + TASK_B1, 3)} = ${fmtFixed(taskRate(1), 3)} przycięcia na minutę`,
    `oczekiwane przycięcia = ${fmtInt(TASK_MINUTES)} × ${fmtFixed(taskRate(1), 3)} = ${fmtFixed(predicted(1), 1)}`,
  ],
  explanation: 'Model liczy tempo z kolumn, a przewidywanie dla sesji to tempo razy minuty: składnik czasu obserwacji wchodzi z mnożnikiem 1.',
  samples: { correct: fmtNum(predicted(1), 1), wrong: fmtNum(taskRate(1), 3) },
};

// ───────────── z2: predykcja bez składnika czasu obserwacji ─────────────

const demo2: Demo<{ data: Sessions }> = {
  params: [],
  init: (env) => ({ data: drawSessions(envRng(env), BASE_OPTS) }),
  view: (s) => {
    const fit = poissonFit(s.data, true, false), k0 = Math.exp(fit.coefficients[0]), k1 = Math.exp(fit.coefficients[0] + fit.coefficients[1]);
    return mainScene({ lay: { ...FULL, ymin: 0 }, data: s.data, rays: { curves: [{ key: 'a', f: (x) => k0 * x, label: `tempo ${sB(k0)}` }, { key: 'b', f: (x) => k1 * x, label: `tempo ${sB(k1)}` }], p: 1 }, caption: 'Model Poissona z czasem obserwacji: promienie mają nachylenie równe tempu.' });
  },
};
const kindOf = (coef: number): string => (Math.abs(coef) < 0.05 ? 'zero' : coef > 0 ? 'dodatni' : 'ujemny');
const z2: PredictTask = {
  kind: 'predykcja', id: '9.9-z2', title: 'Wyłączamy składnik czasu obserwacji',
  prompt: `Na scenie model Poissona z czasem obserwacji; w tablicy dashboardu jego współczynnik buildu wynosi ${fmtFixed(COEF, D_COEF)}, czyli jest ujemny (build ${B} ma mniejsze tempo). Wyłączamy składnik czasu obserwacji, więc model porównuje całe sesje. **Jaki będzie współczynnik buildu?**`,
  input: { type: 'choice', options: [
    { id: 'ujemny', text: 'ujemny jak teraz' }, { id: 'zero', text: 'bliski zera' }, { id: 'dodatni', text: 'dodatni' }, { id: 'brak', text: 'nie da się go policzyć' },
  ] },
  demo: demo2,
  hints: [
    'Pomyśl, co model porównuje, gdy nie zna długości sesji.',
    'Bez składnika czasu obserwacji model porównuje średnie liczby przycięć na sesję w obu buildach.',
    `W tablicy dashboardu: ${ratioText}, więc współczynnik to ln ${fmtFixed(SESSION_RATIO, 2)} = ${fmtSigned(Math.log(SESSION_RATIO), 2)}, czyli dodatni.`,
  ],
  explanation: 'Bez składnika czasu obserwacji współczynnik buildu to logarytm ilorazu średnich przycięć na sesję. Sesje buildu są dłuższe, więc przycięć na sesję jest więcej i współczynnik jest dodatni.',
  reveal: (answer, state) => {
    const d = (state as { data: Sessions }).data, g = twoGroup(d), coef = coefWithoutOffset(d), cls = kindOf(coef), a = String(answer);
    const withOffset = poissonFit(d, true, false).coefficients[1];
    const truthText = `${fmtSigned(coef, 2)} (iloraz ${fmtFixed(g.sessionRatio, 2)} na sesję) bez składnika, ${fmtSigned(withOffset, 2)} z nim`;
    const comments: Record<string, string> = {
      ujemny: `Kusi, bo przycięć na minutę jest mniej. Ale bez składnika czasu obserwacji model porównuje całe sesje, a sesje buildu ${B} są o ${fmtPct(MINUTES_RATIO - 1)} dłuższe, więc mają ich więcej.`,
      zero: 'Zero wyszłoby, gdyby sesje obu buildów miały tyle samo przycięć. Sesje buildu są dłuższe, więc mają ich więcej niż sesje starego.',
      brak: 'Da się: bez składnika czasu obserwacji model liczy po prostu logarytm ilorazu średnich przycięć na sesję.',
      dodatni: `Dobrze. Bez składnika czasu obserwacji współczynnik to logarytm ilorazu średnich na sesję (${fmtFixed(g.sessionRatio, 2)} w tym losowaniu), a sesje buildu ${B} mają ich więcej, bo są dłuższe.`,
    };
    const odd = cls !== 'dodatni';
    const comment = odd ? `W tym losowaniu współczynnik wyszedł ${cls === 'zero' ? 'bliski zera' : 'ujemny'}.` : comments[a] ?? comments.brak;
    return { truthText, verdict: a === cls ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 'dodatni', wrong: 'ujemny' },
};

// ───────────── z3: dobierz metodę ─────────────

const z3: MethodTask = {
  kind: 'dobierz-metode', id: '9.9-z3', title: 'Jaka regresja do jakiego wyniku',
  prompt: 'Dobierz do każdego scenariusza regresję, którą warto zacząć. Zwróć uwagę na rodzaj wyniku i na to, co o rozrzucie mówią dane.',
  options: [
    { id: 'liniowa', label: 'regresja liniowa (lekcja 9.1)' }, { id: 'logistyczna', label: 'regresja logistyczna (lekcja 9.8)' },
    { id: 'poisson', label: 'regresja Poissona z czasem obserwacji (lekcja 9.9)' }, { id: 'poprawka', label: 'Poisson z poprawką na rozproszenie albo model ujemny dwumianowy' },
  ],
  scenarios: [
    { id: 'a', text: 'Średni czas klatki sesji w zależności od liczby obiektów w kadrze.', correct: 'liniowa', why: 'Wynik to liczba ciągła (milisekundy), która leży daleko od zera: prosta wystarcza.' },
    { id: 'b', text: 'Czy sesja zakończyła się awarią (tak / nie), w zależności od klasy sprzętu.', correct: 'logistyczna', why: 'Wynik to tak / nie, więc modelujemy szansę (logarytm kursu), a współczynnik daje iloraz szans.' },
    { id: 'c', text: 'Liczba błędów w sesji przy sesjach różnej długości; wskaźnik rozproszenia wychodzi 1,1.', correct: 'poisson', why: 'Wynik to zliczenie, sesje mają różny czas obserwacji, a rozrzut jest bliski temu z rozkładu Poissona (1,1 to prawie 1).' },
    { id: 'd', text: 'Liczba przycięć w sesji; wskaźnik rozproszenia wychodzi 4,5, bo kilku graczy ma ich po kilkadziesiąt.', correct: 'poprawka', why: 'To zliczenie, ale rozrzut jest kilka razy większy niż w Poissonie, więc zwykłe błędy standardowe są za wąskie; potrzebna poprawka albo model ujemny dwumianowy.' },
  ],
  hints: [
    'Najpierw rodzaj wyniku: liczba ciągła, tak / nie czy zliczenie.',
    'Przy zliczeniach sprawdź jeszcze, czy rozrzut jest bliski średniej (wskaźnik rozproszenia ok. 1), czy wyraźnie większy.',
    'a: ciągły, liniowa. b: tak / nie, logistyczna. c: zliczenie ze wskaźnikiem 1,1, Poisson z czasem obserwacji. d: zliczenie ze wskaźnikiem 4,5, poprawka albo ujemny dwumianowy.',
  ],
  explanation: 'Wybór modelu wynika z rodzaju wyniku (funkcja łącząca i rozkład), a przy zliczeniach jeszcze z rozproszenia.',
  samples: { correct: { a: 'liniowa', b: 'logistyczna', c: 'poisson', d: 'poprawka' }, wrong: { a: 'poisson', b: 'liniowa', c: 'logistyczna', d: 'poisson' } },
};

// ───────────── z4: znajdź błąd ─────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.9-z4', title: `Raport płynności: build ${B} kontra build ${A}`,
  prompt: 'Przeczytaj wnioski z raportu i zaznacz fragmenty, które są błędne.',
  context: `Raport płynności: build ${B} kontra build ${A}, ${fmtInt(GROUP_A.sessions + GROUP_B.sessions)} sesji. Dane z tablicy dashboardu: przycięcia na sesję ${fmtFixed(perSession(GROUP_A), 1)} i ${fmtFixed(perSession(GROUP_B), 1)}, sesje trwają średnio ${fmtNum(GROUP_A.minutes / GROUP_A.sessions)} i ${fmtNum(GROUP_B.minutes / GROUP_B.sessions)} min.`,
  segments: [
    { id: 's1', text: `Przycięć na sesję jest o ${fmtPct(SESSION_RATIO - 1)} więcej, więc build ${B} przycina częściej.`, isError: true, why: `Sesje buildu ${B} są dłuższe. Na minutę gry przycięć jest o około ${fmtPct(1 - RATE_RATIO)} mniej.` },
    { id: 's2', text: 'Do modelu Poissona dodałem ln(minut) z mnożnikiem 1, żeby porównywać tempo.', isError: false, why: 'To składnik czasu obserwacji: współczynnik buildu mówi wtedy o tempie, nie o całej sesji.' },
    { id: 's3', text: `Iloraz temp ${fmtFixed(RATE_RATIO, 2)} oznacza, że każda sesja na buildzie ${B} ma ${fmtFixed(RATE_RATIO, 2)} przycięcia mniej.`, isError: true, why: `Iloraz temp to mnożnik tempa (około ${fmtPct(1 - RATE_RATIO)} mniej na minutę), a nie różnica liczby przycięć w sesji.` },
    { id: 's4', text: `Przedział ${fmtFixed(RATIO_LO, 2)}–${fmtFixed(RATIO_HI, 2)} podaję bez sprawdzania rozproszenia, bo model Poissona sam liczy niepewność.`, isError: true, why: 'Model liczy niepewność przy założeniu, że wariancja równa się średniej. Przy nadmiernej zmienności przedział jest za wąski, więc rozproszenie trzeba sprawdzić.' },
    { id: 's5', text: `Ten sam model z kolumną sprzętu daje iloraz buildu około ${fmtFixed(RATE_RATIO, 2)}, więc różnica nie wynika ze zmiany składu sprzętu graczy.`, isError: false, why: 'Sprzęt jest w modelu jako osobna kolumna, więc współczynnik buildu mówi o buildzie przy ustalonym sprzęcie. Gdyby różnica brała się ze sprzętu, współczynnik by się zmienił.' },
  ],
  correctReasoning: `Przycięć na sesję jest więcej, bo sesje są dłuższe: ${ratioText} przy sesjach dłuższych ${krotnie(MINUTES_RATIO, 1)}. Na minutę gry iloraz temp wynosi ${fmtFixed(RATE_RATIO, D_RATIO)} (przedział od ${fmtFixed(RATIO_LO, D_RATIO)} do ${fmtFixed(RATIO_HI, D_RATIO)}), czyli około ${fmtPct(1 - RATE_RATIO)} mniej przycięć na minutę. Przedział trafia do raportu dopiero po sprawdzeniu rozproszenia.`,
  hints: [
    'Na co dzielimy przycięcia, żeby porównać buildy sprawiedliwie?',
    'Co znaczy e do potęgi współczynnika: mnożnik czy różnica? I co zakłada model Poissona o rozrzucie?',
    `Błędne są trzy fragmenty: s1 (sesja kontra minuta), s3 (mnożnik tempa to nie różnica liczby przycięć) i s4 (przedział zakłada wariancję równą średniej).`,
  ],
  explanation: 'Dobry wniosek porównuje tempo, czyta iloraz temp jako mnożnik i sprawdza rozproszenie, zanim poda przedział.',
  samples: { correct: ['s1', 's3', 's4'], wrong: ['s2', 's5'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
