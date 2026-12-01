/**
 * Lekcja 5.21 — Podpróbka z dużej bazy. Stan: faza + wyniki podpróbek (z ziarna); pełna tabela jest stała (model.ts).
 * Krok 1 losuje podpróbki wszystkich czterech metod (przełącznik „Metoda” pod sceną), kroki 2–6 odsłaniają wiersze
 * panelu dla podpróbki kolegi (`RAND()`), krok 7 — TABLESAMPLE 10%, krok 8 — odpowiedź.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BLOCK_RATE, BLOCK_ROWS, BLOCK_SESSIONS, DAYS_MONTH, DEFAULT_CONFIG, ERROR_SHARE, EVENTS_PER_SESSION, FRAMES_PER_SESSION,
  METHODS, N_BLOCKS, N_ERRORS, N_EVENTS, N_FRAMES, N_SESSIONS, N_TELEPORT, N_USERS, RATE, SD_SESSION, TABLE_BLOCK_SESSIONS,
  USER_GROUPS, blockCount, blockError, blockSessionsTaken, drawSubsample, expectedJoin, expectedUsers, joinVerdict,
  limitFor, methodRng, population, rowError, shareSpread, stepNo, teleportVanish, typicalMax, usersVerdict, visibleChance,
  LESSON_SEED, type Draw, type MethodId, METRICS,
} from './model';
import { fmtMetric, mainScene, metricRow, sqlRate } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  draws: Record<MethodId, Draw> | null;
  block: Draw | null;
}

const T = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });
const pct = RATE * 100;
const pctText = fmtPct(RATE);
/** „63 zdarzenia”, „72 zdarzenia”, „66 zdarzeń” (mianownik/biernik). */
export const evText = (n: number): string => fmtCount(Math.round(n), 'zdarzenie', 'zdarzenia', 'zdarzeń');

export function drawAll(seed: number): Record<MethodId, Draw> {
  const out = {} as Record<MethodId, Draw>;
  for (const m of METHODS) out[m] = drawSubsample({ ...DEFAULT_CONFIG, method: m }, methodRng(seed, m));
  return out;
}
export const drawBlocks = (seed: number): Draw =>
  drawSubsample({ ...DEFAULT_CONFIG, method: 'tablesample', rate: BLOCK_RATE }, methodRng(seed, 'tablesample', 1));

/** Ile wierszy panelu widać po kroku (kolejność METRICS). */
const SHOWN_AFTER = [0, 0, 2, 3, 4, 5, 6, 6, 6];

const setup = (_env: Env): State => ({ phase: 0, draws: null, block: null });

function view(s: State, env: Env): SceneSpec {
  if (s.phase === 0 || !s.draws) {
    return mainScene({ draw: null, rows: METRICS.map((m) => metricRow(m, null, true)), blockSessions: null,
      caption: `Tabela zdarzeń dnia: ${fmtInt(N_SESSIONS)} sesji po ${evText(EVENTS_PER_SESSION)}. Kreska = sesja.` });
  }
  if (s.phase === 7 && s.block) {
    return mainScene({ draw: s.block, rows: METRICS.map((m) => metricRow(m, s.block)), blockSessions: TABLE_BLOCK_SESSIONS,
      caption: `TABLESAMPLE: wzięte bloki świecą w całości. Poziome kreski to granice bloków (${fmtCount(TABLE_BLOCK_SESSIONS, 'sesja', 'sesje', 'sesji')} w bloku — założenie modelu).`,
      emphasize: ['proba', 'bloki', 'metoda', 'm-srednia'] });
  }
  const method: MethodId = s.phase === 1 ? ((env.params.metoda as MethodId) ?? 'rand') : 'rand';
  const d = s.draws[method];
  const shown = SHOWN_AFTER[s.phase];
  const rows = METRICS.map((m, i) => metricRow(m, d, i >= shown));
  const emph: Record<number, string[]> = { 2: ['m-srednia', 'm-odsetek'], 3: ['m-unikalni'], 4: ['m-maksimum'], 5: ['m-rzadka'], 6: ['m-zlaczenie'], 8: ['m-odsetek'] };
  return mainScene({ draw: d, rows, blockSessions: method === 'tablesample' ? TABLE_BLOCK_SESSIONS : null,
    caption: s.phase === 1
      ? 'Pomarańczowa kreska: choć jedno zdarzenie sesji jest w podpróbce. Metodę przełączysz pod sceną.'
      : 'Podpróbka kolegi: RAND() w obu tabelach. Stosunek = podpróbka / pełna tabela; 1 oznacza zgodność.',
    ...(emph[s.phase] ? { emphasize: [...emph[s.phase], 'proba'] } : {}) });
}

const rand = (s: State): Draw => s.draws!.rand;

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_USERS = '5.21-p-unikalni';
export const PREDICT_JOIN = '5.21-p-zlaczenie';
const SAMPLE = drawAll(LESSON_SEED);

const predictUsers: PredictTask = {
  kind: 'predykcja', id: PREDICT_USERS, title: 'Unikalni gracze z 1% zdarzeń',
  prompt: `Kolega liczy \`COUNT(DISTINCT uzytkownik) * ${fmtInt(1 / RATE)}\` na ${pctText} zdarzeń wziętych przez \`RAND()\`. Graczy jest naprawdę ${fmtInt(N_USERS)}. **Ile mu wyjdzie?**`,
  input: { type: 'number', min: 0, max: 400_000, step: 100, format: (v) => fmtInt(v) },
  hints: [
    'Pomyśl o jednym graczu, który ma kilkaset zdarzeń. Jaka jest szansa, że żadne z nich nie trafi do podpróbki?',
    `Gracz z jedną sesją ma ${evText(EVENTS_PER_SESSION)}; zniknie, gdy żadne nie trafi: ${fmtNum(1 - RATE, 2)} do potęgi ${fmtInt(EVENTS_PER_SESSION)}. Gracze z wieloma sesjami są widoczni prawie na pewno.`,
    `Zsumuj po grupach: liczba graczy × szansa widoczności. Wychodzi ok. ${fmtInt(Math.round(expectedUsers()))} widocznych, a po pomnożeniu przez ${fmtInt(1 / RATE)} — ok. ${fmtInt(Math.round(expectedUsers()) * 100)}.`,
  ],
  explanation: `Mnożnik ${fmtInt(1 / RATE)} zakłada, że w podpróbce jest ${pctText} graczy. Ale prawie każdy aktywny gracz zostawia choć jedno zdarzenie, więc widać ok. ${fmtPct(expectedUsers() / N_USERS)} graczy, nie ${pctText}.`,
  reveal: (answer, state) => {
    const d = (state as State).draws!.rand;
    const truth = d.users / RATE;
    const verdict = usersVerdict(Number(answer), truth);
    const comment = verdict === 'trafione'
      ? `Tak. Widać ${fmtInt(d.users)} z ${fmtInt(N_USERS)} graczy, a mnożnik ${fmtInt(1 / RATE)} liczy każdego z nich sto razy.`
      : `W tym losowaniu widać ${fmtInt(d.users)} z ${fmtInt(N_USERS)} graczy — nie ${pctText}, tylko większość. Mnożnik ${fmtInt(1 / RATE)} liczy każdego z nich sto razy.`;
    return { truthText: fmtInt(truth), verdict, comment };
  },
  samples: { correct: SAMPLE.rand.users / RATE, wrong: N_USERS },
};

const predictJoin: PredictTask = {
  kind: 'predykcja', id: PREDICT_JOIN, title: 'Złączenie dwóch podpróbek',
  prompt: `Kolega bierze ${pctText} sesji przez \`RAND()\` i osobno ${pctText} zdarzeń przez \`RAND()\`, a potem złącza je po \`sesja_id\`. **Ile zdarzeń z ${fmtInt(N_EVENTS)} zostanie po złączeniu?**`,
  input: { type: 'number', min: 0, max: 100_000, step: 1, format: (v) => fmtInt(v) },
  hints: [
    'Zdarzenie zostaje tylko wtedy, gdy przeżyło dwa osobne losowania.',
    `Szansa przeżycia jednego zdarzenia to szansa jego sesji razy szansa samego zdarzenia: ${fmtNum(RATE, 2)} × ${fmtNum(RATE, 2)}.`,
    `${fmtInt(N_EVENTS)} × ${fmtNum(RATE, 2)} × ${fmtNum(RATE, 2)} = ${fmtInt(expectedJoin())}.`,
  ],
  explanation: `Osobne losowania mnożą szanse: zostaje ${fmtNum(RATE * RATE * 100, 2)}% zdarzeń, nie ${pctText}.`,
  reveal: (answer, state) => {
    const d = (state as State).draws!.rand;
    const verdict = joinVerdict(Number(answer), d.joined);
    const comment = verdict === 'trafione'
      ? `Tak: średnio ${fmtInt(expectedJoin())}, w tym losowaniu ${fmtInt(d.joined)}. Zdarzenie musi przeżyć dwa losowania naraz.`
      : `Średnio zostaje ${fmtInt(expectedJoin())} (w tym losowaniu ${fmtInt(d.joined)}). Każde zdarzenie musi przeżyć dwa losowania naraz, więc szanse się mnożą.`;
    return { truthText: fmtInt(d.joined), verdict, comment };
  },
  samples: { correct: SAMPLE.rand.joined, wrong: limitFor(N_EVENTS, RATE) },
};

// ───────────────────────────── wzory ─────────────────────────────

const shareFormulas = (d: Draw): LiveFormula[] => [
  { result: T('odsetek w podpróbce', d.errors / d.events, fmtPct(d.errors / d.events, 3), 'm-odsetek'),
    expr: [T('błędy w podpróbce', d.errors, fmtInt(d.errors)), '/', T('zdarzenia w podpróbce', d.events, fmtInt(d.events))] },
  { result: T('błędy po przeskalowaniu', d.errors / RATE, fmtInt(d.errors / RATE)),
    expr: [T('błędy w podpróbce', d.errors, fmtInt(d.errors)), '×', T('waga (1 / szansa)', 1 / RATE, fmtInt(1 / RATE))],
    note: `W pełnej tabeli: ${fmtInt(N_ERRORS)}.` },
  { result: T('typowy rozrzut odsetka', shareSpread() * 100, `${fmtFixed(shareSpread() * 100, 3)} punktu procentowego`),
    expr: ['pierwiastek z (', T('odsetek w pełnej tabeli', ERROR_SHARE, fmtFixed(ERROR_SHARE, 5)), '×', T('(1 − odsetek)', 1 - ERROR_SHARE, fmtFixed(1 - ERROR_SHARE, 5)), '/', T('oczekiwana liczba zdarzeń w podpróbce', N_EVENTS * RATE, fmtInt(N_EVENTS * RATE)), ')'] },
];

const shownChance = (sessions: number): number => Math.round(visibleChance(sessions) * 1000) / 1000;
const shownExpectedUsers = (): number => USER_GROUPS.reduce((a, g) => a + g.users * shownChance(g.sessions), 0);

const userFormulas = (d: Draw): LiveFormula[] => {
  const expr: Array<string | FormulaTerm> = [];
  USER_GROUPS.forEach((g, i) => {
    if (i > 0) expr.push('+');
    expr.push(T(`graczy z ${fmtCountCase(g.sessions, 'sesją', 'sesjami')}`, g.users, fmtInt(g.users)), '×', T(`szansa widoczności (${fmtInt(g.sessions)})`, shownChance(g.sessions), fmtFixed(shownChance(g.sessions), 3)));
  });
  return [
    { result: T('oczekiwana liczba widocznych graczy', shownExpectedUsers(), fmtInt(Math.round(shownExpectedUsers()))), expr,
      note: `Szansa widoczności = 1 − ${fmtNum(1 - RATE, 2)} do potęgi (${fmtInt(EVENTS_PER_SESSION)} × liczba sesji gracza).` },
    { result: T('unikalni × 100', d.users / RATE, fmtInt(d.users / RATE), 'm-unikalni'),
      expr: [T('widoczni gracze w tym losowaniu', d.users, fmtInt(d.users)), '×', T('mnożnik', 1 / RATE, fmtInt(1 / RATE))] },
  ];
};

const blockFormulas = (): LiveFormula[] => [
  { result: T('błąd średniej z sesji', blockError(), `${fmtFixed(blockError(), 2)} ms`),
    expr: [T('odchylenie między sesjami [ms]', SD_SESSION, fmtFixed(SD_SESSION, 2)), '/', T('pierwiastek z liczby sesji', Math.sqrt(blockSessionsTaken()), fmtFixed(Math.sqrt(blockSessionsTaken()), 2)), '×', T('pierwiastek z (1 − frakcja)', Math.sqrt(1 - BLOCK_RATE), fmtFixed(Math.sqrt(1 - BLOCK_RATE), 3))] },
  { result: T('błąd liczony z wierszy (zły; klatka = średnia sesji)', rowError(), `${fmtFixed(rowError(), 4)} ms`),
    expr: [T('odchylenie między sesjami [ms]', SD_SESSION, fmtFixed(SD_SESSION, 2)), '/', T('pierwiastek z liczby wierszy', Math.sqrt(N_FRAMES * BLOCK_RATE), fmtInt(Math.sqrt(N_FRAMES * BLOCK_RATE)))] },
];

// ───────────────────────────── kroki ─────────────────────────────

const pop = population();
const joinRatio = (d: Draw): string => (d.sessions > 0 ? fmtFixed(d.joined / d.sessions, 2) : '—');

const steps: Array<Step<State>> = [
  {
    id: 'przepisy', title: `Cztery przepisy na ${pctText}`, controls: ['metoda'],
    what: (s) => {
      const d = s.draws!;
      const touched = d.rand.runs.reduce((a, v, i) => (i % 2 ? a + v : a), 0);
      return `Kolega bierze [[podpróbka|podpróbkę]] (subsample): próbę z tabeli, którą i tak mamy w całości, żeby taniej liczyć. BigQuery daje cztery przepisy.\n\n` +
        `\`WHERE RAND() < ${sqlRate(RATE)}\` to [[próbkowanie procentowe]]: każdy wiersz osobno, przy każdym uruchomieniu inne wiersze. ` +
        `\`ORDER BY RAND() LIMIT ${limitFor(N_EVENTS, RATE)}\` to [[prosta próba losowa]] dokładnie ${fmtInt(limitFor(N_EVENTS, RATE))} wierszy, ale czyta i sortuje całą tabelę. ` +
        `\`TABLESAMPLE SYSTEM (${fmtNum(pct)} PERCENT)\` losuje całe bloki danych i czyta tylko je. ` +
        `\`ABS(MOD(FARM_FINGERPRINT(klucz), 100)) = 0\` to [[próbkowanie przez skrót]]: ten sam wynik przy każdym uruchomieniu i w każdej tabeli.\n\n` +
        `W tym losowaniu \`RAND()\` wziął ${evText(d.rand.events)} z ${fmtInt(touched)} różnych sesji, a skrót sesji — ${fmtCount(d.hash.sessions, 'całą sesję', 'całe sesje', 'całych sesji')}.`;
    },
    why: `Każdy przepis to inny schemat próbkowania z części 5, więc każdy inaczej zachowuje albo psuje wyniki. Od kroku ${stepNo('srednie')} patrzymy na podpróbkę kolegi: \`RAND()\` osobno w tabeli zdarzeń i w tabeli sesji.`,
    apply: (s, env) => ({ ...s, phase: 1, draws: drawAll(env.seed) }),
  },
  {
    id: 'srednie', title: 'Co przeżywa: średnie i odsetki',
    what: (s) => {
      const d = rand(s);
      return `Odsetek zdarzeń typu błąd w pełnej tabeli: ${fmtInt(N_ERRORS)} / ${fmtInt(N_EVENTS)} = ${fmtPct(ERROR_SHARE, 3)}. ` +
        `W podpróbce (w tym losowaniu): ${fmtInt(d.errors)} / ${fmtInt(d.events)} = ${fmtPct(d.errors / d.events, 3)}. ` +
        `Liczba błędów przeskalowana [[waga|wagą]] ${fmtInt(1 / RATE)}: ${fmtInt(d.errors)} × ${fmtInt(1 / RATE)} = ${fmtInt(d.errors / RATE)} wobec ${fmtInt(N_ERRORS)}. ` +
        `Średnia długość sesji: pełna ${fmtMetric('srednia', pop.meanDur)}, z ${fmtCountCase(d.sessions, 'sesji', 'sesji')} podpróbki ${fmtMetric('srednia', d.meanDur)}.`;
    },
    why: `Średnia i odsetek to miary „na wiersz”: nie zależą od tego, ile wierszy wzięliśmy. Sumę mnożymy przez wagę = 1 / szansa (lekcja 5.9). Wszystkie trzy trafiają średnio w prawdę i mylą się tylko o los — typowy rozrzut odsetka to ${fmtFixed(shareSpread() * 100, 3)} punktu procentowego. Średnia ze ${fmtInt(N_SESSIONS * RATE)} sesji skacze bardziej, bo sesji jest mało.`,
    formulas: (s) => shareFormulas(rand(s)),
    apply: (s) => ({ ...s, phase: 2 }),
  },
  {
    id: 'unikalni', title: 'Liczba unikalnych', predict: predictUsers,
    what: (s) => {
      const d = rand(s);
      return `Gracz z jedną sesją ma ${evText(EVENTS_PER_SESSION)} i jest widoczny, gdy choć jedno trafi do podpróbki: szansa = 1 − ${fmtNum(1 - RATE, 2)} do potęgi ${fmtInt(EVENTS_PER_SESSION)} = ${fmtFixed(shownChance(1), 3)}. ` +
        `Gracz z ${fmtInt(USER_GROUPS[USER_GROUPS.length - 1].sessions)} sesjami jest widoczny prawie na pewno (${fmtFixed(shownChance(USER_GROUPS[USER_GROUPS.length - 1].sessions), 3)}). ` +
        `Oczekiwana liczba widocznych: ${fmtInt(Math.round(shownExpectedUsers()))} z ${fmtInt(N_USERS)}. W tym losowaniu widać ${fmtInt(d.users)} graczy, a ${fmtInt(d.users)} × ${fmtInt(1 / RATE)} = ${fmtInt(d.users / RATE)} — ${krotnie(d.users / RATE / N_USERS, 0)} za dużo.`;
    },
    why: `Liczba unikalnych nie rośnie proporcjonalnie do liczby wierszy: gracz z setkami zdarzeń jest widoczny prawie na pewno, a mnożnik ${fmtInt(1 / RATE)} liczy go sto razy. Z próby wierszy jej nie przeskalujesz. Trzeba losować samych graczy (skrót identyfikatora gracza) albo liczyć na całości szkicem (lekcja 5.22).`,
    formulas: (s) => userFormulas(rand(s)),
    apply: (s) => ({ ...s, phase: 3 }),
  },
  {
    id: 'maksima', title: 'Maksima i skrajne percentyle',
    what: (s) => {
      const d = rand(s);
      const tail = limitFor(N_EVENTS, RATE) * 0.001;
      return `Najdłuższa sesja w pełnej tabeli trwa ${fmtMetric('maksimum', pop.maxDur)}. W podpróbce ${fmtCountCase(d.sessions, 'sesji', 'sesji')} najdłuższa ma ${fmtMetric('maksimum', d.maxDur)} (w tym losowaniu). ` +
        `Typowo (połowa losowań poniżej) najdłuższa ze ${fmtInt(N_SESSIONS * RATE)} sesji ma ${fmtMetric('maksimum', typicalMax(N_SESSIONS * RATE))}, a z ${fmtInt(N_SESSIONS)} — ${fmtMetric('maksimum', typicalMax(N_SESSIONS))}. ` +
        `Z [[percentyl|percentylem]] 99,9 czasu klatki jest tak samo: w ${fmtInt(limitFor(N_EVENTS, RATE))} zdarzeniach ponad nim leży ${fmtInt(limitFor(N_EVENTS, RATE))} × 0,001 = ${fmtNum(tail, 1)} wartości.`;
    },
    why: 'Maksimum i skrajne percentyle zależą od kilku wierszy, a tych w podpróbce zwykle nie ma. Żaden mnożnik tego nie naprawi. Ile jednostek potrzebuje dokładny p99, liczyła lekcja 5.20: dziesiątki tysięcy.',
    formulas: () => [{ result: T('wartości ponad percentylem 99,9', limitFor(N_EVENTS, RATE) * 0.001, fmtNum(limitFor(N_EVENTS, RATE) * 0.001, 1)),
      expr: [T('zdarzenia w podpróbce', limitFor(N_EVENTS, RATE), fmtInt(limitFor(N_EVENTS, RATE))), '×', T('część ponad percentylem', 0.001, fmtNum(0.001, 3))] }],
    apply: (s) => ({ ...s, phase: 4 }),
  },
  {
    id: 'rzadkie', title: 'Rzadkie kategorie',
    what: (s) => {
      const d = rand(s);
      return `Nieudanych teleportów jest ${fmtInt(N_TELEPORT)} dziennie. W podpróbce ${pctText} jest ich średnio ${fmtInt(N_TELEPORT)} × ${fmtNum(RATE, 2)} = ${fmtNum(N_TELEPORT * RATE, 1)}. ` +
        `Szansa, że nie ma żadnego: ${fmtNum(1 - RATE, 2)} do potęgi ${fmtInt(N_TELEPORT)} = ${fmtPct(teleportVanish())}, czyli zero w dwóch dniach na trzy. ` +
        `W tym losowaniu: ${fmtInt(d.teleports)}, po przeskalowaniu ${fmtInt(d.teleports)} × ${fmtInt(1 / RATE)} = ${fmtInt(d.teleports / RATE)}.`;
    },
    why: `„Tej kategorii nie ma” w podpróbce nic nie znaczy. Przy zerze [[reguła trzech]] (lekcja 5.10) mówi tylko, że w pełnej tabeli jest ich najpewniej mniej niż 3 / ${fmtInt(limitFor(N_EVENTS, RATE))} × ${fmtInt(N_EVENTS)} = ${fmtInt((3 / limitFor(N_EVENTS, RATE)) * N_EVENTS)}. A gdy jeden się trafi, mnożnik robi z niego od razu ${fmtInt(1 / RATE)}.`,
    formulas: () => [
      { result: T('teleportów w podpróbce (średnio)', N_TELEPORT * RATE, fmtNum(N_TELEPORT * RATE, 1), 'm-rzadka'),
        expr: [T('nieudane teleporty', N_TELEPORT, fmtInt(N_TELEPORT)), '×', T('szansa', RATE, fmtNum(RATE, 2))] },
      { result: T('szansa zera', teleportVanish(), fmtPct(teleportVanish()), 'm-rzadka'),
        expr: [T('(1 − szansa)', 1 - RATE, fmtNum(1 - RATE, 2)), 'do potęgi', T('liczba nieudanych teleportów', N_TELEPORT, fmtInt(N_TELEPORT))] },
    ],
    apply: (s) => ({ ...s, phase: 5 }),
  },
  {
    id: 'zlaczenie', title: 'Złączenie dwóch podpróbek', predict: predictJoin,
    what: (s) => {
      const d = rand(s);
      const h = s.draws!.hash;
      return `Zdarzenie przetrwa złączenie, gdy jego sesja trafiła do podpróbki sesji i samo trafiło do podpróbki zdarzeń: ${fmtInt(N_EVENTS)} × ${fmtNum(RATE, 2)} × ${fmtNum(RATE, 2)} = ${evText(expectedJoin())} średnio. ` +
        `W tym losowaniu ${verbFor(d.joined, 'zostało', 'zostały', 'zostało')} ${evText(d.joined)}, a sesji w podpróbce jest ${fmtInt(d.sessions)}, więc „zdarzeń na sesję” wychodzi ${joinRatio(d)} zamiast ${fmtInt(EVENTS_PER_SESSION)}. ` +
        `Ze wspólnym skrótem \`sesja_id\` w obu tabelach zostają całe sesje: ${evText(h.joined)} z ${fmtCountCase(h.sessions, 'sesji', 'sesji')}, ${fmtInt(h.joined)} / ${fmtInt(h.sessions)} = ${joinRatio(h)}.`;
    },
    why: 'Osobne losowania mnożą szanse. Tabele próbkowane do złączenia muszą mieć tę samą jednostkę losowania i ten sam skrót — to [[próbkowanie spójne]] (lekcje 5.5 i 5.6).',
    formulas: (s) => {
      const d = rand(s);
      return [
        { result: T('zdarzenia po złączeniu (średnio)', expectedJoin(), fmtInt(expectedJoin()), 'm-zlaczenie'),
          expr: [T('zdarzenia', N_EVENTS, fmtInt(N_EVENTS)), '×', T('szansa sesji', RATE, fmtNum(RATE, 2)), '×', T('szansa zdarzenia', RATE, fmtNum(RATE, 2))] },
        ...(d.sessions > 0 ? [{ result: T('zdarzeń na sesję', d.joined / d.sessions, joinRatio(d), 'm-zlaczenie'),
          expr: [T('zdarzenia po złączeniu', d.joined, fmtInt(d.joined)), '/', T('sesje w podpróbce', d.sessions, fmtInt(d.sessions))] }] : []),
      ];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
  {
    id: 'bloki', title: 'TABLESAMPLE to próbkowanie grupowe',
    what: (s) => {
      const b = s.block!;
      return `Tabela klatek dnia ma ${fmtInt(N_FRAMES)} wierszy zapisanych sesjami. W modelu lekcji blok to ${fmtInt(BLOCK_ROWS)} wierszy, czyli ${fmtInt(BLOCK_ROWS)} / ${fmtInt(FRAMES_PER_SESSION)} = ${fmtNum(BLOCK_SESSIONS, 1)} sesji (prawdziwy rozmiar bloku w BigQuery zależy od tabeli). ` +
        `\`TABLESAMPLE SYSTEM (${fmtNum(BLOCK_RATE * 100)} PERCENT)\` bierze ok. ${fmtInt(N_BLOCKS)} × ${fmtNum(BLOCK_RATE, 1)} = ${fmtInt(N_BLOCKS * BLOCK_RATE)} bloków, czyli ok. ${fmtInt(blockSessionsTaken())} całych sesji. ` +
        `Na scenie to samo na tabeli zdarzeń: w tym losowaniu ${fmtInt(b.blocks)} z ${fmtInt(blockCount(TABLE_BLOCK_SESSIONS))} bloków.\n\n` +
        `Błąd średniego czasu klatki liczony z sesji: ${fmtFixed(SD_SESSION, 2)} / ${fmtFixed(Math.sqrt(blockSessionsTaken()), 2)} × ${fmtFixed(Math.sqrt(1 - BLOCK_RATE), 3)} = ${fmtFixed(blockError(), 2)} ms. ` +
        `Licząc z wierszy, jakby ${fmtInt(N_FRAMES * BLOCK_RATE)} klatek było niezależnych, a każda miała czas równy średniej swojej sesji (uproszczenie modelu lekcji): ${fmtFixed(SD_SESSION, 2)} / ${fmtInt(Math.sqrt(N_FRAMES * BLOCK_RATE))} = ${fmtFixed(rowError(), 4)} ms, ${krotnie(blockError() / rowError(), 0)} za mało. ` +
        `Dla porównania ${fmtNum(BLOCK_RATE * 100)}% losowych wierszy wzięłoby po trochu z każdej z ${fmtInt(N_SESSIONS)} sesji — wtedy różnice między sesjami prawie nie wchodzą w błąd.`;
    },
    why: 'Tanio, bo zapytanie czyta tylko wylosowane bloki. Ale to [[próbkowanie bloków]] (block sampling), czyli [[próbkowanie grupowe]]: jednostką losowania jest blok, nie wiersz. Błąd licz jak w lekcji 5.8 — z bloków albo sesji ([[efekt schematu]]).',
    formulas: () => blockFormulas(),
    apply: (s, env) => ({ ...s, phase: 7, block: drawBlocks(env.seed) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s) => {
      const d = rand(s);
      const maxText = d.maxDur !== null && d.maxDur < pop.maxDur
        ? `zaniżona (${fmtMetric('maksimum', d.maxDur)} zamiast ${fmtMetric('maksimum', pop.maxDur)})`
        : `w tym losowaniu trafiona, bo najdłuższa sesja akurat wpadła do podpróbki — to szczęście, nie metoda`;
      return `Z raportu kolegi w porządku jest tylko odsetek zdarzeń typu błąd (${fmtPct(d.errors / d.events, 3)} wobec ${fmtPct(ERROR_SHARE, 3)}). ` +
        `Unikalni gracze: ${fmtInt(d.users / RATE)} zamiast ${fmtInt(N_USERS)}. Najdłuższa sesja: ${maxText}. ` +
        `Nieudane teleporty: ${fmtInt(d.teleports / RATE)} zamiast ${fmtInt(N_TELEPORT)} (zero w ${fmtPct(teleportVanish())} dni). Zdarzeń na sesję: ${joinRatio(d)} zamiast ${fmtInt(EVENTS_PER_SESSION)}.\n\n` +
        'Do eksploracji: skrót identyfikatora gracza z tą samą solą w każdej tabeli (powtarzalnie i spójnie) albo `TABLESAMPLE` dla szybkich średnich.';
    },
    why: 'To lista kontrolna przed każdym zapytaniem na podpróbce: co jest jednostką losowania, czy metryka jest „na wiersz” (średnia, odsetek, suma z wagą) i czy złączane tabele mają ten sam skrót.',
    apply: (s) => ({ ...s, phase: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.21',
  title: '`WHERE RAND() < 0.01` — co przeżyje, a co nie?',
  part: 5,
  level: 'rdzeń',
  requires: ['5.5', '5.8'],
  defaultSeed: LESSON_SEED,
  question: `Tabela \`zdarzenia\` ma ${fmtInt(N_EVENTS)} wierszy dziennie (miesiąc: ${fmtNum((N_EVENTS * DAYS_MONTH) / 1e6, 1)} mln) i każde zapytanie kosztuje. ` +
    `Do eksploracji kolega bierze ${pctText} wierszy przez \`WHERE RAND() < ${sqlRate(RATE)}\` i z tych wierszy raportuje: liczbę unikalnych graczy dnia (× ${fmtInt(1 / RATE)}), najdłuższą sesję, liczbę nieudanych teleportów, ` +
    `liczbę zdarzeń na sesję (po złączeniu z ${pctText} tabeli \`sesje\`) i odsetek zdarzeń typu błąd. Które z tych liczb są w porządku, a które bezużyteczne? ` +
    'I czym różnią się `TABLESAMPLE`, `ORDER BY RAND()` i skrót `FARM_FINGERPRINT`?',
  params: [{ id: 'metoda', label: 'Metoda', kind: 'choice', default: 'rand', options: [
    { value: 'rand', label: 'RAND() < p' }, { value: 'order', label: 'ORDER BY RAND() LIMIT' },
    { value: 'tablesample', label: 'TABLESAMPLE' }, { value: 'hash', label: 'skrót sesji' },
  ] }],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
