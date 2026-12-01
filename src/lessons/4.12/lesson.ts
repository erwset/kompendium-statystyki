/**
 * Lekcja 4.12 — generatory licznikowe i losowość z funkcji skrótu.
 * Krok 1 losuje kolejki dwóch serwerów (env.rng); kroki 2–9 są deterministyczne (skrót nie ma stanu).
 */
import { clamp01, ease, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import { popCount } from '../../stats/generators';
import {
  DEFAULT_SEED_X, FAR, FOCUS, GRID_SIDE, KEY, MOD_BASE, N_PLAYERS, PCT, PCT_WIDE, QUEUE_PLAYERS, SALT_A, SALT_B, TAPE, TRACE_1, TRACE_2, TRACE_3, NEIGHBOUR_DIFF_MEAN, TWO32,
  countOf, counterAt, drawFor, drawServers, expectedOverlap, experiment, flipped, naiveCounter, overlap, sizeVerdict, stepNo, telemetry, typicalSpread, wide,
  type Servers,
} from './model';
import { type Counter, type GridGroups, fadeActors, fmtUnit, gridActors, gridScene, hex, machineActors, machineScene, serversScene, tapeScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; servers: Servers }

// ───────────── grupy na siatce ─────────────

const share = (pct: number): string => fmtNum(pct / MOD_BASE, 2);
const tele = telemetry, exp = experiment;
export const G_TELE = (): GridGroups => ({ key: 'l-tele', a: tele(), nameA: 'próba telemetrii' });
export const G_SALTS = (): GridGroups => ({ key: 'l-sole', a: tele(), b: exp(), nameA: 'telemetria', nameB: 'eksperyment' });
const G_SAME = (): GridGroups => ({ key: 'l-ta-sama', a: tele(), b: tele(), nameA: 'telemetria', nameB: 'eksperyment' });
const G_NEST = (): GridGroups => ({ key: 'l-zagn', a: tele(), b: wide(), colorB: 'blue', nameA: `próba ${PCT}%`, nameB: `próba ${PCT_WIDE}%` });

const cnt = (key: string, text: string, color: Counter['color']): Counter => ({ key, text, color });
const saltCounters = (a: Uint8Array, b: Uint8Array): Counter[] =>
  [cnt('a', `telemetria: ${fmtInt(countOf(a))}`, 'blue'), cnt('b', `eksperyment: ${fmtInt(countOf(b))}`, 'orange'), cnt('ab', `obie: ${fmtInt(overlap(a, b))}`, 'accent')];
const teleCounters = (): Counter[] => [cnt('a', `próba telemetrii: ${fmtInt(countOf(tele()))}`, 'blue')];

function gridView(phase: number): SceneSpec {
  switch (phase) {
    case 4: return gridScene(G_TELE(), teleCounters(), `Niebieskie: reszta skrótu z solą ${SALT_A} mniejsza niż ${PCT}. Gracz 1 w lewym górnym rogu.`);
    case 7: return gridScene(G_SAME(), saltCounters(tele(), tele()), `Obie grupy z solą ${SALT_A}: wszystkie zapalone klocki są wspólne (fioletowe).`);
    case 8: return gridScene(G_NEST(), [cnt('a', `próba ${PCT}%: ${fmtInt(countOf(tele()))}`, 'accent'), cnt('b', `próba ${PCT_WIDE}%: ${fmtInt(countOf(wide()))}`, 'blue'), cnt('ab', `obie: ${fmtInt(overlap(tele(), wide()))}`, 'accent')], `Fioletowe: próba ${PCT}%, cała w środku próby ${PCT_WIDE}%. Niebieskie: dołożone przy ${PCT_WIDE}%.`);
    default: return gridScene(G_SALTS(), saltCounters(tele(), exp()), `Niebieskie: telemetria (sól ${SALT_A}). Pomarańczowe: eksperyment (sól ${SALT_B}). Fioletowe: w obu.`);
  }
}

const setup = (env: Env): State => ({ phase: 0, servers: drawServers(env) });
/** Siatki kroków (10 000 klocków) budujemy raz, przy pierwszym obrazie lekcji, a nie w pierwszej klatce animacji. */
let warm = false;
function warmGrids(): void {
  if (warm) return;
  warm = true;
  for (const ph of [4, 6, 7, 8]) gridView(ph);
}
function view(s: State): SceneSpec {
  warmGrids();
  if (s.phase <= 1) return serversScene(s.servers, s.phase === 1);
  if (s.phase === 2) return machineScene(TRACE_1, false);
  if (s.phase === 3) return machineScene(TRACE_1, true);
  if (s.phase === 5) return tapeScene();
  return gridView(s.phase);
}
const go = (phase: number) => (s: State): State => ({ ...s, phase });

// ───────────── wzory ─────────────

const intTerm = (label: string, v: number, tag?: string): FormulaTerm => ({ label, value: v, text: fmtInt(v), tag });
const numTerm = (label: string, v: number, d = 2, tag?: string): FormulaTerm => ({ label, value: v, text: fmtNum(v, d), tag });

export function hashFormula(): LiveFormula {
  return { result: intTerm('skrót', TRACE_1.hash, 'skrot'), expr: ['wymieszaj(', intTerm('wymieszaj(gracz)', TRACE_1.mixed), 'XOR', intTerm('sól', TRACE_1.salt), ')'], note: `Gracz ${TRACE_1.key}, sól ${TRACE_1.salt}.` };
}
export function unitFormula(): LiveFormula {
  return { result: { label: 'ułamek', value: TRACE_1.unit, text: fmtUnit(TRACE_1.unit) }, expr: [intTerm('skrót', TRACE_1.hash, 'skrot'), '/', intTerm('2^32', TWO32)] };
}
export function remFormula(): LiveFormula {
  return { result: intTerm(`reszta z ${MOD_BASE}`, TRACE_1.rem, 'proba'), expr: [intTerm('skrót', TRACE_1.hash, 'skrot'), 'modulo', intTerm('dzielnik', MOD_BASE)], note: `${TRACE_1.rem} nie jest mniejsze niż ${PCT}, więc gracz ${TRACE_1.key} jest poza próbą.` };
}
export function expectedSizeFormula(): LiveFormula {
  const e = (N_PLAYERS * PCT) / MOD_BASE;
  return { result: intTerm('spodziewana liczba w próbie', e), expr: [intTerm('liczba graczy', N_PLAYERS), '×', numTerm('szansa', PCT / MOD_BASE)], note: `Na siatce: ${fmtInt(countOf(tele()))}.` };
}
export function counterFormula(): LiveFormula {
  return { result: intTerm(`liczba numer ${fmtInt(FAR)}`, counterAt(FAR)), expr: ['skrót(', intTerm('klucz', KEY), ',', intTerm('numer', FAR), ')'] };
}
export function overlapFormula(): LiveFormula {
  const e = expectedOverlap(N_PLAYERS, PCT, PCT);
  return {
    result: numTerm('spodziewana część wspólna', e, 1, 'obie'),
    expr: [intTerm('liczba graczy', N_PLAYERS), '×', numTerm('szansa A', PCT / MOD_BASE, 2, 'grupa-a'), '×', numTerm('szansa B', PCT / MOD_BASE, 2, 'grupa-b')],
    note: `Na siatce: ${fmtInt(overlap(tele(), exp()))}.`,
  };
}

// ───────────── predykcje ─────────────

export const PREDICT_SERVERS = '4.12-p-serwery';
export const PREDICT_SIZE = '4.12-p-proba';
export const PREDICT_SAME = '4.12-p-ta-sama-sol';
const EXPECTED_SIZE = (N_PLAYERS * PCT) / MOD_BASE;

function focusSentence(s: Servers): string {
  const a = drawFor(s.queueA, s.draws, FOCUS), b = drawFor(s.queueB, s.draws, FOCUS);
  const head = `Gracz ${FOCUS} dostaje na A liczbę numer ${a.pos} (reszta ${a.rem}), na B numer ${b.pos} (reszta ${b.rem}).`;
  if (a.pos === b.pos) return `${head} Tym razem stoi w obu kolejkach na tym samym miejscu, więc dostaje tę samą liczbę: to przypadek kolejki, nie reguła.`;
  const inA = a.rem < PCT, inB = b.rem < PCT;
  if (inA !== inB) return `${head} Na serwerze ${inA ? 'A' : 'B'} jest w próbie, na ${inA ? 'B' : 'A'} nie.`;
  if (a.rem === b.rem) return `${head} Stoi w kolejkach na różnych miejscach, ale obie liczby dały przypadkiem tę samą resztę. Przy innej kolejce wynik mógłby się rozjechać.`;
  return `${head} Na obu jest ${inA ? 'w próbie' : 'poza próbą'}, ale z różnymi resztami: przy innej kolejce wynik mógłby się rozjechać.`;
}

const predictServers: PredictTask = {
  kind: 'predykcja', id: PREDICT_SERVERS, title: 'ten sam gracz na dwóch serwerach',
  prompt: `Serwery A i B mają generator PCG z tym samym ziarnem. Każdy daje kolejnemu graczowi w kolejce kolejną liczbę; gracz trafia do próby, gdy reszta z dzielenia tej liczby przez ${MOD_BASE} jest mniejsza niż ${PCT}. Kolejki mają tych samych graczy w innym porządku. **Czy gracz ${FOCUS} dostanie na obu serwerach ten sam przydział?**`,
  input: { type: 'choice', options: [{ id: 'tak', text: 'Tak, bo oba serwery mają to samo ziarno' }, { id: 'nie-zawsze', text: 'Nie zawsze' }, { id: 'nigdy', text: 'Nigdy' }] },
  hints: [
    'Zastanów się, od czego zależy, którą liczbę z ciągu dostaje gracz.',
    'Ciąg liczb na obu serwerach jest ten sam. Różni się miejsce gracza w kolejce.',
    'Na A gracz bierze liczbę o numerze swojego miejsca w kolejce A, na B — w kolejce B. To zwykle różne liczby, więc przydział może się różnić; przy szczęśliwym trafie wyjdzie jednak taki sam.',
  ],
  explanation: 'Generator ze stanem daje liczby po kolei, więc liczba gracza zależy od jego miejsca w kolejce. Ten sam przydział wychodzi tylko wtedy, gdy gracz stoi na tym samym miejscu albo obie reszty wypadną po tej samej stronie progu.',
  reveal: (answer, state) => {
    const s = (state as State).servers, a = drawFor(s.queueA, s.draws, FOCUS), b = drawFor(s.queueB, s.draws, FOCUS);
    const fact = `W tym losowaniu: na A reszta ${a.rem}, na B reszta ${b.rem}.`;
    if (answer === 'nie-zawsze') return { truthText: 'nie zawsze', verdict: 'trafione', comment: `Tak. Liczba zależy od miejsca w kolejce, a nie od gracza. ${fact}` };
    if (answer === 'nigdy') return { truthText: 'nie zawsze', verdict: 'blisko', comment: `Kierunek dobry, ale „nigdy” to za dużo: gracz na tym samym miejscu w obu kolejkach dostaje tę samą liczbę, a różne liczby mogą dać ten sam przydział. ${fact}` };
    return { truthText: 'nie zawsze', verdict: 'daleko', comment: `To samo ziarno daje ten sam ciąg liczb, ale gracz bierze z niego liczbę według miejsca w kolejce. ${fact}` };
  },
  samples: { correct: 'nie-zawsze', wrong: 'tak' },
};

const predictSize: PredictTask = {
  kind: 'predykcja', id: PREDICT_SIZE, title: 'ilu graczy w próbie',
  prompt: `Siatka ma ${fmtInt(N_PLAYERS)} graczy. Każdy trafia do próby, gdy reszta z ${MOD_BASE} jego skrótu z solą ${SALT_A} jest mniejsza niż ${PCT}. **Ilu graczy trafi do próby?**`,
  input: { type: 'number', min: 0, max: N_PLAYERS, step: 1, format: (v) => fmtCount(v, 'gracz', 'graczy', 'graczy') },
  hints: [
    `Szansa jednego gracza to ${PCT} reszt ze ${MOD_BASE}.`,
    'Spodziewana liczba = liczba graczy × szansa jednego gracza.',
    `${fmtInt(N_PLAYERS)} × ${share(PCT)} = ${fmtInt(EXPECTED_SIZE)}; prawdziwa liczba różni się od tego o kilka do kilkudziesięciu, bo każdy gracz trafia do próby osobno.`,
  ],
  explanation: `Spodziewane ${fmtInt(EXPECTED_SIZE)} (${fmtInt(N_PLAYERS)} × ${share(PCT)}); skrót daje ${fmtInt(countOf(tele()))}, bo każdy gracz osobno ma szansę ${PCT}% i nic nie wyrównuje sumy.`,
  reveal: (answer) => {
    const g = Number(answer), truth = countOf(tele()), verdict = sizeVerdict(g, EXPECTED_SIZE);
    const spread = `typowy rozrzut ± ${fmtInt(Math.round(typicalSpread(N_PLAYERS, PCT)))}`;
    const comment = g === EXPECTED_SIZE
      ? `${fmtInt(EXPECTED_SIZE)} to wartość spodziewana, więc rachunek jest dobry. Skrót nie odlicza jednak dokładnie ${PCT}%: wyszło ${fmtInt(truth)} (${spread}).`
      : verdict === 'trafione' ? `Dobrze. Spodziewane ${fmtInt(EXPECTED_SIZE)}, wyszło ${fmtInt(truth)} (${spread}).`
        : g < EXPECTED_SIZE / 10 ? `Próba to ${PCT}% graczy, a nie ${PCT} graczy: ${PCT} reszt ze ${MOD_BASE} to szansa jednego gracza.`
          : `Policz liczbę graczy × szansę jednego gracza; wynik waha się wokół tej liczby o ${spread.replace('typowy rozrzut ', '')}.`;
    return { truthText: fmtCount(truth, 'gracz', 'graczy', 'graczy'), verdict, comment };
  },
  samples: { correct: countOf(tele()), wrong: PCT },
};

const SAME_HIT = 4, SAME_NEAR = 45;
const predictSame: PredictTask = {
  kind: 'predykcja', id: PREDICT_SAME, title: 'ta sama sól w obu grupach',
  prompt: `Grupa telemetrii: skrót z solą ${SALT_A}, reszta poniżej ${PCT} — ${fmtInt(countOf(tele()))} graczy. Grupę eksperymentu liczymy teraz też z solą ${SALT_A} i tym samym progiem. **Ilu graczy będzie w obu grupach naraz?**`,
  input: { type: 'number', min: 0, max: N_PLAYERS, step: 1, format: (v) => fmtCount(v, 'gracz', 'graczy', 'graczy') },
  hints: [
    'Czy w rachunku grupy eksperymentu coś się teraz różni od rachunku telemetrii?',
    'Ten sam gracz i ta sama sól dają ten sam skrót i tę samą resztę.',
    `Każdy gracz z próby telemetrii jest też w grupie eksperymentu i odwrotnie, więc część wspólna to cała grupa: ${fmtInt(countOf(tele()))}.`,
  ],
  explanation: 'Ta sama sól to ten sam rachunek: obie grupy to ci sami gracze.',
  reveal: (answer) => {
    const g = Number(answer), truth = overlap(tele(), tele()), d = Math.abs(g - truth);
    const verdict = d <= SAME_HIT ? 'trafione' : d <= SAME_NEAR ? 'blisko' : 'daleko';
    const e = expectedOverlap(N_PLAYERS, PCT, PCT);
    const comment = verdict === 'trafione' ? 'Tak: skrót nie ma stanu, który by się „zużył”, więc drugi rachunek daje dokładnie to samo.'
      : Math.abs(g - e) <= 10 ? `${fmtNum(e, 1)} to część wspólna dwóch NIEZALEŻNYCH losowań, czyli przy różnych solach. Przy tej samej soli drugie losowanie jest powtórką pierwszego.`
        : 'Nie licz szans — porównaj rachunki: ten sam gracz, ta sama sól, ten sam próg.';
    return { truthText: fmtCount(truth, 'gracz', 'graczy', 'graczy'), verdict, comment };
  },
  samples: { correct: overlap(tele(), tele()), wrong: Math.round(expectedOverlap(N_PLAYERS, PCT, PCT)) },
};

// ───────────── animacje ─────────────

const crossfade = (prev: SceneSpec, t: number, cut: number) => fadeActors(prev.actors, 1 - clamp01(t / cut));

const steps: Array<Step<State>> = [
  {
    id: 'serwery', title: 'Generator ze stanem zależy od kolejki', predict: predictServers,
    what: (s) => {
      const k = flipped(s.servers).length, n = QUEUE_PLAYERS.length;
      const first = (q: readonly number[]): string => `${q.slice(0, 3).join(', ')}, …`;
      const flips = k === 0
        ? 'W tym losowaniu nikt nie zmienił przydziału między serwerami, ale reszty i tak się różnią.'
        : `W tym losowaniu przydział między serwerami zmienia się u ${fmtCountCase(k, 'gracza', 'graczy')} z ${fmtInt(n)}.`;
      return `Dwa serwery obsługują tych samych ${fmtInt(n)} graczy w innej kolejności (A: ${first(s.servers.queueA)}; B: ${first(s.servers.queueB)}). Oba mają [[generator liczb pseudolosowych]] PCG z tym samym [[ziarno|ziarnem]] i dają kolejnemu graczowi kolejną liczbę. Gracz trafia do próby, gdy reszta z dzielenia tej liczby przez ${MOD_BASE} jest mniejsza niż ${PCT}. ${focusSentence(s.servers)} ${flips}`;
    },
    why: `Stała próba potrzebuje liczby, która zależy tylko od gracza, a nie od tego, kto stał przed nim w kolejce. [[stan generatora|Stan generatora]] pamięta wszystkie poprzednie losowania, więc wynik gracza zależy od kolejki. W kroku ${stepNo('skrot')} policzymy liczbę z samego numeru gracza.`,
    apply: go(1),
  },
  {
    id: 'skrot', title: 'Skrót: liczba przypięta do gracza',
    what: () => `Zamiast pytać generator o kolejną liczbę, liczymy ją z samego numeru gracza. „Wymieszaj” to stały przepis: trzy razy XOR z przesunięciem i dwa mnożenia przez stałe. Gracz ${TRACE_1.key} przechodzi przez pierwsze wymieszanie: ${fmtInt(TRACE_1.mixed)}. Potem [[XOR]] ze stałą ${TRACE_1.salt} — to [[sól]] (salt), wrócimy do niej w kroku ${stepNo('sol')} — daje ${fmtInt(TRACE_1.xored)}, a drugie wymieszanie — ${fmtInt(TRACE_1.hash)}, w [[zapis szesnastkowy|zapisie szesnastkowym]] ${hex(TRACE_1.hash)}. To [[skrót]] (hash): liczba wyliczona z identyfikatora przepisem bez stanu.\n\nGracz ${TRACE_2.key} daje ${fmtInt(TRACE_2.hash)}, a gracz ${TRACE_3.key} — ${fmtInt(TRACE_3.hash)}. Reszty z ${MOD_BASE} to ${fmtList([TRACE_1, TRACE_2, TRACE_3].map((t) => fmtInt(t.rem)))}: sąsiednie numery, niepodobne wyniki. Licząc po wszystkich parach sąsiednich graczy, skróty różnią się średnio na połowie lampek, ${fmtInt(Math.round(NEIGHBOUR_DIFF_MEAN))} z 32 (dla graczy ${TRACE_1.key} i ${TRACE_2.key} akurat na ${popCount((TRACE_1.hash ^ TRACE_2.hash) >>> 0)}). To [[lawina]] z lekcji 4.8.`,
    why: `Ten sam identyfikator daje zawsze ten sam skrót: na każdym serwerze, w każdym zapytaniu i przy każdej kolejności. Skrót nie jest losowy, tylko na taki wygląda i nie zależy od niczego, co wpływa na eksperyment. W kroku ${stepNo('proba')} zamienimy go na decyzję „w próbie albo poza”.`,
    formulas: () => [hashFormula()],
    apply: go(2),
    animate: {
      duration: 2.5, lead: `Gracz ${TRACE_1.key} i stała ${TRACE_1.salt} wchodzą do maszynki.`,
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next)
        : { ...view(next), actors: [...crossfade(view(prev), t, 0.25), ...machineActors(TRACE_1, ease(phase(t, 0.15, 1)), false)] }),
    },
  },
  {
    id: 'proba', title: 'Ze skrótu do próby',
    what: () => `Skrót to liczba całkowita od 0 do ${fmtInt(TWO32 - 1)}. Dzieląc ją przez 2^32, dostajemy ułamek od 0 do 1: ułamek = ${fmtInt(TRACE_1.hash)} / ${fmtInt(TWO32)} = ${fmtUnit(TRACE_1.unit)}. Do próby bierzemy jednak resztę z dzielenia przez ${MOD_BASE} ([[modulo]]): ${fmtInt(TRACE_1.hash)} modulo ${MOD_BASE} daje ${TRACE_1.rem}. Tarcza ma ${MOD_BASE} miejsc, próba to miejsca 0–${PCT - 1}. ${TRACE_1.rem} nie jest mniejsze niż ${PCT}, więc gracz ${TRACE_1.key} jest poza próbą.`,
    why: `Reszta z ${MOD_BASE} rozkłada skróty po ${MOD_BASE} prawie równych miejscach: 2^32 nie dzieli się przez ${MOD_BASE}, ale różnica to 1 skrót na ok. ${fmtInt(Math.round(TWO32 / MOD_BASE / 1e6))} mln (lekcja 4.13). Szansa trafienia do próby = ${PCT} / ${MOD_BASE} = ${share(PCT)}. Każdy serwer i każde zapytanie policzy dla gracza ${TRACE_1.key} to samo, bez tabeli przydziałów.`,
    formulas: () => [unitFormula(), remFormula()],
    apply: go(3),
  },
  {
    id: 'siatka', title: `Cała stacja: ${fmtInt(N_PLAYERS)} graczy`, predict: predictSize,
    what: () => `Liczymy skrót z solą ${SALT_A} dla każdego z ${fmtInt(N_PLAYERS)} graczy i zapalamy na niebiesko tych, których reszta jest mniejsza niż ${PCT}. W próbie jest ${fmtInt(countOf(tele()))} graczy. Spodziewane: liczba graczy × szansa = ${fmtInt(N_PLAYERS)} × ${share(PCT)} = ${fmtInt(EXPECTED_SIZE)}, z typowym rozrzutem ± ${fmtInt(Math.round(typicalSpread(N_PLAYERS, PCT)))} (pierwiastek z (${fmtInt(N_PLAYERS)} × ${share(PCT)} × ${share(MOD_BASE - PCT)})). Skrót nie odlicza dokładnie ${PCT}%: każdy gracz osobno ma szansę ${PCT}%, jak przy losowaniu.`,
    why: 'Gracze z próby są rozsiani po całej siatce, bez pasów i skupisk: skrót sąsiednich numerów nie jest podobny. Tę samą listę dostanie każdy serwer i każde przeliczenie w BigQuery.',
    formulas: () => [expectedSizeFormula()],
    apply: go(4),
    animate: {
      duration: 3, lead: 'Ten sam rachunek dla wszystkich graczy, wiersz po wierszu.',
      frame: (prev, next, t) => (t <= 0 ? view(prev) : t >= 1 ? view(next)
        : { ...view(next), actors: [...crossfade(view(prev), t, 0.25), ...gridActors(G_TELE(), teleCounters(), N_PLAYERS, ease(phase(t, 0.2, 1)) * GRID_SIDE)] }),
    },
  },
  {
    id: 'licznik', title: 'Generator licznikowy',
    what: () => `Ten sam przepis daje cały ciąg liczb. Zamiast gracza bierzemy klucz (na przykład numer bota ${KEY}), a zamiast soli — numer losowania: liczba numer n = skrót(klucz, n). Klucz ${KEY}: ${fmtList(TAPE.map((n) => `numer ${n} → ${fmtInt(counterAt(n))}`), 'i')}. Liczba numer ${fmtInt(FAR)} to skrót(${KEY}, ${fmtInt(FAR)}) = ${fmtInt(counterAt(FAR))}, bez liczenia ${fmtInt(FAR - 1)} poprzednich. To [[generator licznikowy]] (counter-based generator): jego jedynym stanem jest licznik.\n\nKlucz przechodzi przez wymieszanie osobno, zanim spotka licznik. Bez tego liczba numer 1 bota ${KEY} byłaby wymieszaniem ${KEY} XOR 1, czyli ${(KEY ^ 1) >>> 0}, a to dokładnie liczba numer 0 bota ${(KEY ^ 1) >>> 0}: sąsiednie boty dzieliłyby liczby (${fmtInt(naiveCounter(KEY, 1))} w obu).`,
    why: 'Tysiąc botów w osobnych procesach liczy swoje liczby bez wymiany stanu, a skok o milion losowań kosztuje tyle co o jedno. W generatorze ze stanem liczba numer n zależy od stanu po n krokach, więc boty musiałyby ten stan dzielić albo odtwarzać.',
    formulas: () => [counterFormula()],
    apply: go(5),
  },
  {
    id: 'sol', title: 'Sól: drugie, niezależne losowanie',
    what: () => {
      const a = tele(), b = exp();
      return `Grupę eksperymentu liczymy tym samym przepisem, ale z solą ${SALT_B}: skrót(gracz, ${SALT_B}) modulo ${MOD_BASE} < ${PCT}. Tu widać, po co jest sól: stała dokładana do klucza przed liczeniem skrótu wybiera osobne przypisanie. Eksperyment ma ${fmtInt(countOf(b))} graczy (pomarańczowe), telemetria ${fmtInt(countOf(a))} (niebieskie), w obu jest ${fmtInt(overlap(a, b))} (fioletowe). Spodziewana część wspólna = liczba graczy × szansa A × szansa B = ${fmtInt(N_PLAYERS)} × ${share(PCT)} × ${share(PCT)} = ${fmtNum(expectedOverlap(N_PLAYERS, PCT, PCT), 1)}.`;
    },
    why: `Przy różnych solach to, czy gracz jest w jednej grupie, nic nie mówi o drugiej: część wspólna jest taka jak przy dwóch niezależnych losowaniach. W kroku ${stepNo('ta-sama')} sprawdzimy, co się dzieje przy tej samej soli.`,
    formulas: () => [overlapFormula()],
    apply: go(6),
  },
  {
    id: 'ta-sama', title: 'Ta sama sól w obu grupach', predict: predictSame,
    what: () => `Obie grupy liczymy z solą ${SALT_A}. Skrót gracza jest ten sam w obu rachunkach, więc obie grupy to ci sami ${fmtInt(overlap(tele(), tele()))} gracze: na siatce nie ma ani jednego klocka tylko niebieskiego albo tylko pomarańczowego, wszystkie zapalone są wspólne.`,
    why: 'Różne sole to niezależne losowania; ta sama sól to to samo losowanie powtórzone. Skrót nie ma stanu, który by się „zużył”, więc drugi rachunek daje dokładnie to samo.',
    apply: go(7),
  },
  {
    id: 'zagniezdzenie', title: 'Zagnieżdżenie prób',
    what: () => `Rozszerzamy próbę telemetrii do ${PCT_WIDE}% przy tej samej soli ${SALT_A}: reszta mniejsza niż ${PCT_WIDE}. Próba ${PCT_WIDE}% ma ${fmtInt(countOf(wide()))} graczy i zawiera wszystkich ${fmtInt(overlap(tele(), wide()))} z próby ${PCT}% (fioletowe). Słownie: reszta mniejsza niż ${PCT} pociąga resztę mniejszą niż ${PCT_WIDE} — kto miał resztę 0–${PCT - 1}, ten ma ją też poniżej ${PCT_WIDE}.`,
    why: 'Przy rozszerzaniu próby to zaleta: nikt z dotychczasowej próby nie wypada. Zarazem to dowód, że grupy liczone z tych samych skrótów nie są od siebie niezależne.',
    formulas: () => {
      const inner = countOf(tele()), common = overlap(tele(), wide());
      return [{ result: { label: `część próby ${PCT}% w próbie ${PCT_WIDE}%`, value: common / inner, text: fmtPct(common / inner), tag: 'obie' }, expr: [intTerm('wspólni', common, 'obie'), '/', intTerm(`próba ${PCT}%`, inner)] }];
    },
    apply: go(8),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => `Jednym wzorem \`skrót(id gracza) modulo ${MOD_BASE} < ${PCT}\` (bez soli albo z tą samą solą) obie grupy to ci sami ${fmtInt(countOf(tele()))} gracze. Cały eksperyment odbywałby się wewnątrz próby szczegółowej telemetrii: nie dałoby się porównać eksperymentu z resztą graczy w próbie, a efekt samouczka mieszałby się z efektem zapisu (na przykład z dodatkowym obciążeniem klienta). Z różnymi solami część wspólna wynosi ${fmtInt(overlap(tele(), exp()))}, blisko spodziewanych ${fmtNum(expectedOverlap(N_PLAYERS, PCT, PCT), 1)}, jak przy niezależnym losowaniu. W BigQuery: \`MOD(ABS(FARM_FINGERPRINT(CONCAT('telemetria-2026:', CAST(id AS STRING)))), 100) < 5\` i osobny napis-sól dla eksperymentu, na przykład \`'samouczek-2026:'\`.`,
    why: 'To zamyka pytanie lekcji. Jak dobrać wielkość próby i sprawdzić jej skład, pokaże lekcja 5.5.',
    formulas: () => [overlapFormula()],
    apply: go(9),
  },
];

const lesson: Lesson<State> = {
  id: '4.12',
  title: 'Czy próbę telemetrii i grupę eksperymentu można wylosować tym samym skrótem?',
  part: 4, level: 'rdzeń', requires: ['4.1'], defaultSeed: DEFAULT_SEED_X,
  question: `Stacja ma ${fmtInt(N_PLAYERS)} graczy. Zespół telemetrii chce **stałej** próby ${PCT}% graczy do szczegółowego zapisu pozycji: ten sam gracz ma być w próbie albo poza nią na każdym serwerze i w każdym przeliczeniu w BigQuery, bez tabeli przydziałów. Zespół samouczka chce osobnej grupy ${PCT}% do eksperymentu. Ktoś proponuje oba przydziały jednym wzorem \`skrót(id gracza) modulo ${MOD_BASE} < ${PCT}\`. Ilu graczy znajdzie się w obu grupach — i dlaczego tak nie wolno?`,
  params: [], setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
