/**
 * Lekcja 4.3 — pięć zadań ze specyfikacji:
 *   1 liczbowe (główne zadanie planu: pięć kroków „razy 5 plus 3 na zegarze 16” od 1), 2 liczbowe (licznik 9:00–9:02),
 *   3 predykcja na scenie (krok 10 na zegarze 16), 4 wybór wielokrotny (które kroki obchodzą zegar),
 *   5 znajdź błąd (strefa czasowa i `MOD` w BigQuery).
 * Klucze liczone tymi samymi funkcjami co lekcja (model.ts), nic nie jest przepisane ręcznie.
 */
import { fmtCount, fmtInt, fmtList } from '../../engine/format';
import type { Demo, LiveFormula, SceneSpec, Task } from '../../engine/types';
import { CLOCK, DAY, TASK_CHOICES, TASK_COUNTER, TASK_RECIPE, TASK_STRIDE, TASK_TZ, WORD, clockDiff, fmtClockTime, gcd, lapsOf, mod, strideWalk, truncMod, visitedCount, walk } from './model';
import { CAM_TASK, dialActors, label, miejsc, walkArcs, walkKinds, type DialGeo } from './scene';

const n = fmtInt;
/** Liczba w kodzie: bez spacji w tysiącach, zwykły minus. */
const c = (v: number): string => String(v);
const TASK_GEO: DialGeo = { c: [0, -0.6], R: 4.5, block: 0.95 };
const TITLE_Y = 7.4;

// ───────────────────────────── zadanie 1: pięć kroków przepisu ─────────────────────────────

const R1 = TASK_RECIPE;
const R1_PATH = walk(R1.start, R1.a, R1.c, CLOCK, R1.steps + 1);
export const Z1_ANSWER = R1_PATH[R1.steps];
const r1Raw = (k: number): number => R1.a * R1_PATH[k - 1] + R1.c;
const r1Line = (k: number): string => {
  const raw = r1Raw(k);
  const laps = lapsOf(raw, CLOCK);
  const wrap = laps === 0 ? `${n(raw)} — mniej niż ${n(CLOCK)}, nic nie zawijamy` : `${n(raw)}, a ${n(raw)} − ${n(laps * CLOCK)} = ${n(R1_PATH[k])}`;
  return `krok ${n(k)}: ${n(R1.a)} × ${n(R1_PATH[k - 1])} + ${n(R1.c)} = ${wrap}`;
};
const r1Rule = `nowy stan = (${n(R1.a)} × stan + ${n(R1.c)}) modulo ${n(CLOCK)}`;

const startDemo: Demo<Record<string, never>> = {
  params: [],
  init: () => ({}),
  view(): SceneSpec {
    return {
      camera: CAM_TASK,
      actors: [
        ...dialActors({ m: CLOCK, kind: (p) => (p === R1.start ? 'biezacy' : 'pusty'), hand: R1.start, arcs: [] }, TASK_GEO),
        { kind: 'labels', id: 'podpisy', items: [label('tytul', [0, TITLE_Y, 0.3], `zegar ${n(CLOCK)}, start w ${n(R1.start)}`, { style: 'title', keepLit: true })] },
      ],
      caption: `Tarcza ${n(CLOCK)} miejsc; wskazówka stoi na starcie. Kolejne stany policz sam.`,
    };
  },
};

// ───────────────────────────── zadanie 2: licznik ─────────────────────────────

const C2 = TASK_COUNTER;
export const Z2_ANSWER = clockDiff(C2.start, C2.end, WORD);
const C2_RAW = C2.end - C2.start;
const C2_LEFT = WORD - C2.start;
const C2_SECONDS = (C2.endMin - C2.startMin) * 60;

// ───────────────────────────── zadanie 3: krok 10 ─────────────────────────────

const Z3_PATH = strideWalk(TASK_STRIDE, CLOCK);
export const Z3_ANSWER = visitedCount(TASK_STRIDE, CLOCK);
const Z3_G = gcd(TASK_STRIDE, CLOCK);

const strideDemo: Demo<{ path: number[] }> = {
  params: [],
  init: () => ({ path: Z3_PATH }),
  view(s): SceneSpec {
    return {
      camera: CAM_TASK,
      actors: [
        ...dialActors({ m: CLOCK, kind: walkKinds(s.path, CLOCK), hand: 0, arcs: walkArcs(s.path, 1) }, TASK_GEO),
        { kind: 'labels', id: 'podpisy', items: [label('tytul', [0, TITLE_Y, 0.3], `skoki co ${n(TASK_STRIDE)} od 0: ${s.path.map(n).join(' → ')}`, { style: 'title', keepLit: true })] },
      ],
      caption: 'Niebieskie klocki: odwiedzone miejsca. Pomarańczowy: 0, do którego wskazówka wraca. Wygaszone: miejsca, w które nigdy nie trafia.',
    };
  },
  formulas(s): LiveFormula[] {
    const k = new Set(s.path).size;
    return [
      {
        result: { label: 'liczba odwiedzonych miejsc', value: k, text: n(k), tag: 'odwiedzony' },
        expr: [{ label: 'zegar', value: CLOCK, text: n(CLOCK) }, '/', { label: `NWD(${n(TASK_STRIDE)}, ${n(CLOCK)})`, value: Z3_G, text: n(Z3_G) }],
      },
    ];
  },
};

// ───────────────────────────── zadanie 4: które kroki obchodzą zegar ─────────────────────────────

function choiceWhy(k: number): string {
  const g = gcd(k, CLOCK);
  const v = visitedCount(k, CLOCK);
  if (g === 1) {
    const back = k === CLOCK - 1 ? ` Krok ${n(k)} to po prostu krok o jedno miejsce wstecz: ${n(0)} → ${n(k)} → ${n(mod(2 * k, CLOCK))} → …` : '';
    return `Tak: NWD(${n(k)}, ${n(CLOCK)}) = 1, więc ${n(CLOCK)} / 1 = ${miejsc(CLOCK)}.${back}`;
  }
  const lure = CLOCK % k !== 0 ? `${n(k)} nie dzieli ${n(CLOCK)} bez reszty, więc wydaje się, że wskazówka „nie trafi w rytm” i obejdzie wszystko` : `${n(k)} jest duży`;
  return `Kusi, bo ${lure}. Ale liczy się wspólny dzielnik: NWD(${n(k)}, ${n(CLOCK)}) = ${n(g)}, więc ${n(CLOCK)} / ${n(g)} = ${n(v)} — tylko ${miejsc(v)}.`;
}

export const Z4_CORRECT = TASK_CHOICES.filter((k) => gcd(k, CLOCK) === 1).map((k) => `k${k}`);

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const TZ5 = TASK_TZ;
/** Zadanie 5: ta sama liczba 60 to tu minuta LOKALNA z raportu (UTC+2), a nie minuta UTC. */
const TZ5_LOCAL = TZ5.utcMin;
const TZ5_RAW = TZ5_LOCAL - TZ5.offset;
const TZ5_PY = mod(TZ5_RAW, DAY.minutes);

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '4.3-z1',
    title: 'Pięć kroków na zegarze',
    prompt: `Policz pięć kroków przepisu \`${r1Rule}\`, zaczynając od stanu ${n(R1.start)}.\n\n**Jaki jest stan po piątym kroku?**`,
    answer: Z1_ANSWER,
    tolerance: 0,
    answerText: n(Z1_ANSWER),
    mistakes: [
      { value: r1Raw(R1.steps), message: `Rachunek ostatniego kroku jest dobry, ale zabrakło zawinięcia: stan musi być liczbą od 0 do ${n(CLOCK - 1)}, więc odejmij pełne obiegi zegara.` },
      { value: R1_PATH[R1.steps - 1], message: 'To stan po czwartym kroku. Zrób jeszcze jeden krok tym samym przepisem.' },
      { value: R1_PATH[R1.steps + 1], message: `To stan po szóstym kroku — o jeden krok za daleko. Start (${n(R1.start)}) to stan przed pierwszym krokiem: po pięciu krokach przepisu się zatrzymaj.` },
    ],
    solution: [`Przepis: ${r1Rule}. Startujemy ze stanu ${n(R1.start)}.`, ...Array.from({ length: R1.steps }, (_, i) => r1Line(i + 1)), `Stan po piątym kroku: ${n(Z1_ANSWER)}.`],
    hints: [
      `Każdy krok: pomnóż stan przez ${n(R1.a)}, dodaj ${n(R1.c)}, odejmij ${n(CLOCK)} tyle razy, ile się da. Następny krok liczysz z tego, co zostało.`,
      `Pierwsze trzy stany: ${R1_PATH.slice(1, 4).map(n).join(', ')}. Zostały dwa kroki.`,
      `${Array.from({ length: R1.steps }, (_, i) => r1Line(i + 1)).join('; ')}. Odpowiedź: ${n(Z1_ANSWER)}.`,
    ],
    explanation: `Ciąg ${R1_PATH.slice(0, R1.steps + 1).map(n).join(' → ')}. Zawijamy po każdym kroku, dzięki czemu liczby nie rosną — reszta z iloczynu nie zależy od tego, kiedy zawijamy. Przepisy tej budowy — mnożnik, przyrost i zegar — rozbierze lekcja 4.4.`,
    demo: startDemo,
    samples: { correct: n(Z1_ANSWER), wrong: n(r1Raw(R1.steps)) },
  },
  {
    kind: 'liczbowe',
    id: '4.3-z2',
    title: 'Licznik po przekręceniu',
    prompt: `Licznik klatek jest 32-bitowy (od 0 do ${n(WORD - 1)}). O ${fmtClockTime(C2.startMin)} pokazywał ${n(C2.start)}, o ${fmtClockTime(C2.endMin)} — ${n(C2.end)}.\n\n**Ile klatek minęło?**`,
    answer: Z2_ANSWER,
    tolerance: 0,
    answerText: n(Z2_ANSWER),
    unit: 'klatek',
    mistakes: [
      { value: C2_RAW, message: 'To sama różnica odczytów. Wynik ujemny znaczy, że licznik przeszedł przez zero — trzeba go jeszcze zawinąć na zegarze licznika.' },
      { value: -C2_RAW, message: 'To wartość bezwzględna różnicy: odległość „wstecz” prawie przez cały zegar. Licznik szedł do przodu i przeszedł przez zero.' },
      { value: C2.end, message: 'To sam odczyt końcowy. Licznik nie zaczął od zera — przed przekręceniem też naliczył klatki.' },
    ],
    solution: [
      'Różnica na zegarze = (koniec − start) modulo zegar licznika.',
      `${n(C2.end)} − ${n(C2.start)} = ${n(C2_RAW)}; wynik ujemny, więc dodajemy jeden obieg: ${n(C2_RAW)} + ${n(WORD)} = ${n(Z2_ANSWER)}.`,
      `Inaczej: do przekręcenia brakowało ${n(WORD)} − ${n(C2.start)} = ${n(C2_LEFT)} klatek, po nim naliczyło się ${n(C2.end)}: ${n(C2_LEFT)} + ${n(C2.end)} = ${n(Z2_ANSWER)}.`,
    ],
    hints: [
      `Różnicę liczników licz na zegarze ${n(WORD)}, a nie na zwykłej osi liczb.`,
      `Do przekręcenia brakowało ${n(WORD)} − ${n(C2.start)} = ${n(C2_LEFT)} klatek.`,
      `${n(C2_LEFT)} + ${n(C2.end)} = ${n(Z2_ANSWER)}. Tyle samo daje ${n(C2_RAW)} + ${n(WORD)} = ${n(Z2_ANSWER)}.`,
    ],
    explanation: `Minęło ${klatek(Z2_ANSWER)} w ciągu ${n(C2_SECONDS)} sekund, czyli ${n(Z2_ANSWER)} / ${n(C2_SECONDS)} = ${n(Z2_ANSWER / C2_SECONDS)} klatek na sekundę — zwykła płynna gra, a nie restart.`,
    samples: { correct: n(Z2_ANSWER), wrong: n(C2.end) },
  },
  {
    kind: 'predykcja',
    id: '4.3-z3',
    title: `Krok ${n(TASK_STRIDE)} na zegarze ${n(CLOCK)}`,
    prompt: `Wskazówka startuje w 0 i skacze co ${n(TASK_STRIDE)} na zegarze ${n(CLOCK)}.\n\n**Ile różnych miejsc odwiedzi, zanim wróci do 0?** Wliczamy samo 0.`,
    input: { type: 'number', min: 1, max: CLOCK, step: 1, format: (v) => miejsc(v) },
    demo: strideDemo,
    hints: [
      'Zapisz kilka pierwszych miejsc i zawijaj. Czy trafiasz kiedyś w miejsce nieparzyste?',
      `Zarówno ${n(TASK_STRIDE)}, jak i ${n(CLOCK)} dzielą się przez ${n(Z3_G)}. Policz NWD i użyj reguły z lekcji.`,
      `Liczba odwiedzonych miejsc = ${n(CLOCK)} / NWD(${n(TASK_STRIDE)}, ${n(CLOCK)}) = ${n(CLOCK)} / ${n(Z3_G)} = ${n(Z3_ANSWER)}.`,
    ],
    explanation: `${n(TASK_STRIDE)} i ${n(CLOCK)} dzielą się przez ${n(Z3_G)}, więc wskazówka trafia tylko w miejsca parzyste: ${Z3_PATH.slice(0, -1).map(n).join(', ')}. To ${miejsc(Z3_ANSWER)}.`,
    reveal(answer, state) {
      const k = new Set((state as { path: number[] }).path).size;
      const a = Math.round(Number(answer));
      const truth = miejsc(k);
      const why = `${n(TASK_STRIDE)} i ${n(CLOCK)} dzielą się przez ${n(Z3_G)}, więc wskazówka trafia tylko w miejsca parzyste: ${n(CLOCK)} / ${n(Z3_G)} = ${n(k)}.`;
      if (a === k) return { truthText: truth, verdict: 'trafione', comment: `Tak. ${why}` };
      if (Math.abs(a - k) <= 1) return { truthText: truth, verdict: 'blisko', comment: `Blisko. ${why}` };
      if (a === CLOCK) return { truthText: truth, verdict: 'daleko', comment: `Kusi, bo ${n(TASK_STRIDE)} nie dzieli ${n(CLOCK)}. Ale ${why}` };
      return { truthText: truth, verdict: 'daleko', comment: why };
    },
    samples: { correct: Z3_ANSWER, wrong: CLOCK },
  },
  {
    kind: 'wybor',
    id: '4.3-z4',
    title: 'Które kroki obchodzą zegar',
    prompt: `Wskazówka startuje w 0 i skacze o stałą liczbę miejsc na zegarze ${n(CLOCK)}.\n\n**Przy których krokach odwiedzi wszystkie ${miejsc(CLOCK)}?** Zaznacz wszystkie.`,
    multiple: true,
    options: TASK_CHOICES.map((k) => ({ id: `k${k}`, text: `co ${n(k)}`, correct: gcd(k, CLOCK) === 1, why: choiceWhy(k) })),
    hints: [
      'Nie liczy się, czy krok dzieli zegar, tylko czy krok i zegar mają wspólny dzielnik większy niż 1.',
      `Zegar ${n(CLOCK)} dzieli się tylko przez potęgi dwójki. Krok parzysty ma z nim wspólny dzielnik co najmniej 2.`,
      `NWD z ${n(CLOCK)}: ${TASK_CHOICES.map((k) => `${n(k)} → ${n(gcd(k, CLOCK))}`).join(', ')}. Cały zegar obchodzą kroki z NWD = 1: ${fmtList(TASK_CHOICES.filter((k) => gcd(k, CLOCK) === 1).map(n))}.`,
    ],
    explanation: `Liczba odwiedzonych miejsc = zegar / NWD(krok, zegar). Przy zegarze ${n(CLOCK)} wszystkie miejsca obchodzi każdy krok nieparzysty, a krok parzysty — nigdy.`,
    samples: { correct: Z4_CORRECT, wrong: [...Z4_CORRECT, 'k6'] },
  },
  {
    kind: 'znajdz-blad',
    id: '4.3-z5',
    title: 'Godziny raportu z powrotem na UTC',
    prompt: '**Zaznacz każdy fragment, w którym rozumowanie się psuje.**',
    context: `Raport podaje czas lokalny UTC+${n(TZ5.offset / 60)}, czyli minuta lokalna = minuta UTC + ${n(TZ5.offset)}. Jedno zdarzenie ma w raporcie godzinę ${fmtClockTime(TZ5_LOCAL)} czasu lokalnego (minuta ${n(TZ5_LOCAL)}). Analityk przelicza godziny raportu z powrotem na UTC, odejmując ${n(TZ5.offset)}.`,
    segments: [
      { id: 's1', text: `W Pythonie \`(${c(TZ5_LOCAL)} - ${c(TZ5.offset)}) % ${c(DAY.minutes)}\` daje ${n(TZ5_PY)}, czyli ${fmtClockTime(TZ5_PY)} UTC poprzedniego dnia.`, isError: false, why: `Dobrze: Python daje resztę z zakresu od 0 do ${n(DAY.minutes - 1)}, więc ${n(TZ5_RAW)} zawija się na ${n(TZ5_PY)}.` },
      { id: 's2', text: `W BigQuery \`MOD(${c(TZ5_LOCAL)} - ${c(TZ5.offset)}, ${c(DAY.minutes)})\` da to samo.`, isError: true, why: `\`MOD\` w BigQuery zachowuje znak dzielonej liczby: wynik to ${n(truncMod(TZ5_RAW, DAY.minutes))}, a nie ${n(TZ5_PY)}.` },
      { id: 's3', text: 'Zdarzenia z ujemną minutą to błąd zegara klienta — odrzucamy je.', isError: true, why: `Ujemna minuta to skutek wzoru, nie danych. Odrzucenie wycina wszystkie zdarzenia sprzed ${fmtClockTime(TZ5.offset)} czasu lokalnego.` },
    ],
    correctReasoning: `W BigQuery reszta zachowuje znak, więc trzeba dodać zegar i wziąć resztę drugi raz: \`MOD(MOD(minuta - ${c(TZ5.offset)}, ${c(DAY.minutes)}) + ${c(DAY.minutes)}, ${c(DAY.minutes)})\`. Wtedy zdarzenie z lokalnej minuty ${n(TZ5_LOCAL)} wypada w minucie ${n(TZ5_PY)} UTC (${fmtClockTime(TZ5_PY)}) poprzedniego dnia — tak jak w Pythonie — i żadnego wiersza nie trzeba odrzucać.`,
    hints: [
      'Przy każdym fragmencie zapytaj: czy ta sama reszta wychodzi w każdym języku?',
      'Python i BigQuery różnią się dla liczby ujemnej. Sprawdź, skąd biorą się ujemne minuty, zanim je odrzucisz.',
      `Błędne są fragmenty drugi i trzeci. Drugi: \`MOD(${c(TZ5_RAW)}, ${c(DAY.minutes)})\` daje w BigQuery ${n(truncMod(TZ5_RAW, DAY.minutes))}. Trzeci: ujemne minuty to skutek wzoru, a odrzucenie wycina zdarzenia sprzed ${fmtClockTime(TZ5.offset)}. Pierwszy jest dobry.`,
    ],
    explanation: 'Reszta z liczby ujemnej zależy od języka. Bezpieczny wzór — dodaj zegar i weź resztę jeszcze raz — daje ten sam wynik w Pythonie, BigQuery i JavaScripcie.',
    samples: { correct: ['s2', 's3'], wrong: ['s2'] },
  },
];

function klatek(v: number): string {
  return fmtCount(v, 'klatkę', 'klatki', 'klatek');
}
