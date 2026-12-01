/** Lekcja 5.14 — zadania. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { makeEnv } from '../../engine/env';
import type { Demo, FindErrorTask, ChoiceTask, NumericTask, OrderTask, PredictTask, Task } from '../../engine/types';
import { ANCHOR, ANCHOR_SESSIONS, CIRCLE_R, DEFAULT_SEED_X, DENSE, DIGITS_M, SPARSE, TASK_INT, WALK, chordRatio, circleAngle, lossVerdictTask, reconstruct, trajectoryFor } from './model';
import { circleScene, stationScene } from './scene';

const s = (h: number): string => `${fmtNum(h)} s`;
const r1 = (x: number): number => Math.round(x * 10) / 10;

// ───────────────────────────── 1. predykcja ─────────────────────────────

interface LossState { len1: number; len8: number }
const lossOf = (st: LossState): number => Math.round((1 - r1(st.len8) / r1(st.len1)) * 100);
const lossDemo: Demo<LossState> = {
  params: [],
  init: (env) => {
    const traj = trajectoryFor(env.seed);
    return { len1: reconstruct(traj, DENSE).length, len8: reconstruct(traj, TASK_INT).length };
  },
  view: (_st, env) => {
    const r = reconstruct(trajectoryFor(env.seed), DENSE);
    return stationScene({ samples: r.samples.positions, sampleTimes: r.samples.times, line: r.line.positions }, `Zapis co ${s(DENSE)}: pomarańczowe kulki i odcinki między nimi.`);
  },
  readouts: (st) => [{ label: `droga z zapisu co ${s(DENSE)}`, text: `${fmtFixed(st.len1, DIGITS_M)} m`, value: st.len1, tag: 'zapis', strong: true }],
};
const SAMPLE_LOSS = lossOf(lossDemo.init(makeEnv(DEFAULT_SEED_X, {})));

const z1: PredictTask = {
  kind: 'predykcja', id: '5.14-z1', title: `Droga przy zapisie ${fmtInt(TASK_INT / DENSE)} razy rzadszym`,
  prompt: `Na scenie sesja z zapisem co ${s(DENSE)}; zmierzoną drogę pokazuje odczyt pod sceną. **O ile procent skróci się zmierzona droga przy zapisie ${fmtInt(TASK_INT / DENSE)} razy rzadszym, co ${s(TASK_INT)}?**`,
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: '%', format: (v) => `${fmtInt(v)}%` },
  hints: [
    'Każdy odcinek łączy dwie próbki. Co stanie się z zakrętem, który mieści się między nimi?',
    `Na okręgu o promieniu ${fmtNum(CIRCLE_R)} m zapis co ${s(TASK_INT)} zachowuje ${fmtFixed(chordRatio(TASK_INT), 3)} drogi: między dwiema próbkami mieści się już spory kawał okrążenia. W Stacji są ostre zakręty i manewry przy drzwiach, ale też długie proste przejścia.`,
    `Średnio w ${fmtInt(ANCHOR_SESSIONS)} sesjach: droga z zapisu co ${s(TASK_INT)} = ${fmtNum(ANCHOR.taskOverDense, 2)} × droga z zapisu co ${s(DENSE)}, czyli o ${fmtPct(1 - ANCHOR.taskOverDense)} krócej; w ${fmtPct(0.9)} sesji od ${fmtPct(1 - ANCHOR.taskOverDense90[1])} do ${fmtPct(1 - ANCHOR.taskOverDense90[0])}.`,
  ],
  explanation: `Odcinki przy rzadszym zapisie są dłuższe, ale każdy ścina więcej zakrętów. Przy zapisie co ${s(TASK_INT)} strata to średnio ${fmtPct(1 - ANCHOR.taskOverDense)}: dużo więcej niż przy ${s(SPARSE)}, ale nie ${fmtInt(TASK_INT / DENSE - 1)} / ${fmtInt(TASK_INT / DENSE)} drogi i nie kilka procent.`,
  demo: lossDemo,
  reveal: (answer, state) => {
    const truePct = lossOf(state as LossState), g = Number(answer), verdict = lossVerdictTask(g, truePct);
    const comment = g >= 85
      ? `${fmtInt(TASK_INT / DENSE)} razy mniej próbek nie znaczy ${fmtInt(TASK_INT / DENSE)} razy krótszej drogi: odcinki są dłuższe i wciąż łączą kolejne położenia.`
      : g <= 10
        ? `[[ścinanie zakrętów|Ścinanie zakrętów]] rośnie z odstępem: przy ${s(TASK_INT)} między dwiema próbkami mieści się cały zakręt.`
        : verdict === 'trafione' ? 'Dobre wyczucie skali.' : g < truePct ? `Za mało: przy ${s(TASK_INT)} giną całe zakręty, łagodne łuki i manewry przy drzwiach.` : 'Za dużo: długie proste przejścia zostają w zapisie prawie bez strat.';
    return { truthText: `${fmtInt(truePct)}% w tej sesji`, verdict, comment };
  },
  samples: { correct: SAMPLE_LOSS, wrong: 90 },
};

// ───────────────────────────── 2. okrąg wokół filaru ─────────────────────────────

const half = Math.round((circleAngle(SPARSE) / 2) * 1e4) / 1e4;
const sinHalf = Math.round(Math.sin(half) * 1e4) / 1e4;
const chord = Math.round(2 * CIRCLE_R * sinHalf * 1000) / 1000;
const arc = WALK * SPARSE;
export const Z2_ANSWER = Math.round((chord / arc) * 1000) / 10; // 86,1
const z2: NumericTask = {
  kind: 'liczbowe', id: '5.14-z2', title: 'Okrąg wokół filaru', unit: '%',
  prompt: `Gracz okrąża filar po okręgu o promieniu ${fmtNum(CIRCLE_R)} m z prędkością ${fmtNum(WALK, 1)} m/s. Pozycja jest zapisywana co ${s(SPARSE)}. **Jaki odsetek prawdziwej drogi pokaże zapis?** (Kąt w radianach = łuk / promień; cięciwa = 2 × promień × sin(połowa kąta).)`,
  answer: Z2_ANSWER, tolerance: 0.5, answerText: `${fmtNum(Z2_ANSWER, 1)}%`,
  mistakes: [
    { value: Math.round(chordRatio(DENSE) * 1000) / 10, tolerance: 0.3, message: `To wynik dla zapisu co ${s(DENSE)}. Tu odstęp jest ${fmtInt(SPARSE / DENSE)} razy dłuższy, więc łuk między próbkami też.` },
    { value: 25, tolerance: 0.5, message: 'Cztery razy mniej próbek nie daje czterech razy krótszej drogi: odcinki są dłuższe, a tracimy tylko różnicę między łukiem a cięciwą.' },
    { value: Math.round((1 - chord / arc) * 1000) / 10, tolerance: 0.5, message: 'To część drogi, która ginie. Pytanie dotyczy części, którą zapis pokaże.' },
  ],
  hints: [
    `Między dwiema próbkami gracz przechodzi łuk ${fmtNum(WALK, 1)} × ${fmtNum(SPARSE)} = ${fmtNum(arc, 1)} m, a zapis widzi prosty odcinek.`,
    `kąt = łuk / promień = ${fmtNum(arc, 1)} / ${fmtNum(CIRCLE_R)}; cięciwa = 2 × ${fmtNum(CIRCLE_R)} × sin(połowa kąta).`,
    `połowa kąta = ${fmtNum(arc, 1)} / ${fmtNum(CIRCLE_R)} / 2 = ${fmtFixed(half, 4)} rad; sin(${fmtFixed(half, 4)}) = ${fmtFixed(sinHalf, 4)}; cięciwa = 2 × ${fmtNum(CIRCLE_R)} × ${fmtFixed(sinHalf, 4)} = ${fmtFixed(chord, 3)} m; cięciwa / łuk = ${fmtFixed(chord, 3)} / ${fmtNum(arc, 1)} = ${fmtNum(Z2_ANSWER, 1)}%.`,
  ],
  solution: [
    `łuk między próbkami = prędkość × odstęp = ${fmtNum(WALK, 1)} × ${fmtNum(SPARSE)} = ${fmtNum(arc, 1)} m`,
    `połowa kąta = łuk / promień / 2 = ${fmtNum(arc, 1)} / ${fmtNum(CIRCLE_R)} / 2 = ${fmtFixed(half, 4)} rad`,
    `cięciwa = 2 × promień × sin(połowa kąta) = 2 × ${fmtNum(CIRCLE_R)} × ${fmtFixed(sinHalf, 4)} = ${fmtFixed(chord, 3)} m`,
    `cięciwa / łuk = ${fmtFixed(chord, 3)} / ${fmtNum(arc, 1)} = ${fmtNum(Z2_ANSWER, 1)}%`,
  ],
  explanation: `Na każdym łuku ${fmtNum(arc, 1)} m zapis widzi tylko cięciwę ${fmtFixed(chord, 3)} m. Ten sam ułamek dotyczy całej drogi, bo wszystkie łuki są jednakowe. W Stacji zakręty są różne, więc strata zależy od stylu ruchu.`,
  demo: { params: [], init: () => ({}), view: () => circleScene([SPARSE], false) },
  samples: { correct: fmtNum(Z2_ANSWER, 1), wrong: '25' },
};

// ───────────────────────────── 3. które metryki zaniżą się ─────────────────────────────

const z3: ChoiceTask = {
  kind: 'wybor', id: '5.14-z3', title: 'Które metryki zaniżą się', multiple: true,
  prompt: `Zespół przechodzi z zapisu pozycji co ${s(DENSE)} na zapis co ${s(SPARSE)}. **Które metryki liczone z tych próbek wyjdą zaniżone?** Zaznacz wszystkie.`,
  options: [
    { id: 'droga', text: 'długość drogi w sesji', correct: true, why: 'Odcinek prosty ścina zakręty, więc droga z rzadkich próbek jest krótsza.' },
    { id: 'predkosc', text: 'średnia prędkość gracza', correct: true, why: 'Średnia prędkość = długość drogi / czas. Czas się nie zmienia, droga maleje.' },
    { id: 'tunel', text: 'liczba wizyt w Tunelu na sesję', correct: true, why: 'Wizyta w Tunelu trwa średnio kilka sekund i może w całości wpaść między dwie próbki.' },
    { id: 'kretosc', text: 'krętość drogi (długość drogi / odległość w linii prostej)', correct: true, why: 'Licznik, czyli droga, maleje, a odległość w linii prostej między końcami prawie się nie zmienia.' },
    { id: 'czas-arena', text: 'czas spędzony w Arenie', correct: false, why: 'Kusi, bo też pochodzi z pozycji. Ale wizyty w Arenie trwają minuty, a czas liczony od próbki do próbki przesuwa granice wizyty najwyżej o odstęp zapisu (lekcja 5.15).' },
    { id: 'sesje-arena', text: 'liczba sesji, które odwiedziły Arenę', correct: false, why: 'Kusi, bo wizyty mogą znikać. Ale wizyta w Arenie trwa minuty, więc zawsze trafi w nią kilkadziesiąt próbek.' },
  ],
  hints: [
    'Zastanów się, które metryki zależą od drogi między próbkami, a które od długich odcinków czasu.',
    'Prędkość i krętość mają drogę w liczniku. Krótkie wizyty mogą wpaść między próbki.',
    'Zaniżą się: droga, prędkość, wizyty w Tunelu, krętość. Czas w Arenie i liczba sesji z wizytą w Arenie prawie się nie zmienią.',
  ],
  explanation: 'Wszystko, co liczy drogę albo krótkie zdarzenia, maleje przy rzadszym zapisie. Długie wizyty i fakt odwiedzin zostają.',
  samples: { correct: ['droga', 'predkosc', 'tunel', 'kretosc'], wrong: ['droga', 'czas-arena'] },
};

// ───────────────────────────── 4. znajdź błąd ─────────────────────────────

const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '5.14-z4', title: 'Dziura w ścianie',
  prompt: 'Analityk zgłasza problem. Które fragmenty rozumowania są błędne?',
  context: 'Hol i Arena nie mają wspólnych drzwi; łączy je Tunel.',
  segments: [
    { id: 's1', text: `Zapisujemy pozycję co ${s(SPARSE)}.`, isError: false, why: 'To fakt o zapisie.' },
    { id: 's2', text: 'Na mapie przejść widać, że 12% graczy przechodzi z Holu prosto do Areny.', isError: false, why: 'Tak wygląda mapa zrobiona z rzadkich próbek: to obserwacja, nie wniosek.' },
    { id: 's3', text: 'Więc w ścianie między Holem a Areną jest dziura w kolizjach.', isError: true, why: 'Przejście „przez ścianę” to najpewniej odcinek między dwiema próbkami, który ścina Tunel: krótka wizyta w Tunelu wpadła między próbki.' },
    { id: 's4', text: 'Trzeba to zgłosić jako błąd krytyczny.', isError: true, why: 'Wniosek opiera się na błędnym kroku 3. Najpierw trzeba sprawdzić kilka sesji na gęstym zapisie.' },
  ],
  correctReasoning: `Przy zapisie co ${s(SPARSE)} wizyta w Tunelu (średnio ${s(ANCHOR.tunnelMeanS)}) bywa zgubiona, a odcinek Hol → Arena przecina ścianę. Zanim zgłosimy błąd kolizji, włączamy gęsty zapis dla kilku sesji i sprawdzamy, czy gracz naprawdę przeszedł przez ścianę.`,
  hints: [
    'Skąd na mapie biorą się linie między strefami?',
    `Między dwiema próbkami co ${s(SPARSE)} gracz mógł przejść cały Tunel.`,
    'Błędne są fragmenty 3 i 4: to artefakt [[interpolacja liniowa|interpolacji liniowej]], nie dziura w ścianie.',
  ],
  explanation: 'Krótka wizyta w Tunelu znika między próbkami, a prosty odcinek Hol → Arena przechodzi przez ścianę. Gęsty zapis kilku sesji rozstrzyga sprawę.',
  samples: { correct: ['s3', 's4'], wrong: ['s2'] },
};

// ───────────────────────────── 5. kolejność ─────────────────────────────

const z5: OrderTask = {
  kind: 'kolejnosc', id: '5.14-z5', title: 'Ile drogi gubi obecny zapis',
  prompt: 'Ułóż kroki szacowania, ile drogi gubi obecny zapis pozycji.',
  items: [
    { id: 'gesty', text: 'Wybierz kilkanaście sesji i włącz dla nich gęsty zapis (co 0,05–0,1 s).', why: 'Bez gęstego zapisu nie ma wzorca, z którym można porównać.' },
    { id: 'prawda', text: 'Policz z gęstego zapisu prawdziwą drogę każdej sesji.', why: 'To wzorzec: suma odległości między bardzo gęstymi próbkami.' },
    { id: 'przerzedz', text: 'Przerzedź te same dane do obecnego odstępu zapisu.', why: 'Te same sesje, więc różnica wynika tylko z odstępu.' },
    { id: 'zmierzona', text: 'Policz drogę z przerzedzonych próbek.', why: 'Tyle widzi dzisiejsza telemetria.' },
    { id: 'iloraz', text: 'Policz iloraz „zmierzona / prawdziwa” i jego rozrzut między sesjami.', why: 'Średnia mówi o skali straty, rozrzut o tym, czy jeden mnożnik wystarczy.' },
    { id: 'decyzja', text: 'Zdecyduj: korekta, zmiana odstępu albo licznik drogi w kliencie.', why: 'Decyzja dopiero po rozrzucie: przy dużym rozrzucie stały mnożnik skrzywi porównania (pułapka 1).' },
  ],
  hints: [
    'Najpierw potrzebny jest wzorzec, potem to, co widzi obecny zapis.',
    'Porównanie ma sens tylko na tych samych sesjach.',
    'Gęsty zapis → prawdziwa droga → przerzedzenie → droga z próbek → iloraz i rozrzut → decyzja.',
  ],
  explanation: 'Typowa pomyłka to korekta przed policzeniem rozrzutu: wtedy nie wiadomo, czy jeden mnożnik pasuje do wszystkich sesji.',
  samples: { correct: ['gesty', 'prawda', 'przerzedz', 'zmierzona', 'iloraz', 'decyzja'], wrong: ['gesty', 'prawda', 'przerzedz', 'zmierzona', 'decyzja', 'iloraz'] },
};

export const tasks: Task[] = [z1, z2, z3, z4, z5];
