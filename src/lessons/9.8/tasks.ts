/** Zadania 9.8: szansa dla 35 minut (liczbowe), gdzie +10 minut daje najwięcej (predykcja na scenie), czytanie ilorazu szans (wybór), raport z błędami. */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { ChoiceTask, Env, FindErrorTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  B0, B0_R, B1, B1_R, BEST_START, BINS, LIN_AT, LIN_PRED_PCT, N_GROUPED, OR10, OR10_CI, SHIFT, START_MAX, chance, gainPp, groupedCloud, linZ, oddsOf, rd, startVerdict,
  type Cloud,
} from './model';
import { BIN_MARKS, WIDE, sceneOf } from './scene';

const ANS = 35, FAR = 120;

// ───────────── zadanie 1: szansa dla 35 minut ─────────────

const Z1_ODDS = rd(oddsOf(B0_R, B1_R, ANS), 2), Z1_ANSWER = rd(chance(B0_R, B1_R, ANS) * 100, 1), Z1_LOG = linZ(B0_R, B1_R, ANS);
const z1: NumericTask = {
  kind: 'liczbowe', id: '9.8-z1', title: `Szansa powrotu po ${fmtInt(ANS)} minutach`, unit: '%',
  prompt: `Model powrotu: logarytm kursu = ${fmtFixed(B0_R, 3)} + ${fmtFixed(B1_R, 4)} × minuty pierwszej sesji. **Jaka jest szansa powrotu gracza, którego pierwsza sesja trwała ${fmtInt(ANS)} minut?** Podaj procent.`,
  answer: Z1_ANSWER, tolerance: 1, answerText: `${fmtFixed(Z1_ANSWER, 1)}%`,
  mistakes: [
    { value: rd(Z1_ODDS * 100, 0), tolerance: 1.5, message: 'To kurs (wrócili / nie wrócili), a nie szansa. Kurs trzeba jeszcze podzielić przez (1 + kurs).' },
    { value: Z1_ODDS, tolerance: 0.05, message: 'To kurs (wrócili / nie wrócili), a nie szansa. Kurs trzeba jeszcze podzielić przez (1 + kurs).' },
    { value: rd(Z1_LOG * 100, 0), tolerance: 1.5, message: 'To logarytm kursu, a pytanie dotyczy szansy: logarytm trzeba zamienić na kurs, a kurs na szansę.' },
    { value: rd(Z1_LOG, 2), tolerance: 0.05, message: 'To logarytm kursu, a pytanie dotyczy szansy: logarytm trzeba zamienić na kurs, a kurs na szansę.' },
    { value: rd(B1_R * ANS * 100, 0), tolerance: 3, message: 'Zgubiło się przesunięcie: logarytm kursu to przesunięcie plus współczynnik razy minuty, a nie sam współczynnik razy minuty.' },
    { value: rd(B1_R * ANS, 1), tolerance: 0.1, message: 'Zgubiło się przesunięcie: logarytm kursu to przesunięcie plus współczynnik razy minuty, a nie sam współczynnik razy minuty.' },
  ],
  hints: [
    'Trzy kroki: najpierw logarytm kursu z modelu, potem kurs, na końcu szansa.',
    `Logarytm kursu wychodzi ${fmtFixed(Z1_LOG, 4)}. Kurs to e podniesione do tej liczby, czyli ${fmtFixed(Z1_ODDS, 2)}.`,
    `szansa = kurs / (1 + kurs) = ${fmtFixed(Z1_ODDS, 2)} / ${fmtFixed(1 + Z1_ODDS, 2)} = ${fmtFixed(Z1_ANSWER, 1)}%`,
  ],
  solution: [
    `logarytm kursu = ${fmtFixed(B0_R, 3)} + ${fmtFixed(B1_R, 4)} × ${fmtInt(ANS)} = ${fmtFixed(Z1_LOG, 4)}; po drodze ${fmtFixed(B1_R, 4)} × ${fmtInt(ANS)} = ${fmtFixed(B1_R * ANS, 4)}`,
    `kurs = e^${fmtFixed(Z1_LOG, 4)} = ${fmtFixed(Z1_ODDS, 2)}`,
    `szansa = kurs / (1 + kurs) = ${fmtFixed(Z1_ODDS, 2)} / ${fmtFixed(1 + Z1_ODDS, 2)} = ${fmtFixed(Z1_ANSWER, 1)}%`,
  ],
  explanation: 'Krzywa S zamienia dowolny logarytm kursu na szansę między 0% a 100%. Po drodze łatwo się pomylić o jeden krok: kurs i logarytm kursu to jeszcze nie szansa.',
  demo: {
    params: [],
    init: (env: Env) => ({ c: groupedCloud(env) }),
    view: (s: { c: Cloud }) => sceneOf({ lay: WIDE, cloud: s.c, marks: BIN_MARKS, vline: ANS, caption: `Gracze z koszyków i czas ${fmtInt(ANS)} minut, o który pytamy.` }),
  },
  samples: { correct: fmtFixed(Z1_ANSWER, 1), wrong: fmtFixed(Z1_ODDS, 2) },
};

// ───────────── zadanie 2: gdzie +10 minut daje najwięcej ─────────────

export const Z2_ID = '9.8-z2';
const STARTS = Array.from({ length: START_MAX / 5 + 1 }, (_, k) => 5 * k);
const z2: PredictTask = {
  kind: 'predykcja', id: Z2_ID, title: 'Gdzie dodatkowe 10 minut daje najwięcej',
  prompt: `Krzywa S pokazuje szansę powrotu w zależności od czasu pierwszej sesji. Do sesji gracza dokładamy ${fmtInt(SHIFT)} minut. **Przy jakim czasie pierwszej sesji te dodatkowe ${fmtInt(SHIFT)} minut daje największy przyrost szansy powrotu, liczony w punktach procentowych?** Ustaw suwak na czas, od którego dokładamy minuty.`,
  input: { type: 'slider', min: 0, max: START_MAX, step: 1, format: (v) => `${fmtInt(v)} min` },
  hints: [
    'Zastanów się, gdzie krzywa S jest najbardziej stroma.',
    `Najbardziej stroma jest tam, gdzie szansa przechodzi przez 50%. Okno ${fmtInt(SHIFT)} minut zyskuje najwięcej, gdy leży symetrycznie wokół tego punktu.`,
    `Szansa 50% jest przy ${fmtInt(BEST_START + SHIFT / 2)} minutach (kurs 1). Okno wokół niego, od ${fmtInt(BEST_START)} do ${fmtInt(BEST_START + SHIFT)} minut, daje ${fmtPct(chance(B0, B1, BEST_START), 1)} → ${fmtPct(chance(B0, B1, BEST_START + SHIFT), 1)}, czyli ${fmtSigned(gainPp(B0, B1, BEST_START), 1)} punktu procentowego; okno od 0 do ${fmtInt(SHIFT)} minut daje ${fmtSigned(gainPp(B0, B1, 0), 1)}, a od 40 do 50 tylko ${fmtSigned(gainPp(B0, B1, 40), 1)}.`,
  ],
  explanation: 'Przyrost szansy w punktach procentowych zależy od miejsca na krzywej: największy jest w środku, przy szansie 50%, a na obu końcach krzywa się wypłaszcza. Iloraz szans jest przez cały czas ten sam, a przyrost szansy już nie.',
  demo: {
    params: [],
    init: () => ({}),
    view: (_s: object, env: Env) => {
      const ans = env.answers[Z2_ID], answered = ans !== undefined, a = Number(ans);
      const sc = sceneOf({
        lay: WIDE, curves: [{ key: 'm', b0: B0, b1: B1, color: 'orange' }],
        ...(answered && Number.isFinite(a) ? { probes: { b0: B0, b1: B1, ms: [Math.round(a), Math.round(a) + SHIFT], pair: true } } : {}),
        caption: answered ? `Słupki pokazują przyrost szansy za kolejne ${fmtInt(SHIFT)} minut od danego czasu.` : 'Krzywa S: szansa powrotu w zależności od czasu pierwszej sesji.',
      });
      if (!answered) return sc;
      const l = WIDE, x = (m: number): number => l.x0 + (m / l.xMax) * l.w;
      return { ...sc, actors: [...sc.actors, { kind: 'blocks', id: 'przyrosty', shape: 'box', items: STARTS.map((m) => {
        const h = Math.max(0.02, (gainPp(B0, B1, m) / 100) * l.h * 1.6);
        return { key: `p${m}`, pos: [x(m + SHIFT / 2), l.y0 + h / 2, -0.02] as [number, number, number], size: [0.45, h, 0.05] as [number, number, number], color: 'blueSoft' as const, info: `${fmtInt(m)} → ${fmtInt(m + SHIFT)} min: ${fmtSigned(gainPp(B0, B1, m), 1)} punktu procentowego` };
      }) }] };
    },
  },
  reveal: (answer) => {
    const a = Number(answer), verdict = startVerdict(a);
    const top = gainPp(B0, B1, BEST_START);
    const comment = a <= 5 ? 'Kusi, bo na początku „łatwo zyskać”. Ale krzywa S jest najbardziej stroma w środku, przy szansie 50%, a na początku rośnie powoli.'
      : a >= 35 ? 'Kusi, bo dla długich sesji kurs jest już wysoki. Ale tam szansa jest bliska 100% i krzywa się wypłaszcza, więc dodatkowe minuty niewiele zmieniają.'
        : `Przyrost jest największy wokół punktu, w którym szansa przechodzi przez 50% (tu ${fmtInt(BEST_START + SHIFT / 2)} minut): ${fmtInt(BEST_START)} → ${fmtInt(BEST_START + SHIFT)} minut daje ${fmtSigned(top, 1)} punktu procentowego.`;
    return { truthText: `przy ${fmtInt(BEST_START)} minutach (${fmtInt(BEST_START)} → ${fmtInt(BEST_START + SHIFT)} min: ${fmtPct(chance(B0, B1, BEST_START), 1)} → ${fmtPct(chance(B0, B1, BEST_START + SHIFT), 1)}, ${fmtSigned(top, 1)} punktu procentowego)`, verdict, comment };
  },
  samples: { correct: BEST_START, wrong: 0 },
};

// ───────────── zadanie 3: czytanie ilorazu szans ─────────────

const rr20 = chance(B0_R, B1_R, 20 + SHIFT) / chance(B0_R, B1_R, 20);
const z3: ChoiceTask = {
  kind: 'wybor', id: '9.8-z3', title: 'Co znaczy iloraz szans 2',
  prompt: `Iloraz szans na ${fmtInt(SHIFT)} minut wynosi ${fmtFixed(OR10, 1)} (przedział 95% od ${fmtFixed(OR10_CI[0], 2)} do ${fmtFixed(OR10_CI[1], 2)}). **Które zdanie jest poprawne?**`,
  options: [
    { id: 'kurs', text: `U graczy z pierwszą sesją dłuższą o ${fmtInt(SHIFT)} minut kurs powrotu (wrócili / nie wrócili) jest w tych danych średnio ${fmtNum(OR10, 0)} razy większy.`, correct: true,
      why: 'Iloraz szans porównuje kursy, a nie szanse, i opisuje różnicę między graczami w tych danych.' },
    { id: 'czesciej', text: `Gracze z pierwszą sesją dłuższą o ${fmtInt(SHIFT)} minut wracają dwa razy częściej.`, correct: false,
      why: `Kusi, bo tak brzmi „iloraz”. Ale szansa z ${fmtPct(chance(B0_R, B1_R, 20), 1)} wzrasta do ${fmtPct(chance(B0_R, B1_R, 20 + SHIFT), 1)}, czyli razy ${fmtNum(rd(rr20, 2), 2)}, a nie razy 2 (pułapka 1).` },
    { id: 'punkty', text: `Każde ${fmtInt(SHIFT)} minut dokłada ${fmtNum(OR10, 0)} punkty procentowe szansy powrotu.`, correct: false,
      why: `Kusi, bo 2 wygląda jak przyrost. Ale przyrost w punktach procentowych zależy od miejsca na krzywej: ${fmtInt(SHIFT)} minut dodanych gdzieś między ${fmtInt(SHIFT)}. a ${fmtInt(START_MAX)}. minutą daje od ${fmtFixed(gainPp(B0, B1, START_MAX - SHIFT), 1)} do ${fmtFixed(gainPp(B0, B1, BEST_START), 1)} punktu procentowego, a z ${fmtInt(START_MAX)} na ${fmtInt(START_MAX + SHIFT)} minut już tylko ${fmtFixed(gainPp(B0, B1, START_MAX), 1)}.` },
    { id: 'samouczek', text: `Jeśli wydłużymy samouczek o ${fmtInt(SHIFT)} minut, kurs powrotu się podwoi.`, correct: false,
      why: 'Kusi, bo model mówi o 10 minutach. Ale porównuje różnych graczy, a nie skutek zmiany: ci, którzy grają dłużej, mogą się różnić czymś jeszcze (pułapka 2).' },
  ],
  hints: [
    'Zastanów się, co mnoży iloraz szans: kurs czy szansę.',
    `Policz szansę przy ${fmtInt(20)} i przy ${fmtInt(20 + SHIFT)} minutach i porównaj je przez dzielenie.`,
    `Szansa przy 20 minutach to ${fmtPct(chance(B0_R, B1_R, 20), 1)}, przy 30 minutach ${fmtPct(chance(B0_R, B1_R, 30), 1)}: razy ${fmtNum(rd(rr20, 2), 2)}, nie razy 2. Kurs wzrósł z ${fmtNum(oddsOf(B0_R, B1_R, 20), 0)} do ${fmtNum(oddsOf(B0_R, B1_R, 30), 0)}: to dwa razy więcej. Poza tym współczynnik porównuje różnych graczy, więc o skutku zmiany nic nie mówi.`,
  ],
  explanation: 'Iloraz szans mnoży kurs, nie szansę. Dlatego „dwa razy częściej” i „+2 punkty procentowe” są błędne, a „samouczek podwoi kurs” dodatkowo myli związek ze skutkiem.',
  samples: { correct: ['kurs'], wrong: ['czesciej'] },
};

// ───────────── zadanie 4: znajdź błąd ─────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '9.8-z4', title: 'Raport retencji',
  prompt: 'Zaznacz zdania z błędem w rozumowaniu.',
  context: `Raport retencji: regresja logistyczna powrotu od czasu pierwszej sesji, ${fmtInt(N_GROUPED)} graczy.`,
  segments: [
    { id: 's1', text: `Wybrałem regresję logistyczną, bo zwykła prosta przewidywała ${fmtFixed(LIN_PRED_PCT, 0)}% powrotów dla sesji ${fmtInt(LIN_AT)}-minutowej.`, isError: false, why: 'Przewidywanie powyżej 100% to dobry powód, żeby porzucić prostą.' },
    { id: 's2', text: `Współczynnik ${fmtFixed(B1_R, 4)} oznacza, że każda minuta podnosi szansę powrotu o ${fmtNum(B1_R * 100, 1)} punktu procentowego.`, isError: true,
      why: `${fmtFixed(B1_R, 4)} to przyrost logarytmu kursu na minutę, a nie szansy. W punktach procentowych wychodzi ok. ${fmtNum(rd(B1_R / 4 * 100, 1), 1)} na minutę przy szansie 50% i mniej bliżej skrajów.` },
    { id: 's3', text: 'Model dobrałem tak, żeby dane były najbardziej prawdopodobne (największa wiarygodność).', isError: false, why: 'Tak dobiera się krzywą: największa log-wiarygodność, a nie najmniejsza suma kwadratów.' },
    { id: 's4', text: `Dla gracza z ${fmtInt(FAR)}-minutową sesją szansa powrotu wyniesie ${fmtPct(chance(B0_R, B1_R, FAR), 1)}.`, isError: true,
      why: `Dane sięgały ${fmtInt(BINS[BINS.length - 1])} minut. Poza zakresem danych krzywa jest założeniem, a nie pomiarem (lekcja 9.1, pułapka 2).` },
    { id: 's5', text: `Iloraz szans ${fmtFixed(OR10, 1)}: wydłużenie pierwszej sesji o ${fmtInt(SHIFT)} minut podwoi kurs powrotu.`, isError: true,
      why: 'To związek między różnymi graczami, a nie skutek zmiany (pułapka 2).' },
  ],
  correctReasoning: `Prosta dawała ponad 100%, więc potrzebna była krzywa S, dobrana przez największą wiarygodność. Współczynnik ${fmtFixed(B1_R, 4)} działa na skali logarytmu kursu: iloraz szans ${fmtFixed(OR10, 1)} oznacza dwa razy większy kurs na każde ${fmtInt(SHIFT)} minut u różnych graczy, a nie ${fmtNum(B1_R * 100, 1)} punktu procentowego na minutę. Poza zakresem danych (do ${fmtInt(BINS[BINS.length - 1])} minut) i o skutkach zmian model nic pewnego nie mówi.`,
  hints: [
    'Na jakiej skali działa współczynnik?',
    'Gdzie sięgały dane, a gdzie sięga przewidywanie? I co porównuje model: tych samych graczy czy różnych?',
    'Błędy: współczynnik przeliczony wprost na punkty procentowe, przewidywanie daleko poza danymi i iloraz szans jako skutek zmiany. Wybór modelu i wiarygodność są dobre.',
  ],
  explanation: 'Trzy błędy: współczynnik to przyrost logarytmu kursu, nie szansy; krzywa poza danymi to założenie; iloraz szans opisuje związek, nie skutek wydłużenia sesji.',
  samples: { correct: ['s2', 's4', 's5'], wrong: ['s2'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
