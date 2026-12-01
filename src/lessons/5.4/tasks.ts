/**
 * Lekcja 5.4 — pięć zadań ze specyfikacji: 1 manipulacja (każda zapisana klatka to skok), 2 predykcja
 * (krok 45, najgorszy start), 3 wybór (krok bezpieczny dla dwóch rytmów), 4 liczbowe (co 8. sesja, serwer C),
 * 5 znajdź błąd. Klucze liczone z tych samych stałych i funkcji co kroki (model.ts, gcd z src/stats).
 */
import { fmtCountCase, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Task } from '../../engine/types';
import {
  BAD_SERVER,
  BASE_MS,
  DEFAULT_LOG,
  K_SLIDER,
  N_FRAMES,
  PERIOD,
  SERVERS,
  SERVER_CRASH,
  SERVER_TRUTH,
  SPIKE_MS,
  STARTS_AXIS,
  STREAM_TASK,
  TRUE_CLEAN,
  Z2_K,
  Z3,
  Z4_K,
  Z5_K,
  Z5_BUDGET_MS,
  allStarts,
  cleanMean,
  combCounts,
  drawNoise,
  expectedCrashShare,
  frameValues,
  gcd,
  hitShare,
  meanOf,
  serverOf,
  shown,
  worstStarts,
  type StartResult,
} from './model';
import { CAM_TASK, TASK, msF, skokow, stage } from './scene';

const noiseOf = (env: Env): Float64Array => drawNoise(env.rng(STREAM_TASK));

// ───────────────────────────── zadanie 1: manipulacja ─────────────────────────────

interface Z1State {
  k: number;
  start: number;
  values: Float64Array;
}

const Z1_MAX = 60;
const z1Demo: Demo<Z1State> = {
  params: [
    { id: 'krok', label: 'Krok', kind: 'slider', default: 7, min: K_SLIDER.min, max: Z1_MAX, step: 1, format: (v) => `co ${fmtInt(v)}. klatka` },
    { id: 'start', label: 'Start', help: 'Numer pierwszej zapisanej klatki: od 1 do kroku.', kind: 'slider', default: 1, min: 1, max: Z1_MAX, step: 1, format: (v) => `klatka ${fmtInt(v)}` },
  ],
  init(env) {
    return { k: Math.round(Number(env.params.krok ?? 7)), start: Math.round(Number(env.params.start ?? 1)), values: frameValues(noiseOf(env), DEFAULT_LOG) };
  },
  view(s) {
    const valid = s.start <= s.k;
    const c = combCounts(s.k, s.start, PERIOD);
    return stage(
      {
        values: s.values,
        from: 1,
        k: s.k,
        start: valid ? s.start : null,
        starts: { results: null, k: s.k, count: 0, current: valid ? s.start : null, domain: STARTS_AXIS },
        truth: meanOf(s.values),
        title: `Czas klatki (ms), zapis co ${fmtInt(s.k)}. od klatki ${fmtInt(s.start)}`,
        startsTitle: `Możliwe starty przy kroku ${fmtInt(s.k)}`,
        read: valid ? `skoki w próbie: ${fmtInt(c.spikes)} z ${fmtInt(c.size)}` : 'start większy niż krok',
        caption: 'Pomarańczowe słupki i znaczniki nad wykresem = klatki zapisane. Wysokie słupki to skoki doczytu.',
        camera: CAM_TASK,
      },
      TASK,
    );
  },
};

const task1: Task = {
  kind: 'manipulacja',
  id: '5.4-z1-same-skoki',
  title: 'Każda zapisana klatka to skok',
  prompt: 'Ustaw krok i start tak, żeby **każda** zapisana klatka była skokiem doczytu. Status pod sceną mówi, ile zapisanych klatek to skoki.',
  demo: z1Demo,
  check(state) {
    const s = state as Z1State;
    if (s.start > s.k) return { ok: false, status: `Start ${fmtInt(s.start)} jest większy niż krok ${fmtInt(s.k)}. Start wybiera się od 1 do kroku.` };
    const c = combCounts(s.k, s.start, PERIOD);
    const ok = c.size > 0 && c.spikes === c.size;
    return { ok, status: `Skoków w próbie: ${fmtInt(c.spikes)} z ${fmtInt(c.size)}.${ok ? ' Każda zapisana klatka to skok.' : ''}` };
  },
  hints: [
    `Skoki są co ${fmtInt(PERIOD)} klatek. Jaki krok trafia za każdym razem w to samo miejsce rytmu?`,
    `Krok ${fmtInt(PERIOD)} (albo jego wielokrotność, jeśli zmieści się na suwaku). Teraz start musi wypaść na pierwszym skoku.`,
    `Krok ${fmtInt(PERIOD)}, start ${fmtInt(PERIOD)}: zapisujesz klatki ${fmtInt(PERIOD)}, ${fmtInt(2 * PERIOD)}, ${fmtInt(3 * PERIOD)}… — same skoki, ${skokow(N_FRAMES / PERIOD)} z ${fmtInt(N_FRAMES / PERIOD)}. Działa też krok ${fmtInt(2 * PERIOD)} ze startem ${fmtInt(PERIOD)} albo ${fmtInt(2 * PERIOD)}.`,
  ],
  explanation: `Warunek: krok jest wielokrotnością ${fmtInt(PERIOD)} i start też. Takie ustawienie daje bez szumu ${msF(BASE_MS + SPIKE_MS, 1)} zamiast ${msF(TRUE_CLEAN, 1)} — przesunięcie o ${msF(BASE_MS + SPIKE_MS - TRUE_CLEAN, 1)} przy próbie ${fmtInt(N_FRAMES / PERIOD)} klatek. Duża próba nie chroni przed rytmem zgodnym z krokiem.`,
  samples: { correct: { krok: PERIOD, start: PERIOD }, wrong: { krok: PERIOD, start: 1 } },
};

// ───────────────────────────── zadanie 2: predykcja ─────────────────────────────

interface Z2State {
  values: Float64Array;
  results: StartResult[];
}

const Z2_G = gcd(Z2_K, PERIOD);
const Z2_SHARE = hitShare(Z2_K, PERIOD);
const Z2_ANSWER = cleanMean(Z2_SHARE);

const z2Demo: Demo<Z2State> = {
  params: [],
  init(env) {
    const noise = noiseOf(env);
    return { values: frameValues(noise, DEFAULT_LOG), results: allStarts(noise, Z2_K, DEFAULT_LOG) };
  },
  view(s) {
    const w = worstStarts(s.results);
    return stage(
      {
        values: s.values,
        from: 1,
        k: Z2_K,
        start: w.starts[0],
        starts: { results: s.results, k: Z2_K, count: Z2_K, current: w.starts[0], domain: STARTS_AXIS },
        truth: meanOf(s.values),
        title: `Czas klatki (ms), zapis co ${fmtInt(Z2_K)}. od klatki ${fmtInt(w.starts[0])}`,
        startsTitle: `Średnia (ms) przy każdym starcie (krok ${fmtInt(Z2_K)})`,
        read: `najgorsze starty: ${fmtList(w.starts.map(fmtInt))}`,
        caption: 'Grzebień stoi na najgorszym starcie: co druga zapisana klatka to skok.',
        camera: CAM_TASK,
      },
      TASK,
    );
  },
  formulas(): LiveFormula[] {
    const share = shown(Z2_SHARE, 3);
    return [
      {
        result: { label: 'udział skoków w najgorszym starcie', value: share, text: fmtNum(share, 3) },
        expr: [{ label: `największy wspólny dzielnik ${fmtInt(Z2_K)} i ${fmtInt(PERIOD)}`, value: Z2_G, text: fmtInt(Z2_G) }, '/', { label: 'okres rytmu', value: PERIOD, text: fmtInt(PERIOD) }],
      },
      {
        result: { label: 'średnia najgorszego startu bez szumu (ms)', value: shown(cleanMean(share), 2), text: fmtNum(cleanMean(share), 2) },
        expr: [{ label: 'tło', value: BASE_MS, text: fmtInt(BASE_MS) }, '+', { label: 'skok', value: SPIKE_MS, text: fmtInt(SPIKE_MS) }, '×', { label: 'udział skoków', value: share, text: fmtNum(share, 3) }],
      },
    ];
  },
};

const task2: Task = {
  kind: 'predykcja',
  id: '5.4-z2-krok-45',
  title: `Krok ${fmtInt(Z2_K)}, najgorszy start`,
  prompt: `Skoki doczytu (+${msF(SPIKE_MS, 0)}) są co ${fmtInt(PERIOD)} klatek, tło ${msF(BASE_MS, 0)}, szum pomijamy. Zapisujesz co ${fmtInt(Z2_K)}. klatkę, a start wypadł najgorzej, jak się dało. **Jaka będzie średnia zapisanych klatek?**`,
  input: { type: 'number', min: 10, max: 40, step: 0.1, unit: 'ms', format: (v) => msF(v, 1) },
  demo: z2Demo,
  hints: [
    `Wypisz kilka zapisanych klatek od startu ${fmtInt(PERIOD)}: co ${fmtInt(Z2_K)}. Które z nich są wielokrotnościami ${fmtInt(PERIOD)}?`,
    `Klatki ${fmtInt(PERIOD)}, ${fmtInt(PERIOD + Z2_K)}, ${fmtInt(PERIOD + 2 * Z2_K)}, ${fmtInt(PERIOD + 3 * Z2_K)}… Skokami są co druga. Ogólnie: udział skoków w próbie trafiającego startu = największy wspólny dzielnik kroku i okresu / okres rytmu.`,
    `Największy wspólny dzielnik ${fmtInt(Z2_K)} i ${fmtInt(PERIOD)} to ${fmtInt(Z2_G)}. Udział skoków = ${fmtInt(Z2_G)} / ${fmtInt(PERIOD)} = ${fmtNum(Z2_SHARE, 1)}. Średnia = ${fmtInt(BASE_MS)} + ${fmtInt(SPIKE_MS)} × ${fmtNum(Z2_SHARE, 1)} = ${fmtNum(Z2_ANSWER, 1)} ms.`,
  ],
  explanation: `Grzebień co ${fmtInt(Z2_K)} klatek odwiedza tylko ${fmtInt(PERIOD / Z2_G)} z ${fmtInt(PERIOD)} faz rytmu; przy najgorszym starcie jedna z nich to skok. Wynik ${msF(Z2_ANSWER, 1)} zamiast ${msF(TRUE_CLEAN, 1)}.`,
  reveal(answer) {
    const g = Number(answer);
    const truthText = `${msF(Z2_ANSWER, 1)} bez szumu (co druga zapisana klatka to skok)`;
    const miss = Math.abs(g - Z2_ANSWER);
    const verdict = miss <= 0.3 ? 'trafione' : miss <= 1.5 ? 'blisko' : 'daleko';
    let comment: string;
    if (verdict === 'trafione') comment = `Dobrze. Krok ${fmtInt(Z2_K)} i okres ${fmtInt(PERIOD)} mają wspólny dzielnik ${fmtInt(Z2_G)}, więc skokiem jest ${fmtInt(Z2_G)} / ${fmtInt(PERIOD)} zapisanych klatek.`;
    else if (Math.abs(g - (BASE_MS + SPIKE_MS)) <= 0.3) comment = `Tak byłoby, gdyby każda zapisana klatka trafiała w skok — ale ${fmtInt(Z2_K)} nie jest wielokrotnością ${fmtInt(PERIOD)}. Po klatce ${fmtInt(PERIOD)} przychodzi ${fmtInt(PERIOD + Z2_K)}, a to nie jest skok.`;
    else if (Math.abs(g - TRUE_CLEAN) <= 0.3) comment = `${msF(TRUE_CLEAN, 1)} to średnia całego logu. Pytanie było o najgorszy start, a tam skoków jest dużo więcej niż w logu.`;
    else comment = g > Z2_ANSWER ? 'Za dużo. Policz, która z kolejnych zapisanych klatek jest skokiem.' : `Za mało. Najgorszy start trafia w skoki częściej niż raz na ${fmtInt(PERIOD)} zapisanych klatek.`;
    return { truthText, verdict, comment };
  },
  samples: { correct: Z2_ANSWER, wrong: BASE_MS + SPIKE_MS },
};

// ───────────────────────────── zadanie 3: wybór ─────────────────────────────

const [P1, P2] = Z3.periods;
/** Rozkład na czynniki pierwsze (rosnąco). */
function factors(n: number): number[] {
  const out: number[] = [];
  for (let p = 2; n > 1; p++) while (n % p === 0) (out.push(p), (n /= p));
  return out;
}
const PRIMES = [...new Set([...factors(P1), ...factors(P2)])].sort((a, b) => a - b);
const safe = (k: number): boolean => gcd(k, P1) === 1 && gcd(k, P2) === 1;
const gcdText = (k: number): string => `największy wspólny dzielnik z ${fmtInt(P1)} to ${fmtInt(gcd(k, P1))}, z ${fmtInt(P2)} — ${fmtInt(gcd(k, P2))}`;
const phases = (k: number, p: number): string => `${fmtInt(p / gcd(k, p))} z ${fmtInt(p)}`;

function z3Why(k: number): string {
  if (safe(k)) return `Tak. ${gcdText(k).replace(/^n/, 'N')}: grzebień przechodzi przez wszystkie fazy obu rytmów.`;
  if (k % P1 === 0 && k % P2 === 0) return `Kusi, bo to okrągły, rzadki zapis. Ale ${fmtInt(k)} dzieli się przez ${fmtInt(P1)} i przez ${fmtInt(P2)}: grzebień trafia zawsze w tę samą fazę obu rytmów.`;
  if (k % P1 === 0 || k % P2 === 0) return `Kusi, bo to rzadki zapis i ${fmtInt(k)} nie wygląda groźnie. Ale ${gcdText(k)}: grzebień odwiedza tylko ${phases(k, P1)} faz pierwszego rytmu i ${phases(k, P2)} drugiego.`;
  return `Kusi, bo ${fmtInt(k)} nie dzieli ani ${fmtInt(P1)}, ani ${fmtInt(P2)}. Ale ${gcdText(k)}: grzebień odwiedza tylko ${phases(k, P1)} faz pierwszego rytmu i ${phases(k, P2)} drugiego.`;
}

const task3: Task = {
  kind: 'wybor',
  id: '5.4-z3-dwa-rytmy',
  title: 'Krok bezpieczny dla dwóch rytmów',
  prompt: `Silnik ma dwa rytmy: doczyt co ${fmtInt(P1)} klatek i synchronizację sieci co ${fmtInt(P2)} klatek. **Który krok zapisu jest bezpieczny dla obu naraz?** Zaznacz wszystkie pasujące.`,
  multiple: true,
  options: Z3.options.map((k) => ({ id: `k${k}`, text: `co ${fmtInt(k)}. klatka`, correct: safe(k), why: z3Why(k) })),
  hints: [
    'Bezpieczny krok nie może mieć wspólnego dzielnika większego niż 1 z żadnym z okresów.',
    `Rozłóż okresy na czynniki: ${fmtInt(P1)} = ${factors(P1).map(fmtInt).join(' × ')}, ${fmtInt(P2)} = ${factors(P2).map(fmtInt).join(' × ')}. Krok nie może dzielić się przez ${fmtList(PRIMES.map(fmtInt), 'ani')}.`,
    `Sprawdź opcje: ${Z3.options.map((k) => `${fmtInt(k)} — wspólne dzielniki ${fmtInt(gcd(k, P1))} i ${fmtInt(gcd(k, P2))}`).join('; ')}. Bezpieczne są te z dwiema jedynkami.`,
  ],
  explanation: `Bezpieczne: ${fmtList(Z3.options.filter(safe).map(fmtInt))} — nie mają wspólnego dzielnika większego niż 1 ani z ${fmtInt(P1)}, ani z ${fmtInt(P2)}. Wystarczy, że krok dzieli się przez ${fmtList(PRIMES.map(fmtInt), 'albo')}, i któryś rytm zaczyna zależeć od startu.`,
  samples: { correct: Z3.options.filter(safe).map((k) => `k${k}`), wrong: Z3.options.filter((k) => !safe(k)).slice(0, 1).map((k) => `k${k}`) },
};

// ───────────────────────────── zadanie 4: liczbowe ─────────────────────────────

const Z4_START = BAD_SERVER + 1;
const Z4_ANSWER = expectedCrashShare(Z4_K, Z4_START) * 100;
const GOOD = SERVER_CRASH[(BAD_SERVER + 1) % SERVERS.length];

const task4: Task = {
  kind: 'liczbowe',
  id: '5.4-z4-serwery',
  title: `Co ${fmtInt(Z4_K)}. sesja`,
  prompt: `Serwery logowania nadają numery sesji na zmianę: ${fmtList([...SERVERS])}, potem znowu ${SERVERS[0]}. Awarie: ${fmtList(SERVERS.filter((_, i) => i !== BAD_SERVER).map((x) => x))} po ${fmtPct(GOOD)}, ${SERVERS[BAD_SERVER]} — ${fmtPct(SERVER_CRASH[BAD_SERVER])}. Bierzesz co ${fmtInt(Z4_K)}. sesję, a start trafił w sesję z serwera ${SERVERS[BAD_SERVER]}. **Jaki odsetek awarii pokaże próba?**`,
  unit: '%',
  answer: Z4_ANSWER,
  tolerance: 0.5,
  answerText: fmtPct(Z4_ANSWER / 100),
  mistakes: [
    { value: SERVER_TRUTH * 100, tolerance: 0.3, message: 'To średnia wszystkich serwerów — tak wyszłoby w prostej próbie losowej. Sprawdź, z których serwerów pochodzą sesje w tej próbie.' },
    { value: GOOD * 100, tolerance: 0.3, message: `To odsetek pozostałych serwerów. Start trafił w serwer ${SERVERS[BAD_SERVER]} — z którego serwera są kolejne wybrane sesje?` },
  ],
  hints: [
    `Wypisz numery wybranych sesji, np. od startu ${fmtInt(Z4_START)}: ${fmtInt(Z4_START)}, ${fmtInt(Z4_START + Z4_K)}, ${fmtInt(Z4_START + 2 * Z4_K)}… Który serwer nadał każdy z nich?`,
    `Serwer zależy od reszty z dzielenia numeru przez ${fmtInt(SERVERS.length)}. Krok ${fmtInt(Z4_K)} dzieli się przez ${fmtInt(SERVERS.length)}, więc ta reszta się nie zmienia.`,
    `Sesje ${fmtInt(Z4_START)}, ${fmtInt(Z4_START + Z4_K)}, ${fmtInt(Z4_START + 2 * Z4_K)}… mają serwery ${[0, 1, 2].map((j) => SERVERS[serverOf(Z4_START + j * Z4_K)]).join(', ')}… — zawsze ${SERVERS[BAD_SERVER]}. Cała próba pochodzi z serwera ${SERVERS[BAD_SERVER]}, więc odsetek awarii to ${fmtPct(SERVER_CRASH[BAD_SERVER])}.`,
  ],
  solution: [
    `Serwer sesji = reszta z dzielenia (numer − 1) przez ${fmtInt(SERVERS.length)}. Krok ${fmtInt(Z4_K)} = ${fmtInt(Z4_K / SERVERS.length)} × ${fmtInt(SERVERS.length)}, więc dodanie kroku nie zmienia reszty.`,
    `Każda wybrana sesja jest z serwera ${SERVERS[BAD_SERVER]}.`,
    `Odsetek awarii w próbie = odsetek serwera ${SERVERS[BAD_SERVER]} = ${fmtPct(SERVER_CRASH[BAD_SERVER])} (prawda dla całej tabeli: ${fmtPct(SERVER_TRUTH, 2)}).`,
  ],
  explanation: `Próba co ${fmtInt(Z4_K)}. sesję to w praktyce próba z jednego serwera. Wynik ${fmtPct(Z4_ANSWER / 100)} wygląda wiarygodnie i nic w nim nie zdradza, że prawda to ${fmtPct(SERVER_TRUTH, 2)}.`,
  samples: { correct: fmtNum(Z4_ANSWER, 0), wrong: fmtNum(SERVER_TRUTH * 100, 2) },
};

// ───────────────────────────── zadanie 5: znajdź błąd ─────────────────────────────

const Z5_RESULT = BASE_MS;

const task5: Task = {
  kind: 'znajdz-blad',
  id: '5.4-z5-budzet',
  title: 'Arena w budżecie?',
  prompt: 'Kolega opisał zapis czasów klatek w Arenie. Zaznacz fragmenty, które są błędne.',
  context: `Skoki doczytu przychodzą co ${fmtInt(PERIOD)} klatek. Budżet Areny: średni czas klatki najwyżej ${msF(Z5_BUDGET_MS, 1)}.`,
  segments: [
    { id: 's1', text: `Zapisujemy co ${fmtInt(Z5_K)}. klatkę`, isError: false, why: 'To opis schematu — sam w sobie nie jest błędem.' },
    { id: 's2', text: `— to ${fmtInt(Z5_K)} razy mniej danych.`, isError: false, why: `Zgadza się: ${fmtInt(N_FRAMES)} / ${fmtInt(Z5_K)} = ${fmtInt(N_FRAMES / Z5_K)} zapisów zamiast ${fmtInt(N_FRAMES)}.` },
    {
      id: 's3',
      text: `Średnia z zapisu to ${msF(Z5_RESULT, 1)}, więc Arena mieści się w budżecie ${msF(Z5_BUDGET_MS, 1)},`,
      isError: true,
      why: `Krok ${fmtInt(Z5_K)} jest wielokrotnością okresu ${fmtInt(PERIOD)}: grzebień albo trafia w same skoki, albo żadnego. Wynik ${msF(Z5_RESULT, 1)} to skutek trafienia między skoki. Prawda to ${msF(TRUE_CLEAN, 1)} — ponad budżetem ${msF(Z5_BUDGET_MS, 1)}.`,
    },
    {
      id: 's4',
      text: 'a ponieważ start był losowy, wynik jest wiarygodny i bez systematycznego błędu.',
      isError: true,
      why: `„Bez systematycznego błędu” dotyczy średniej po wszystkich ${fmtCountCase(Z5_K, 'starcie', 'startach')}, a nie jednego zapisu. Ten jeden zapis zaniża wynik o ${msF(TRUE_CLEAN - Z5_RESULT, 1)}.`,
    },
  ],
  correctReasoning: `Zapisujemy co ${fmtInt(Z5_K)}. klatkę — to ${fmtInt(Z5_K)} razy mniej danych. Ale krok dzieli się przez okres rytmu ${fmtInt(PERIOD)}, więc wynik zależy od startu: ${msF(Z5_RESULT, 1)} albo ${msF(BASE_MS + SPIKE_MS, 1)}. Średnio po startach to ${msF(TRUE_CLEAN, 1)} — ponad budżetem ${msF(Z5_BUDGET_MS, 1)} — a jeden zapis nie mówi nic o budżecie. Potrzebny krok bez wspólnego dzielnika z rytmami, zapis losowy albo zagregowany.`,
  hints: [
    'Sprawdź, czy krok ma coś wspólnego z rytmem skoków.',
    `${fmtInt(Z5_K)} = ${fmtInt(Z5_K / PERIOD)} × ${fmtInt(PERIOD)}. Jakie wyniki może dać zapis przy różnych startach?`,
    `Starty trafiające w skok dają ${msF(BASE_MS + SPIKE_MS, 1)}, pozostałe ${msF(BASE_MS, 1)}. Wynik ${msF(Z5_RESULT, 1)} to pech (albo szczęście) startu, a słowo „losowy” dotyczy tylko średniej po wszystkich startach.`,
  ],
  explanation: 'Błędne są dwa fragmenty: wniosek o budżecie z jednego zapisu, który omija skoki, i przekonanie, że losowy start czyni pojedynczy wynik wiarygodnym.',
  samples: { correct: ['s3', 's4'], wrong: ['s3'] },
};

export const tasks: Task[] = [task1, task2, task3, task4, task5];

