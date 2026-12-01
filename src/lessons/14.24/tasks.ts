import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CaseStudyTask, ChoiceTask, Demo, FindErrorTask, ManipulationTask, NumericTask, PredictTask, Task } from '../../engine/types';
import {
  ARRIVAL, CLOCK_S, FEW, HISTORY_DAYS, LIMIT_S, LOAD, MIN_S, PERCENT, SERVICE_RATE, SERVICE_S, SHARE, STUDY_RATE, WALL_U, breakShareTruth, qcalc, serversFor, wallWaitS,
} from './model';
import { BOX_SMALL, CAM, curveActors, fmtSec, fmtShare, queueGaugeActors, servers, serversAt, serversOf, vb } from './scene';

const C4 = FEW + 1, C6 = FEW + 3;
const rnd = (x: number, d = 0): number => Math.round(x * 10 ** d) / 10 ** d;

// ───────────── zadanie 1: studium „ile serwerów na wieczorny szczyt” ─────────────
const NEED = serversFor(STUDY_RATE), STUDY_LOAD = (STUDY_RATE * SERVICE_S) / 60;
const U4 = LOAD / C4;
const z1a: NumericTask = {
  kind: 'liczbowe', id: '14.24-z1a', title: `Wykorzystanie ${serversOf(C4)}`, unit: '%',
  prompt: `Tempo szczytu z historii to średnio ${fmtInt(ARRIVAL)} graczy na minutę, a jedno wejście trwa średnio ${fmtInt(SERVICE_S)} s. **Ile wynosi wykorzystanie ${serversOf(C4)} przy średnim tempie?** Podaj w procentach.`,
  answer: rnd(U4 * 100), tolerance: 0.5, answerText: fmtPct(U4),
  mistakes: [
    { value: rnd(LOAD * 100), message: 'To samo obciążenie zapisane w procentach. Brakuje dzielenia przez liczbę serwerów.' },
    { value: rnd(((ARRIVAL * SERVICE_S) / C4)), message: 'Napływ na minutę pomnożony przez czas obsługi w sekundach: jednostki się nie zgadzają. Czas obsługi trzeba zamienić na minuty.' },
  ],
  hints: [
    'Wykorzystanie to obciążenie podzielone przez liczbę serwerów.',
    `Obciążenie = napływ × czas obsługi w minutach = ${fmtInt(ARRIVAL)} × ${fmtNum(SERVICE_S / 60, 1)} = ${fmtNum(LOAD)}.`,
    `wykorzystanie = ${fmtNum(LOAD)} / ${fmtInt(C4)} = ${fmtPct(U4)}`,
  ],
  solution: [`obciążenie = ${fmtInt(ARRIVAL)} × ${fmtNum(SERVICE_S / 60, 1)} = ${fmtNum(LOAD)}`, `wykorzystanie = obciążenie / liczba serwerów = ${fmtNum(LOAD)} / ${fmtInt(C4)} = ${fmtPct(U4)}`],
  explanation: `Przy średnim tempie ${servers(C4)} ${vb(C4, 'jest zajęty', 'są zajęte')} przez ${fmtPct(U4)} czasu. To jeszcze nie mówi, czy czekanie mieści się w celu.`,
  samples: { correct: fmtPct(U4), wrong: fmtInt(rnd(LOAD * 100)) },
};

interface Clock { clock: number }
const pOf = (c: number) => qcalc(STUDY_RATE, c);
const z1bDemo: Demo<Clock> = {
  params: [{ id: 'serwery', label: 'Liczba serwerów', kind: 'slider', default: FEW, min: 1, max: 10, step: 1, format: (v) => fmtInt(v) }],
  init: () => ({ clock: CLOCK_S }),
  view: (d, env) => ({ camera: CAM, caption: `Tempo projektowe ${fmtInt(STUDY_RATE)} na minutę: kolejka po ${fmtInt(d.clock / 60)} minutach i szansa długiego czekania.`, actors: queueGaugeActors(env, { lam: STUDY_RATE, c: Math.round(Number(env.params.serwery)), tS: d.clock }) }),
  readouts: (_d, env) => {
    const c = Math.round(Number(env.params.serwery)), a = pOf(c);
    return [
      { label: 'obciążenie', text: fmtFixed(a.load, 2), value: a.load },
      { label: 'wykorzystanie', text: fmtPct(a.util), value: a.util },
      { label: `czeka dłużej niż ${fmtInt(LIMIT_S)} s`, text: fmtShare(a.pLong), value: a.pLong, strong: true },
    ];
  },
  intro: `Tempo projektowe to ${fmtInt(STUDY_RATE)} graczy na minutę. Zmieniaj liczbę serwerów i patrz na odczyt szansy długiego czekania.`,
};
const z1b: ManipulationTask = {
  kind: 'manipulacja', id: '14.24-z1b', title: 'Serwery na tempo projektowe',
  prompt: `Tempo projektowe to ${fmtInt(STUDY_RATE)} graczy na minutę (percentyl ${PERCENT} historii szczytów). **Ustaw suwak „Liczba serwerów” na najmniejszą liczbę, przy której co najwyżej ${fmtPct(SHARE)} graczy czeka dłużej niż ${fmtInt(LIMIT_S)} s.**`,
  demo: z1bDemo,
  check: (_state, env) => {
    const c = Math.round(Number(env.params.serwery)), a = pOf(c);
    if (!a.stable) return { ok: false, status: `${servers(c)}: wykorzystanie ${fmtPct(a.util)}, czyli kolejka rośnie bez końca.` };
    if (a.pLong > SHARE) {
      const hint = c === serversFor(ARRIVAL) ? ' Tyle wystarcza na średni napływ, a tempo projektowe jest wyższe.' : '';
      return { ok: false, status: `${servers(c)}: dłużej niż ${fmtInt(LIMIT_S)} s czeka ${fmtShare(a.pLong)} graczy, a cel to ${fmtPct(SHARE)}.${hint}` };
    }
    if (c > NEED) return { ok: false, status: `${servers(c)}: cel spełniony (${fmtShare(a.pLong)}), ale da się taniej. Sprawdź mniejszą liczbę.` };
    return { ok: true, status: `${servers(c)}: czeka ${fmtShare(a.pLong)} graczy, cel spełniony, a mniejsza liczba go łamie.` };
  },
  hints: [
    'Zacznij od liczby serwerów większej niż obciążenie przy tempie projektowym.',
    `Obciążenie przy ${fmtInt(STUDY_RATE)} na minutę to ${fmtNum(STUDY_LOAD, 1)}, więc potrzeba co najmniej ${fmtInt(Math.ceil(STUDY_LOAD))} serwerów. Sprawdź szansę długiego czekania dla ${fmtInt(NEED - 1)} i ${fmtInt(NEED)}.`,
    `${servers(NEED - 1)}: ${fmtShare(pOf(NEED - 1).pLong)}, ${servers(NEED)}: ${fmtShare(pOf(NEED).pLong)}, a cel to ${fmtPct(SHARE)}.`,
  ],
  explanation: `Najmniej serwerów, które mieszczą tempo projektowe w celu, to ${fmtInt(NEED)}. ${servers(NEED - 1)} ${vb(NEED - 1, 'daje', 'dają')} ${fmtShare(pOf(NEED - 1).pLong)}, czyli za dużo.`,
  samples: { correct: { serwery: NEED }, wrong: { serwery: NEED - 1 } },
};

const SHARE_HOURS = breakShareTruth(NEED - 1);
const z1c: ChoiceTask = {
  kind: 'wybor', id: '14.24-z1c', title: `Dlaczego nie ${fmtInt(NEED - 1)}`,
  prompt: `Średni napływ ${fmtInt(ARRIVAL)} na minutę mieści się w celu już przy ${serversAt(NEED - 1)}. **Dlaczego mimo to na wieczorny szczyt trzeba ${fmtInt(NEED)}?**`,
  options: [
    { id: 'mocniejsze', text: `Bo ${servers(NEED - 1)} ${vb(NEED - 1, 'łamie', 'łamią')} cel w mocniejsze wieczory: w około ${fmtPct(SHARE_HOURS)} godzin szczytu tempo jest za wysokie.`, correct: true, why: `Tak: ${servers(NEED - 1)} ${vb(NEED - 1, 'mieści', 'mieszczą')} napływ tylko do pewnej granicy, a ponad nią tempo szczytu przechodzi w około ${fmtPct(SHARE_HOURS)} godzin. Przy tempie projektowym ${fmtInt(STUDY_RATE)} na minutę wychodzi ${fmtShare(pOf(NEED - 1).pLong)} zamiast ${fmtPct(SHARE)}.` },
    { id: 'zawsze', text: `Bo ${servers(NEED - 1)} ${vb(NEED - 1, 'łamie', 'łamią')} cel zawsze, także przy średnim napływie.`, correct: false, why: `Kusi, bo cel jest ostry. Ale przy średnim napływie ${fmtInt(ARRIVAL)} na minutę ${servers(NEED - 1)} ${vb(NEED - 1, 'daje', 'dają')} ${fmtShare(qcalc(ARRIVAL, NEED - 1).pLong)}, czyli ${vb(NEED - 1, 'mieści', 'mieszczą')} się w celu.` },
    { id: 'powyzej', text: `Bo przy ${serversAt(NEED - 1)} wykorzystanie przekracza ${fmtPct(1)}.`, correct: false, why: `Kusi, bo przy ${serversAt(FEW)} tak było. Ale ${servers(NEED - 1)} ${vb(NEED - 1, 'daje', 'dają')} przy średnim napływie wykorzystanie ${fmtPct(qcalc(ARRIVAL, NEED - 1).util)}, a przy projektowym ${fmtPct(pOf(NEED - 1).util)}: poniżej ${fmtPct(1)}.` },
  ],
  hints: ['Porównaj średni wieczór z mocniejszym wieczorem.', `Przy tempie projektowym ${fmtInt(STUDY_RATE)} na minutę ${servers(NEED - 1)} ${vb(NEED - 1, 'nie mieści się', 'nie mieszczą się')} w celu.`, `Cel ${fmtPct(SHARE)}, a ${servers(NEED - 1)} przy ${fmtInt(STUDY_RATE)} na minutę ${vb(NEED - 1, 'daje', 'dają')} ${fmtShare(pOf(NEED - 1).pLong)}.`],
  explanation: `${servers(NEED - 1)} ${vb(NEED - 1, 'wystarcza', 'wystarczają')} na przeciętną godzinę szczytu, ale nie na mocniejsze godziny, których jest około ${fmtPct(SHARE_HOURS)}.`,
  samples: { correct: ['mocniejsze'], wrong: ['zawsze'] },
};
const z1: CaseStudyTask = {
  kind: 'studium', id: '14.24-z1', title: 'Ile serwerów na wieczorny szczyt',
  prompt: 'Główne zadanie planu: od wykorzystania przez tempo projektowe do liczby serwerów.',
  intro: `Tempo szczytu z historii wynosi średnio ${fmtInt(ARRIVAL)} graczy na minutę, a jego percentyl ${PERCENT} to ${fmtInt(STUDY_RATE)} na minutę. Jedno wejście trwa średnio ${fmtInt(SERVICE_S)} s. Cel: co najwyżej ${fmtPct(SHARE)} graczy czeka w kolejce dłużej niż ${fmtInt(LIMIT_S)} s.`,
  hints: ['Zacznij od wykorzystania przy średnim tempie.', 'Liczbę serwerów dobieramy na tempo projektowe, nie na średnie.', 'Rozwiąż etapy po kolei.'],
  explanation: `Wykorzystanie ${serversOf(C4)} przy średnim tempie to ${fmtPct(U4)}, a na tempo projektowe trzeba ${fmtInt(NEED)} serwerów.`,
  stages: [z1a, z1b, z1c],
};

// ───────────── zadanie 2: serwer map ─────────────
const MAP_S = 4, MAP_RATE = 12, GROWTH = 0.1;
const MAP_U = (MAP_RATE * MAP_S) / 60, MAP_U2 = MAP_U * (1 + GROWTH), MAP_W = wallWaitS(MAP_U, MAP_S), MAP_W2 = wallWaitS(MAP_U2, MAP_S);
const z2a: NumericTask = {
  kind: 'liczbowe', id: '14.24-z2a', title: 'Czekanie na jednym serwerze', unit: 's',
  prompt: `Jeden serwer wczytywania map: średnio ${fmtInt(MAP_S)} s na mapę, ${fmtInt(MAP_RATE)} żądań na minutę. **Ile wynosi średnie czekanie w kolejce?**`,
  answer: rnd(MAP_W, 1), tolerance: 0.2, answerText: `${fmtNum(MAP_W, 1)} s`,
  mistakes: [
    { value: rnd(MAP_S * MAP_U, 1), message: 'Brakuje dzielenia przez (1 − wykorzystanie).' },
    { value: rnd(MAP_U, 2), message: 'To samo wykorzystanie. Pytanie dotyczy czekania w sekundach.' },
  ],
  hints: ['Najpierw wykorzystanie, w tych samych jednostkach czasu.', `wykorzystanie = ${fmtInt(MAP_RATE)} × ${fmtInt(MAP_S)} / ${MIN_S} = ${fmtNum(MAP_U, 2)}`, `czekanie = ${fmtInt(MAP_S)} × ${fmtNum(MAP_U, 2)} / (1 − ${fmtNum(MAP_U, 2)}) = ${fmtNum(MAP_W, 1)} s`],
  solution: [`wykorzystanie = ${fmtInt(MAP_RATE)} × ${fmtInt(MAP_S)} / ${MIN_S} = ${fmtNum(MAP_U, 2)}`, `średnie czekanie = czas obsługi × wykorzystanie / (1 − wykorzystanie) = ${fmtInt(MAP_S)} × ${fmtNum(MAP_U, 2)} / (1 − ${fmtNum(MAP_U, 2)}) = ${fmtNum(MAP_W, 1)} s`],
  explanation: `Przy wykorzystaniu ${fmtPct(MAP_U)} średnie czekanie to ${fmtNum(MAP_W, 1)} s.`,
  samples: { correct: fmtNum(MAP_W, 1), wrong: fmtNum(MAP_S * MAP_U, 1) },
};
const z2b: NumericTask = {
  kind: 'liczbowe', id: '14.24-z2b', title: 'Czekanie po wzroście ruchu', unit: 's',
  prompt: `Ruch rośnie o ${fmtPct(GROWTH)}: teraz ${fmtNum(MAP_RATE * (1 + GROWTH), 1)} żądania na minutę, czas obsługi bez zmian. **Ile wynosi teraz średnie czekanie?**`,
  answer: rnd(MAP_W2, 1), tolerance: 0.35, answerText: `${fmtNum(MAP_W2, 1)} s`,
  mistakes: [
    { value: rnd(MAP_W * (1 + GROWTH), 1), message: 'To poprzednie czekanie powiększone o te same procenty. Czekanie rośnie znacznie szybciej niż ruch.' },
    { value: rnd(MAP_S * MAP_U2, 2), tolerance: 0.1, message: 'Brakuje dzielenia przez (1 − wykorzystanie).' },
  ],
  hints: ['Policz nowe wykorzystanie i wstaw je do tego samego wzoru.', `wykorzystanie = ${fmtNum(MAP_RATE * (1 + GROWTH), 1)} × ${fmtInt(MAP_S)} / ${MIN_S} = ${fmtNum(MAP_U2, 2)}`, `czekanie = ${fmtInt(MAP_S)} × ${fmtNum(MAP_U2, 2)} / (1 − ${fmtNum(MAP_U2, 2)}) = ${fmtNum(MAP_W2, 1)} s`],
  solution: [`wykorzystanie = ${fmtNum(MAP_RATE * (1 + GROWTH), 1)} × ${fmtInt(MAP_S)} / ${MIN_S} = ${fmtNum(MAP_U2, 2)}`, `średnie czekanie = ${fmtInt(MAP_S)} × ${fmtNum(MAP_U2, 2)} / (1 − ${fmtNum(MAP_U2, 2)}) = ${fmtNum(MAP_W2, 1)} s`],
  explanation: `Ruch większy o ${fmtPct(GROWTH)} wydłuża czekanie o ${fmtPct(MAP_W2 / MAP_W - 1)}: z ${fmtNum(MAP_W, 1)} s do ${fmtNum(MAP_W2, 1)} s.`,
  samples: { correct: fmtNum(MAP_W2, 1), wrong: fmtNum(MAP_W * (1 + GROWTH), 1) },
};
const z2: CaseStudyTask = {
  kind: 'studium', id: '14.24-z2', title: 'Serwer wczytywania map',
  prompt: 'Jeden serwer, jedna kolejka: czekanie przed wzrostem ruchu i po nim.',
  intro: `Jeden serwer wczytywania map obsługuje jedno żądanie naraz. Średni czas wczytania mapy to ${fmtInt(MAP_S)} s, a żądań przychodzi ${fmtInt(MAP_RATE)} na minutę.`,
  hints: ['Najpierw wykorzystanie.', 'Dla jednego serwera: czekanie = czas obsługi × wykorzystanie / (1 − wykorzystanie).', 'Rozwiąż dwa etapy po kolei.'],
  explanation: `Czekanie rośnie z ${fmtNum(MAP_W, 1)} s do ${fmtNum(MAP_W2, 1)} s, czyli o ${fmtPct(MAP_W2 / MAP_W - 1)}, choć ruch rośnie tylko o ${fmtPct(GROWTH)}.`,
  stages: [z2a, z2b],
};

// ───────────── zadanie 3: predykcja ─────────────
const U_A = WALL_U[1], U_B = WALL_U[2], RATIO = wallWaitS(U_B) / wallWaitS(U_A);
const z3Demo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view: () => ({
    camera: CAM, caption: 'Jeden serwer wejścia: kropki stoją przy dwóch wykorzystaniach z zadania.',
    actors: curveActors(BOX_SMALL, { five: false, dots: [{ key: 'przed', u: U_A, below: true }, { key: 'po', u: U_B }] }),
  }),
  intro: 'Kropki pokazują oba wykorzystania na krzywej jednego serwera wejścia.',
};
const z3: PredictTask = {
  kind: 'predykcja', id: '14.24-z3', title: `Od ${fmtPct(U_A)} do ${fmtPct(U_B)}`,
  prompt: `Jeden serwer wejścia pracuje przy wykorzystaniu ${fmtPct(U_A)}. Ruch rośnie tak, że wykorzystanie wynosi ${fmtPct(U_B)}. **Ile razy wydłuży się średnie czekanie?**`,
  input: { type: 'number', min: 1, max: 20, step: 0.1, format: (v) => krotnie(v, 1) },
  hints: [
    'Czekanie jest proporcjonalne do ilorazu wykorzystanie / (1 − wykorzystanie).',
    `${fmtNum(U_A, 2)} / ${fmtNum(1 - U_A, 2)} = ${fmtNum(U_A / (1 - U_A))}, a ${fmtNum(U_B, 2)} / ${fmtNum(1 - U_B, 2)} = ${fmtNum(U_B / (1 - U_B))}`,
    `${fmtNum(U_B / (1 - U_B))} / ${fmtNum(U_A / (1 - U_A))} = ${fmtNum(RATIO, 1)}`,
  ],
  explanation: `Czekanie zależy od ilorazu wykorzystanie / (1 − wykorzystanie), a nie od samego wykorzystania. Dlatego pięć punktów procentowych blisko ściany daje ${krotnie(RATIO, 1)} dłuższe czekanie.`,
  demo: z3Demo,
  reveal: (answer) => {
    const g = Number(answer), d = Math.abs(g - RATIO), naive = U_B / U_A;
    const verdict = d <= 0.1 ? 'trafione' : Math.abs(g - naive) < 0.3 || d > 0.6 ? 'daleko' : 'blisko';
    return {
      truthText: `${fmtSec(wallWaitS(U_B))} s / ${fmtSec(wallWaitS(U_A))} s = ${krotnie(RATIO, 1)}`, verdict,
      comment: verdict === 'trafione' ? `Dobrze: czekanie rośnie ${krotnie(RATIO, 1)}, choć wykorzystanie tylko o ${fmtInt((U_B - U_A) * 100)} punktów procentowych.`
        : Math.abs(g - naive) < 0.3 ? `To stosunek ${fmtInt(U_B * 100)} / ${fmtInt(U_A * 100)}: wykorzystanie wzrosło o ${fmtInt((U_B - U_A) * 100)} punktów. Ale czekanie zależy od ilorazu wykorzystanie / (1 − wykorzystanie), a ten iloraz skacze z ${fmtNum(U_A / (1 - U_A))} na ${fmtNum(U_B / (1 - U_B))}.`
          : `Policz iloraz wykorzystanie / (1 − wykorzystanie) w obu przypadkach: ${fmtNum(U_A / (1 - U_A))} i ${fmtNum(U_B / (1 - U_B))}.`,
    };
  },
  samples: { correct: rnd(RATIO, 1), wrong: rnd(U_B / U_A, 2) },
};

// ───────────── zadanie 4: znajdź błąd ─────────────
const U85 = 0.85, A85 = qcalc(U85 * C6 * SERVICE_RATE, C6), U6 = ARRIVAL / (C6 * SERVICE_RATE);
const z4: FindErrorTask = {
  kind: 'znajdz-blad', id: '14.24-z4', title: 'Plan zespołu',
  prompt: 'Zespół opisał plan liczby serwerów wejścia. Wskaż błędne fragmenty.',
  context: `Szczyt: średnio ${fmtInt(ARRIVAL)} graczy na minutę, jedno wejście trwa średnio ${fmtInt(SERVICE_S)} s.`,
  segments: [
    { id: 's1', text: `Średni napływ w szczycie to ${fmtInt(ARRIVAL)} na minutę, obsługa trwa ${fmtInt(SERVICE_S)} s, więc zajęte są średnio ${fmtInt(LOAD)} serwery.`, isError: false, why: `Dobrze: obciążenie = ${fmtInt(ARRIVAL)} × ${fmtNum(SERVICE_S / 60, 1)} = ${fmtNum(LOAD)}, czyli tyle serwerów pracuje średnio naraz.` },
    { id: 's2', text: `Kupujemy ${fmtCount(FEW, 'serwer', 'serwery', 'serwerów')}: średnio wystarczą.`, isError: true, why: `Błąd: wykorzystanie wynosi ${fmtPct(LOAD / FEW)}, więc kolejka rośnie bez końca. Średnio „zajęte” nie znaczy „wystarczy”.` },
    { id: 's3', text: `Liczbę serwerów dobieramy na średnie tempo z ostatnich ${fmtCount(HISTORY_DAYS / 7, 'tygodnia', 'tygodni', 'tygodni')}.`, isError: true, why: `Błąd: szczyty się różnią. Serwery dobrane na średnie tempo łamią cel w około ${fmtPct(breakShareTruth(serversFor(ARRIVAL)))} godzin. Tempo projektowe bierze się z wysokiego percentyla (na przykład ${PERCENT}.) albo z górnego końca prognozy.` },
    { id: 's4', text: `Cel: co najwyżej ${fmtPct(SHARE)} graczy czeka dłużej niż ${fmtInt(LIMIT_S)} s. Sprawdzamy to kalkulatorem Erlanga i symulacją.`, isError: false, why: 'Dobrze: kalkulator daje wynik długiego biegu, a symulacja pokazuje, jak to wygląda w jednej serii graczy.' },
    { id: 's5', text: `Wykorzystanie ${fmtPct(U6)} przy ${serversAt(C6)} to marnotrawstwo, zejdźmy do ${fmtPct(U85)}.`, isError: true, why: `Błąd: ${fmtPct(U85)} przy ${serversAt(C6)} to napływ ${fmtInt(A85.lam)} na minutę: szansa czekania ${fmtFixed(A85.waitProb, 4)}, a dłużej niż ${fmtInt(LIMIT_S)} s czeka ${fmtShare(A85.pLong)} graczy, czyli ponad cel. Krzywa ściany rośnie szybko już od ${fmtPct(WALL_U[0])}.` },
  ],
  correctReasoning: `Obciążenie ${fmtNum(LOAD)} to średnia liczba pracujących serwerów, a nie liczba, która wystarcza. Serwery dobieramy na tempo projektowe z percentyla historii, sprawdzamy cel kalkulatorem i symulacją, a wolny czas serwerów traktujemy jako cenę krótkiej kolejki.`,
  hints: ['W planie jest więcej niż jeden błąd.', 'Jeden z błędów to zakup dokładnie tylu serwerów, ile wynosi obciążenie.', 'Pozostałe dwa: dobór na średnie tempo oraz zejście z zapasu.'],
  explanation: 'Błędne są s2 (obciążenie jako liczba serwerów), s3 (dobór na średnie tempo) i s5 (wykorzystanie blisko ściany).',
  samples: { correct: ['s2', 's3', 's5'], wrong: ['s2', 's3'] },
};

export const tasks: Task[] = [z1, z2, z3, z4];
