import { fmtCount, fmtFixed, fmtInt, fmtPct, verbFor } from '../../engine/format';
import type { Env, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  A0, B0, DEFAULT_SEED_X, HITS, ORDER, SEEN_DEFAULT, SESSIONS, SESSION_GRID, SHARE, SMOOTH, THRESHOLD, WORLDS,
  hitsFor, runMachine, stepNo, summary,
} from './model';
import { F3, PCT1, PTS, abFormulas, answerFormulas, answerScene, int, machineScene, meanScene, momentsFormulas, shapeScene, term, updateScene } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

/** `step` = ile kroków wykonano; `machine` = wynik maszyny światów (po kroku 1). */
export interface State {
  step: number;
  machine: ReturnType<typeof runMachine> | null;
}
const setup = (_env: Env): State => ({ step: 0, machine: null });

const clampInt = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : fallback;
};
const seenOf = (env: Env): number => clampInt(env.params.seen, 0, SESSIONS, SEEN_DEFAULT);
const sessionsOf = (env: Env): number => clampInt(env.params.sesje, SESSION_GRID[0], SESSION_GRID[SESSION_GRID.length - 1], SESSION_GRID[0]);

function view(s: State, env: Env): SceneSpec {
  switch (s.step) {
    case 0: return machineScene(null, 0);
    case 1: return machineScene(s.machine, 1);
    case 2: return shapeScene(s.machine!);
    case 3: return updateScene(seenOf(env));
    case 4: return meanScene();
    case 5: return answerScene(sessionsOf(env));
    default: return answerScene(SESSION_GRID[0]);
  }
}

// ───────────────────────────── teksty i wzory ─────────────────────────────

const S0 = summary(A0, B0);
const TRUTH_ABOVE = 1 - S0.below;
const N_MORE = SESSION_GRID[3];
const S_MORE = summary(1 + hitsFor(N_MORE), 1 + N_MORE - hitsFor(N_MORE));
const HITS_TEXT = fmtCount(HITS, 'przycięcie', 'przycięcia', 'przycięć');
const SMOOTH_TEXT = fmtCount(SMOOTH, 'gładka sesja', 'gładkie sesje', 'gładkich sesji');
// ───────────────────────────── predykcja przed krokiem 2 ─────────────────────────────

export const PREDICT_ABOVE = 'beta-p-powyzej';
export function aboveVerdict(guess: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(guess - TRUTH_ABOVE);
  if (guess <= 0.05) return 'daleko'; // nazwana pomyłka: „przecież wyszło 15%”
  return d <= 0.03 ? 'trafione' : d <= 0.07 ? 'blisko' : 'daleko';
}
const predictAbove: PredictTask = {
  kind: 'predykcja', id: PREDICT_ABOVE, title: 'ile światów ma odsetek powyżej progu',
  prompt: `Zostały tylko światy, w których były dokładnie ${HITS_TEXT} w ${fmtInt(SESSIONS)} sesjach. Oś pozioma histogramu to prawdziwy odsetek przycięć w danym świecie. **Jaki odsetek zachowanych światów ma prawdziwy odsetek przycięć powyżej ${fmtPct(THRESHOLD)}?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 0.5, step: 0.01, format: (v) => fmtPct(v) },
  hints: [
    'Policz na histogramie słupki na prawo od progu i porównaj z wysokością słupków na lewo od niego.',
    'Wysokie słupki leżą po lewej stronie progu, a na prawo słupki szybko niżeją, ale nie znikają.',
    `Na prawo od progu leży około ${fmtPct(TRUTH_ABOVE)} wszystkich zachowanych światów (dokładna liczba zależy od losowania).`,
  ],
  explanation: `Trzy przycięcia w ${fmtInt(SESSIONS)} sesjach zdarzają się też wtedy, gdy prawdziwy odsetek jest wyraźnie wyższy niż ${fmtPct(SHARE)}; takich światów jest około ${fmtPct(TRUTH_ABOVE)}.`,
  reveal: (answer, state) => {
    const m = (state as State).machine!;
    const verdict = aboveVerdict(Number(answer));
    const sim = m.keptAbove / m.keptN;
    return {
      truthText: `około ${fmtPct(TRUTH_ABOVE, 1)} (w tym losowaniu: ${fmtInt(m.keptAbove)} z ${fmtInt(m.keptN)} zachowanych światów, czyli ${fmtPct(sim, 1)})`,
      verdict,
      comment: Number(answer) <= 0.05
        ? `Kusi myśl „przecież wyszło ${fmtPct(SHARE)}”. Ale liczba z danych to tylko jeden z możliwych odsetków: przy próbie ${fmtInt(SESSIONS)} sesji wynik ${fmtInt(HITS)} przycięć zdarza się również wtedy, gdy prawdziwy odsetek jest wyższy.`
        : verdict === 'trafione' ? 'Dobre oko: prawy ogon histogramu jest wyraźny, choć niższy od środka.' : 'Prawy ogon histogramu jest wyraźny: porównaj jego pole z całością.',
    };
  },
  samples: { correct: Math.round(TRUTH_ABOVE * 100) / 100, wrong: 0.02 },
};

// ───────────────────────────── kroki ─────────────────────────────

const stepNos = { ksztalt: stepNo('ksztalt'), srednia: stepNo('srednia'), odpowiedz: stepNo('odpowiedz') };
const next = (s: State, step: number): State => ({ ...s, step });

const steps: Array<Step<State>> = [
  {
    id: 'maszyna', title: 'Maszyna: światy, które dały nasze dane',
    what: (s) =>
      `Wyobrażamy sobie ${fmtInt(WORLDS)} możliwych światów. W każdym prawdziwy odsetek przycięć jest wylosowany z całego przedziału od 0% do 100%, każdy równie możliwy ([[rozkład jednostajny]]), a potem w tym świecie odbywa się ${fmtInt(SESSIONS)} sesji.\n\n` +
      `Zostawiamy tylko światy, w których były dokładnie ${HITS_TEXT}, tak jak u nas (to samo zawężanie świata co w lekcji 2.4). W tym losowaniu liczba zachowanych światów to ${fmtInt(s.machine!.keptN)} z ${fmtInt(WORLDS)}. Każdy wynik od 0 do ${fmtInt(SESSIONS)} przycięć jest tu równie częsty, więc średnio ${verbFor(Math.round(WORLDS / (SESSIONS + 1)), 'zostaje', 'zostają', 'zostaje')} ${fmtInt(WORLDS)} / ${fmtInt(SESSIONS + 1)} ≈ ${fmtCount(WORLDS / (SESSIONS + 1), 'świat', 'światy', 'światów')}.`,
    why: `Zachowane światy to te, w których nasze dane mogły się zdarzyć, więc ich prawdziwe odsetki pokazują, co mogło być prawdą. Histogram jest szeroki: ${fmtPct(SHARE)} z danych nie wskazuje jednego odsetka. W kroku ${stepNos.ksztalt} opiszemy go krzywą.`,
    formulas: () => [{
      result: term('zachowane światy (średnio)', WORLDS / (SESSIONS + 1), fmtInt(WORLDS / (SESSIONS + 1))),
      expr: [int('wszystkie światy', WORLDS), '/', '(', int('liczba sesji', SESSIONS), '+', '1', ')'],
      note: `Przy płaskim starcie każdy wynik od 0 do ${fmtInt(SESSIONS)} przycięć zdarza się równie często, więc zostaje ułamek 1 / ${fmtInt(SESSIONS + 1)} wszystkich światów.`,
    }],
    apply: (_s, env) => ({ step: 1, machine: runMachine(env) }),
    animate: {
      duration: 6,
      lead: `Losujemy światy z różnym prawdziwym odsetkiem. W każdym odbywa się ${fmtInt(SESSIONS)} sesji, a odpadają światy, w których przycięć było inaczej niż u nas.`,
      frame: (prev, nxt, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(nxt, env) : machineScene(nxt.machine, t)),
    },
  },
  {
    id: 'ksztalt', title: 'Kształt: krzywa beta', predict: predictAbove,
    what: (s) =>
      `Histogram zachowanych światów pokrywa się z krzywą. To [[rozkład beta]] (beta distribution) z dwoma parametrami: a = 1 + ${fmtInt(HITS)} = ${fmtInt(A0)} i b = 1 + ${fmtInt(SMOOTH)} = ${fmtInt(B0)} (liczba przycięć i liczba sesji gładkich, czyli bez przycięcia, każda powiększona o 1).\n\n` +
      `Wysokość krzywej w danym punkcie ([[gęstość prawdopodobieństwa|gęstość]]) rośnie jak odsetek do potęgi (a − 1) razy (1 − odsetek) do potęgi (b − 1), czyli u nas jak odsetek do potęgi ${fmtInt(HITS)} razy (1 − odsetek) do potęgi ${fmtInt(SMOOTH)}. Ten iloczyn to szansa na taką taśmę (${HITS_TEXT} i ${SMOOTH_TEXT}), gdyby prawdziwym odsetkiem był właśnie ten punkt; [[rozkład dwumianowy]] daje szansę tego samego wyniku w dowolnej kolejności: to ten iloczyn razy liczba możliwych kolejności, więc kształt krzywej jest ten sam. Pole krzywej na prawo od ${fmtPct(THRESHOLD)} wynosi ${F3(TRUTH_ABOVE)} (${fmtPct(TRUTH_ABOVE, 1)}); w tym losowaniu w zachowanych światach prawdziwy odsetek przekracza ${fmtPct(THRESHOLD)} w ${fmtInt(s.machine!.keptAbove)} z ${fmtInt(s.machine!.keptN)} (${fmtPct(s.machine!.keptAbove / s.machine!.keptN, 1)}).`,
    why: 'Parametry a i b to po prostu „przycięcia + 1” i „sesje gładkie + 1”. Te dwie liczby wystarczą, żeby narysować całą krzywą, bez żadnej maszyny.',
    formulas: () => abFormulas(HITS, SMOOTH),
    apply: (s) => next(s, 2),
  },
  {
    id: 'aktualizacja', title: 'Aktualizacja po każdej sesji', controls: ['seen'],
    what:
      `Odtwarzamy taśmę od początku. Zaczynamy od płaskiej krzywej z a = 1 i b = 1, czyli „nic nie wiemy” ([[rozkład jednostajny]]). Przycięcie dodaje 1 do a i przesuwa krzywą w prawo, gładka sesja dodaje 1 do b i przesuwa ją w lewo. W miarę sesji krzywa się zwęża, choć przycięcie po serii gładkich sesji chwilowo ją trochę rozszerza. Po ${fmtInt(SESSIONS)} sesjach mamy a = ${fmtInt(A0)} i b = ${fmtInt(B0)}.\n\n` +
      'To [[aktualizacja przekonania]] z lekcji 2.7, tylko zamiast jednej liczby poprawiamy całą krzywą. Suwak „Obejrzane sesje” pokazuje krzywą po dowolnej liczbie sesji; szare ślady to krzywe po wcześniejszych sesjach.',
    why: `Wiedza rośnie sesja po sesji, a kolejność sesji nie ma znaczenia: liczą się tylko sumy a i b. Dlatego w kroku ${stepNos.srednia} wystarczą dwie liczby, żeby opisać całą krzywą.`,
    formulas: (_s, env) => {
      const seen = seenOf(env);
      const hits = ORDER.slice(0, seen).reduce((x, v) => x + v, 0);
      return abFormulas(hits, seen - hits);
    },
    apply: (s) => next(s, 3),
    animate: {
      duration: 7,
      lead: 'Taśma gra od początku, a krzywa zmienia się po każdej sesji.',
      frame: (prev, nxt, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(nxt, env) : updateScene(Math.min(SESSIONS, Math.floor(t * (SESSIONS + 1))))),
    },
  },
  {
    id: 'srednia', title: 'Średnia, szczyt i rozrzut słownie',
    what:
      `**Średnia** krzywej = a / (a + b) = ${fmtInt(A0)} / ${fmtInt(A0 + B0)} = ${F3(S0.mean)} (${fmtPct(S0.mean, 1)}).\n\n` +
      `**Szczyt** (najwyższy punkt krzywej) = (a − 1) / (a + b − 2) = ${fmtInt(A0 - 1)} / ${fmtInt(A0 + B0 - 2)} = ${F3(S0.mode!)}. To odsetek z danych.\n\n` +
      `**Odchylenie** = pierwiastek z (a × b / ((a + b)² × (a + b + 1))) = pierwiastek z (${fmtInt(A0)} × ${fmtInt(B0)} / (${fmtInt(A0 + B0)}² × ${fmtInt(A0 + B0 + 1)})) = pierwiastek z ${fmtFixed(S0.sd * S0.sd, 5)} = ${F3(S0.sd)}.\n\n` +
      `Średnia leży nieco bliżej 50% niż odsetek z danych, bo płaski start dokłada do danych jedno przycięcie i jedną gładką sesję.`,
    why: `Rozrzut ${F3(S0.sd)} to ${PTS(S0.sd)}: liczba ${fmtPct(SHARE)} z ${fmtInt(SESSIONS)} sesji jest bardzo luźna, bo prawdziwy odsetek może leżeć o kilka punktów procentowych w jedną albo w drugą stronę. Czy próg ${fmtPct(THRESHOLD)} jest bezpieczny, powie dopiero pole pod krzywą w kroku ${stepNos.odpowiedz}.`,
    formulas: () => momentsFormulas(A0, B0),
    apply: (s) => next(s, 4),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź na pytanie', controls: ['sesje'],
    what:
      `Szansa, że prawdziwy odsetek jest poniżej ${fmtPct(THRESHOLD)}, to pole pod krzywą na lewo od ${F3(THRESHOLD)}: ${F3(S0.below)}. Środkowe 90% pola leży od ${PCT1(S0.lo)} do ${PCT1(S0.hi)}.\n\n` +
      `Wniosek: po ${fmtInt(SESSIONS)} sesjach jest około 4 na 5 szans, że odsetek mieści się w normie. To za mało, żeby ogłosić.\n\n` +
      `Przy tym samym odsetku ${fmtPct(SHARE)} w danych, ale ${fmtInt(N_MORE)} sesjach (${fmtCount(hitsFor(N_MORE), 'przycięcie', 'przycięcia', 'przycięć')}) szansa rośnie do ${F3(S_MORE.below)}, a środkowe 90% pola kurczy się do ${PCT1(S_MORE.lo)}–${PCT1(S_MORE.hi)}. Suwak „Liczba sesji” pokazuje inne liczby sesji przy tych samych ${fmtPct(SHARE)}.`,
    why: `Wiemy już, od czego zależy decyzja: te same ${fmtPct(SHARE)} przekonują dopiero wtedy, gdy krzywa jest dość wąska, a zwężają ją kolejne sesje, nie sam odsetek.`,
    formulas: (_s, env) => answerFormulas(sessionsOf(env)),
    apply: (s) => next(s, 5),
  },
  {
    id: 'zamkniecie', title: 'Gdzie, jak rozpoznać, pokrewne',
    what:
      'W telemetrii krzywa beta opisuje niepewność co do odsetka: awarii nowego buildu, przycięć w przebudowanej strefie, powrotów nowej kohorty. Opisuje też rozrzut odsetków między jednostkami: każdy użytkownik ma własny odsetek ukończeń zadania, a histogram takich odsetków bywa krzywą beta.\n\n' +
      `Jak rozpoznać: wielkość z przedziału od 0 do 1, będąca odsetkiem albo szansą. Pokrewne: [[rozkład zero-jedynkowy]] i [[rozkład dwumianowy]] (dane, z których krzywa powstaje; lekcje 3.1 i 3.2), [[rozkład jednostajny]] (to krzywa z a = 1 i b = 1; lekcja 3.8), [[rozkład normalny]] (po wielu sesjach krzywa staje się dzwonem; lekcja 3.9), wybór krzywej startowej i przedział dla odsetka (lekcje 6.6 i 6.12), [[reguła trzech]] (lekcja 5.10).`,
    why: 'Przed decyzją o odsetku pytaj o dwie rzeczy: ile było sesji i jak szeroka jest krzywa. Sam odsetek z danych tego nie mówi.',
    apply: (s) => next(s, 6),
  },
];

const lesson: Lesson<State> = {
  id: '3.15',
  title: 'Trzy przycięcia na dwadzieścia — ile wiemy o odsetku?',
  part: 3, level: 'pogłębienie', requires: ['3.2'], defaultSeed: DEFAULT_SEED_X,
  question: `Taras po przebudowie jest otwarty od godziny: ${fmtInt(SESSIONS)} sesji, w ${fmtInt(HITS)} było przycięcie obrazu (${fmtPct(SHARE)}). Zespół uznał, że odsetek przycięć poniżej ${fmtPct(THRESHOLD)} jest do zaakceptowania. Czy po ${fmtInt(SESSIONS)} sesjach można to już ogłosić? Jak bardzo może się mylić liczba ${fmtPct(SHARE)} i jak zmienia się nasza wiedza z każdą kolejną sesją?`,
  params: [
    { id: 'seen', label: 'Obejrzane sesje', help: 'Ile pierwszych sesji z taśmy bierzemy pod uwagę.', kind: 'slider', default: SEEN_DEFAULT, min: 0, max: SESSIONS, step: 1, format: fmtInt },
    { id: 'sesje', label: 'Liczba sesji', help: `Ile sesji mamy przy tym samym odsetku przycięć co na Tarasie (${fmtPct(SHARE)}).`, kind: 'slider', default: SESSION_GRID[0], values: [...SESSION_GRID], format: fmtInt },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
