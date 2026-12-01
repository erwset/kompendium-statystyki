/**
 * Lekcja-atrapa: mała, ale KOMPLETNA lekcja według kontraktu z src/engine/types.ts.
 * Służy dwóm celom:
 *   1. test dymny (tests/lessons.smoke.test.ts) ma na czym działać, zanim powstaną prawdziwe lekcje,
 *   2. jest przykładem użycia kontraktu: kroki z losowością, animacja, predykcja, piaskownica z akcją,
 *      pułapka z pokazem, po jednym zadaniu każdego rodzaju, ściąga.
 *
 * Temat: wejścia do Tunelu na „Stacji" — część kończy się przycięciem obrazu.
 *
 * Najważniejsze zasady widoczne w kodzie:
 *   - stan to zwykłe dane, nigdy nie zmieniane w miejscu (każdy krok zwraca NOWY obiekt),
 *   - cała losowość z env.rng(strumień); ten sam strumień zawsze zaczyna od początku,
 *   - każda liczba na ekranie jest policzona ze stanu i sformatowana przez src/engine/format.ts.
 */
import { fmtFixed, fmtFraction, fmtInt, fmtPct } from '../../src/engine/format';
import { axisTicks, linearScale, logScale } from '../../src/engine/scales';
import type {
  ActorSpec,
  BlockItem,
  Demo,
  Env,
  Lesson,
  LiveFormula,
  ParamDef,
  PredictTask,
  Readout,
  SceneSpec,
  Sheet,
  Step,
  Task,
  Trap,
  Vec3,
} from '../../src/engine/types';

// ───────────────────────────── stan i losowanie ─────────────────────────────

export interface MiniState {
  /** Prawdziwa szansa przycięcia użyta do losowania. */
  chance: number;
  /** Wyniki kolejnych wejść: 1 = przycięcie, 0 = gładko. */
  outcomes: Uint8Array;
}

/** Strumień generatora dla wejść do Tunelu. */
const STREAM_ENTRIES = 1;
/** Strumienie 100, 101, … — po jednym na każdy „świat" w pokazie pułapki. */
const STREAM_WORLDS = 100;
/** Jak mocno wynik „klei się" do poprzedniego w trybie serii. */
const STICKINESS = 0.6;

const numberParam = (env: Env, id: string, fallback: number): number => {
  const v = env.params[id];
  return typeof v === 'number' ? v : fallback;
};

/**
 * Pierwsze `n` wejść. Zawsze losowane od początku strumienia, więc 100 wejść to te same
 * 10 wejść co wcześniej plus 90 nowych — dłuższy przebieg jest przedłużeniem krótszego.
 */
function drawOutcomes(env: Env, n: number, chance: number, streaks = false): Uint8Array {
  const rng = env.rng(STREAM_ENTRIES);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (streaks && i > 0 && rng.bool(STICKINESS)) out[i] = out[i - 1];
    else out[i] = rng.bool(chance) ? 1 : 0;
  }
  return out;
}

function countClipped(outcomes: Uint8Array, upTo: number = outcomes.length): number {
  let k = 0;
  for (let i = 0; i < upTo; i++) k += outcomes[i];
  return k;
}

// ───────────────────────────── obraz ─────────────────────────────

const BALL = 0.4;
const CHART_Z = -6;
const CHART_X: [number, number] = [-8, 8];
const CHART_HEIGHT = 8;
const MAX_ENTRIES = 1000;

/** Miejsce k-tego awatara w wieży: warstwy po 5 × 5 kulek. */
function towerPos(k: number, x0: number): Vec3 {
  const layer = Math.floor(k / 25);
  const within = k % 25;
  return [x0 + ((within % 5) - 2) * BALL, BALL / 2 + layer * BALL, (Math.floor(within / 5) - 2) * BALL];
}

function sceneFor(state: MiniState, shown: number, predicted?: number): SceneSpec {
  const n = Math.min(shown, state.outcomes.length);
  const clipped = countClipped(state.outcomes, n);
  const smooth = n - clipped;

  // dwie wieże: niebieska (gładko) i pomarańczowa (przycięcie)
  const balls: BlockItem[] = [];
  let b = 0;
  let o = 0;
  for (let i = 0; i < n; i++) {
    const isClipped = state.outcomes[i] === 1;
    balls.push({
      key: i,
      pos: isClipped ? towerPos(o++, 3) : towerPos(b++, -3),
      size: BALL * 0.9,
      color: isClipped ? 'orange' : 'blue',
      tags: [isClipped ? 'przyciecie' : 'gladko', 'wejscie'],
      info: `wejście ${fmtInt(i + 1)}: ${isClipped ? 'przycięcie' : 'gładko'}`,
    });
  }

  // wykres w głębi: odsetek przycięć do tej pory w funkcji liczby wejść (oś pozioma logarytmiczna)
  const x = logScale([1, MAX_ENTRIES], CHART_X);
  const y = linearScale([0, 1], [0, CHART_HEIGHT]);
  const points: Vec3[] = [];
  let running = 0;
  for (let i = 0; i < n; i++) {
    running += state.outcomes[i];
    points.push([x(i + 1), y(running / (i + 1)), CHART_Z]);
  }

  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'podloga', center: [0, 0, -1], size: [20, 14], normal: 'y', color: 'floor', opacity: 0.6 },
    { kind: 'blocks', id: 'awatary', shape: 'sphere', items: balls },
    {
      kind: 'axis',
      id: 'os-wejsc',
      from: [CHART_X[0], 0, CHART_Z],
      to: [CHART_X[1], 0, CHART_Z],
      ticks: axisTicks([1, MAX_ENTRIES], 4, fmtInt, 'log'),
      title: 'liczba wejść',
    },
    {
      kind: 'axis',
      id: 'os-czestosci',
      from: [CHART_X[0], 0, CHART_Z],
      to: [CHART_X[0], CHART_HEIGHT, CHART_Z],
      ticks: axisTicks([0, 1], 5, (v) => fmtPct(v)),
      title: 'odsetek przycięć do tej pory',
      tickDir: [-1, 0, 0],
      grid: { dir: [1, 0, 0], length: CHART_X[1] - CHART_X[0] },
    },
    {
      kind: 'lines',
      id: 'czestosc',
      series: [
        {
          key: 'prawda',
          points: [
            [CHART_X[0], y(state.chance), CHART_Z],
            [CHART_X[1], y(state.chance), CHART_Z],
          ],
          color: 'muted',
          dashed: true,
          width: 1,
        },
        { key: 'przebieg', points, color: 'orange', width: 2, tags: ['czestosc'] },
      ],
    },
    {
      kind: 'labels',
      id: 'liczniki',
      items: [
        { key: 'gladko', pos: [-3, -0.6, 2], text: `gładko: ${fmtInt(smooth)}`, color: 'blue', tags: ['gladko'] },
        { key: 'przyciecie', pos: [3, -0.6, 2], text: `przycięcie: ${fmtInt(clipped)}`, color: 'orange', tags: ['przyciecie'] },
        ...(predicted === undefined
          ? []
          : [{ key: 'predykcja', pos: [0, -1.4, 2] as Vec3, text: `Twoje przewidywanie: ${fmtInt(predicted)}`, style: 'muted' as const }]),
      ],
    },
  ];

  return {
    camera: { mode: 'persp', position: [0, 9, 20], target: [0, 4, -2], fov: 40 },
    actors,
    overlays: [
      {
        kind: 'table',
        id: 'podsumowanie',
        placement: 'corner',
        columns: ['wynik', 'liczba wejść'],
        rows: [
          { header: 'gładko', cells: [{ text: fmtInt(smooth), tag: 'gladko' }] },
          { header: 'przycięcie', cells: [{ text: fmtInt(clipped), tag: 'przyciecie', strong: true }] },
        ],
      },
    ],
    caption:
      n === 0
        ? 'Tunel czeka na pierwsze wejście.'
        : `${fmtInt(n)} wejść: ${fmtInt(clipped)} z przycięciem, ${fmtInt(smooth)} gładko.`,
  };
}

function frequencyFormula(outcomes: Uint8Array): LiveFormula[] {
  const n = outcomes.length;
  if (n === 0) return [];
  const clipped = countClipped(outcomes);
  const freq = clipped / n;
  return [
    {
      result: { label: 'częstość', value: freq, text: fmtFixed(freq, 2), tag: 'czestosc' },
      expr: [
        { label: 'liczba wejść z przycięciem', value: clipped, text: fmtInt(clipped), tag: 'przyciecie' },
        '/',
        { label: 'liczba wszystkich wejść', value: n, text: fmtInt(n), tag: 'wejscie' },
      ],
      note: `Czyli przycięcie zdarzyło się w ${fmtPct(freq)} wejść.`,
    },
  ];
}

// ───────────────────────────── kroki ─────────────────────────────

const lessonParams: ParamDef[] = [
  {
    id: 'szansa',
    label: 'Prawdziwa szansa przycięcia',
    help: 'Tę liczbę zna tylko generator. My widzimy same wejścia.',
    kind: 'slider',
    default: 0.3,
    min: 0.05,
    max: 0.95,
    step: 0.05,
    format: (v) => fmtPct(v),
  },
];

/** Krok „doprowadź do n wejść" — czysta funkcja: nowy obiekt stanu, stary nietknięty. */
const extendTo =
  (n: number) =>
  (state: MiniState, env: Env): MiniState => ({ ...state, outcomes: drawOutcomes(env, n, state.chance) });

const PREDICT_ID = 'mini-p1';

const predictHundred: PredictTask = {
  id: PREDICT_ID,
  kind: 'predykcja',
  title: 'Zgadnij, zanim klikniesz',
  prompt: 'Za chwilę do Tunelu wejdzie razem **100** awatarów. Ile wejść skończy się przycięciem?',
  input: { type: 'slider', min: 0, max: 100, step: 1, unit: 'przycięć' },
  hints: [
    'W pierwszej dziesiątce widać już, jak często zdarza się przycięcie.',
    'Jeśli szansa to 30%, to „zwykle" wypada około 30 na 100 — ale prawie nigdy dokładnie 30.',
    'Rozsądny strzał to 30 plus minus kilka. Odchyłka o 5 w jedną albo drugą stronę nikogo nie powinna dziwić.',
  ],
  explanation:
    'Szansa mówi, ile przycięć wypada **przeciętnie**. Pojedyncza setka prawie zawsze trochę od tej liczby odbiega.',
  reveal(answer, state) {
    const s = state as MiniState;
    const truth = countClipped(s.outcomes);
    const guess = typeof answer === 'number' ? answer : NaN;
    const off = Math.abs(guess - truth);
    const verdict = off <= 5 ? 'trafione' : off <= 12 ? 'blisko' : 'daleko';
    return {
      truthText: `${fmtInt(truth)} przycięć na ${fmtInt(s.outcomes.length)} wejść`,
      verdict,
      comment:
        verdict === 'trafione'
          ? `Różnica to tylko ${fmtInt(off)}. Przy szansie ${fmtPct(s.chance)} takie odchyłki od „równo ${fmtInt(s.chance * s.outcomes.length)}" są zwyczajne.`
          : `Różnica to ${fmtInt(off)}. Szansa ${fmtPct(s.chance)} podpowiada około ${fmtInt(s.chance * s.outcomes.length)} przycięć; reszta to przypadek.`,
    };
  },
  samples: { correct: 30, wrong: 90 },
};

const steps: Array<Step<MiniState>> = [
  {
    id: 'dziesiec',
    title: 'Dziesięć wejść',
    what: (s) =>
      `Wpuszczamy do Tunelu 10 awatarów. ${fmtInt(countClipped(s.outcomes))} z nich trafia na przycięcie (pomarańczowa wieża).`,
    why: 'Żeby mówić o szansie, trzeba najpierw policzyć, jak często coś się zdarza. To jest [[częstość]].',
    formulas: (s) => frequencyFormula(s.outcomes),
    apply: extendTo(10),
  },
  {
    id: 'sto',
    title: 'Sto wejść',
    what: (s) => `Dokładamy wejścia aż do 100. Odsetek przycięć wynosi teraz ${fmtPct(countClipped(s.outcomes) / s.outcomes.length)}.`,
    why: 'Dziesięć wejść to mało — wynik mocno skacze. Sprawdzamy, co się dzieje, gdy wejść jest więcej.',
    formulas: (s) => frequencyFormula(s.outcomes),
    predict: predictHundred,
    apply: extendTo(100),
    animate: {
      duration: 3,
      // Awatary wchodzą po kolei: w chwili t widać odpowiednią część nowych wejść.
      frame(prev, next, t) {
        const from = prev.outcomes.length;
        const shown = Math.round(from + (next.outcomes.length - from) * Math.min(1, Math.max(0, t)));
        return sceneFor(next, shown);
      },
    },
  },
  {
    id: 'tysiac',
    title: 'Tysiąc wejść',
    what: (s) =>
      `Przy ${fmtInt(s.outcomes.length)} wejściach linia częstości prawie się nie rusza: ${fmtFixed(countClipped(s.outcomes) / s.outcomes.length, 3)}.`,
    why: '**Prawdopodobieństwo** to wartość, do której zmierza częstość, gdy powtarzamy to samo bardzo wiele razy (*law of large numbers*).\n\nSuwakiem zmienisz prawdziwą szansę i zobaczysz, że linia zmierza w nowe miejsce.',
    formulas: (s) => frequencyFormula(s.outcomes),
    controls: ['szansa'],
    apply: extendTo(MAX_ENTRIES),
  },
];

// ───────────────────────────── piaskownica ─────────────────────────────

interface SandboxState extends MiniState {
  streaks: boolean;
  chart: 'wieze' | 'tabela';
}

const sandbox: Demo<SandboxState> = {
  intro: 'Zmień szansę i liczbę wejść. Sprawdź, jak długo trzeba czekać, aż częstość się uspokoi.',
  params: [
    lessonParams[0],
    {
      id: 'wejscia',
      label: 'Liczba wejść',
      kind: 'slider',
      default: 100,
      scale: 'log',
      values: [10, 100, 1000],
      format: fmtInt,
    },
    { id: 'serie', label: 'Przycięcia chodzą seriami', kind: 'toggle', default: false },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'wieze',
      options: [
        { value: 'wieze', label: 'Wieże i wykres' },
        { value: 'tabela', label: 'Sama tabela' },
      ],
    },
  ],
  init(env) {
    const chance = numberParam(env, 'szansa', 0.3);
    const streaks = env.params.serie === true;
    return {
      chance,
      streaks,
      chart: env.params.widok === 'tabela' ? 'tabela' : 'wieze',
      outcomes: drawOutcomes(env, numberParam(env, 'wejscia', 100), chance, streaks),
    };
  },
  view(state) {
    const spec = sceneFor(state, state.outcomes.length);
    if (state.chart !== 'tabela') return spec;
    return { ...spec, overlays: spec.overlays?.map((o) => ({ ...o, placement: 'full' as const })) };
  },
  formulas: (state) => frequencyFormula(state.outcomes),
  readouts(state): Readout[] {
    const n = state.outcomes.length;
    const clipped = countClipped(state.outcomes);
    return [
      { label: 'wejścia', text: fmtInt(n), value: n, tag: 'wejscie' },
      { label: 'przycięcia', text: fmtFraction(clipped, n), value: clipped, tag: 'przyciecie' },
      { label: 'częstość', text: fmtPct(clipped / n, 1), value: clipped / n, strong: true },
    ];
  },
  actions: [
    {
      id: 'jeszcze-100',
      label: 'Jeszcze 100 wejść',
      // Długie obliczenie w porcjach: po każdych 20 wejściach oddajemy stan pośredni do narysowania.
      *run(state, env) {
        const target = Math.min(MAX_ENTRIES, state.outcomes.length + 100);
        let current = state;
        while (current.outcomes.length + 20 < target) {
          current = { ...current, outcomes: drawOutcomes(env, current.outcomes.length + 20, current.chance, current.streaks) };
          yield current;
        }
        return { ...current, outcomes: drawOutcomes(env, target, current.chance, current.streaks) };
      },
    },
  ],
};

// ───────────────────────────── pułapka z pokazem ─────────────────────────────

const WORLDS = 20;
const BAND: [number, number] = [0.2, 0.4];

interface WorldsState {
  chance: number;
  entries: number;
  /** Częstość przycięć w każdym z równoległych światów. */
  freqs: number[];
}

const inBand = (f: number): boolean => f >= BAND[0] && f <= BAND[1];

const worldsDemo: Demo<WorldsState> = {
  intro: 'Dwadzieścia światów z tą samą szansą 30%. Każdy klocek to częstość policzona w jednym świecie.',
  params: [
    {
      id: 'wejscia',
      label: 'Liczba wejść w każdym świecie',
      kind: 'slider',
      default: 10,
      scale: 'log',
      values: [4, 10, 20, 50, 100, 200],
      format: fmtInt,
    },
  ],
  init(env) {
    const chance = 0.3;
    const entries = numberParam(env, 'wejscia', 10);
    const freqs: number[] = [];
    for (let w = 0; w < WORLDS; w++) {
      const rng = env.rng(STREAM_WORLDS + w); // osobny strumień na świat: zmiana jednego nie rusza pozostałych
      let clipped = 0;
      for (let i = 0; i < entries; i++) if (rng.bool(chance)) clipped += 1;
      freqs.push(clipped / entries);
    }
    return { chance, entries, freqs };
  },
  view(state) {
    const x = linearScale([0, 1], [-8, 8]);
    // światy o tej samej częstości układają się w słupek
    const stacked = new Map<number, number>();
    const items: BlockItem[] = state.freqs.map((f, w) => {
      const level = stacked.get(f) ?? 0;
      stacked.set(f, level + 1);
      return {
        key: w,
        pos: [x(f), 0.3 + level * 0.6, 0],
        size: 0.5,
        color: inBand(f) ? 'blue' : 'orange',
        tags: [inBand(f) ? 'w-pasie' : 'poza-pasem'],
        info: `świat ${fmtInt(w + 1)}: częstość ${fmtFixed(f, 2)}`,
      };
    });
    return {
      camera: { mode: 'ortho', position: [0, 4, 20], target: [0, 4, 0], viewHeight: 14 },
      actors: [
        {
          kind: 'plane',
          id: 'pas',
          center: [(x(BAND[0]) + x(BAND[1])) / 2, 5, -0.5],
          size: [x(BAND[1]) - x(BAND[0]), 10],
          normal: 'z',
          color: 'blueSoft',
          opacity: 0.25,
          outline: true,
        },
        { kind: 'blocks', id: 'swiaty', shape: 'box', items },
        {
          kind: 'axis',
          id: 'os-czestosci',
          from: [-8, 0, 0],
          to: [8, 0, 0],
          ticks: axisTicks([0, 1], 5, (v) => fmtFixed(v, 1)),
          title: 'częstość przycięć w jednym świecie',
        },
      ],
      caption: `${fmtInt(state.freqs.filter(inBand).length)} z ${fmtInt(WORLDS)} światów mieści się w pasie ${fmtFixed(BAND[0], 1)}–${fmtFixed(BAND[1], 1)}.`,
    };
  },
  readouts(state) {
    const inside = state.freqs.filter(inBand).length;
    return [
      { label: 'wejścia w każdym świecie', text: fmtInt(state.entries), value: state.entries },
      { label: 'światy w pasie', text: fmtFraction(inside, WORLDS), value: inside, strong: true },
      { label: 'najmniejsza częstość', text: fmtFixed(Math.min(...state.freqs), 2), value: Math.min(...state.freqs) },
      { label: 'największa częstość', text: fmtFixed(Math.max(...state.freqs), 2), value: Math.max(...state.freqs) },
    ];
  },
};

const traps: Trap[] = [
  {
    id: 'mala-proba',
    title: 'Mała próba',
    claim: 'Wczoraj 2 z 4 wejść miały przycięcie, więc szansa wzrosła do 50%.',
    body: 'Cztery wejścia to za mało, żeby odróżnić 30% od 50%. Przy szansie 30% wynik „2 z 4" zdarza się często — sam przypadek wystarcza.',
    watch: 'Ustaw 4 wejścia i zobacz, jak szeroko rozrzucone są światy. Potem ustaw 200.',
    demo: worldsDemo,
    fix: { lessonId: '6.3', text: 'Jak policzyć, ile wejść potrzeba' },
  },
  {
    id: 'pojedyncze-wejscie',
    title: 'Jedno wejście nie „ma 30%"',
    claim: 'To wejście miało 30% przycięcia.',
    body: 'Pojedyncze wejście kończy się przycięciem albo nie. 30% opisuje **skłonność** widoczną dopiero w wielu wejściach.',
  },
];

// ───────────────────────────── zadania (po jednym każdego rodzaju) ─────────────────────────────

const tasks: Task[] = [
  {
    id: 'mini-z1',
    kind: 'liczbowe',
    title: 'Policz częstość',
    prompt: 'Na 60 wejść do Tunelu 18 skończyło się przycięciem. Jaka jest częstość przycięć?',
    answer: 0.3,
    tolerance: 0.005,
    answerText: '0,30 (czyli 30%)',
    solution: [
      '`częstość = liczba wejść z przycięciem / liczba wszystkich wejść`',
      '`częstość = 18 / 60 = 0,30`',
    ],
    hints: [
      'Częstość to „jaka część wszystkich".',
      'Podziel liczbę wejść z przycięciem przez liczbę wszystkich wejść.',
      '18 / 60 = 0,30, czyli 30%.',
    ],
    explanation: 'Częstość to zwykłe dzielenie: ile pasujących przez ile wszystkich.',
    samples: { correct: '18/60', wrong: '0,18' },
  },
  {
    id: 'mini-z2',
    kind: 'wybor',
    title: 'Co bardziej zaskakuje?',
    prompt: 'Szansa przycięcia to 30%. Który wynik powinien bardziej zdziwić?',
    options: [
      {
        id: 'a',
        text: '6 przycięć na 10 wejść',
        correct: false,
        why: 'Kusi, bo 60% to dwa razy więcej niż 30%. Ale w dziesięciu wejściach takie skoki zdarzają się co jakiś czas.',
      },
      {
        id: 'b',
        text: '600 przycięć na 1000 wejść',
        correct: true,
        why: 'Przy tysiącu wejść częstość trzyma się blisko 30%. Wynik 60% praktycznie nie zdarza się przypadkiem.',
      },
      {
        id: 'c',
        text: 'Oba tak samo — w obu jest 60%',
        correct: false,
        why: 'Ten sam odsetek znaczy co innego przy 10 i przy 1000 wejść: mała próba skacze, duża nie.',
      },
    ],
    hints: [
      'Przypomnij sobie, jak zachowywała się linia częstości na początku i na końcu.',
      'Im więcej wejść, tym bliżej 30% trzyma się częstość.',
      'Bardziej zaskakuje 600 na 1000: przy tylu wejściach odchyłka o 30 punktów procentowych jest praktycznie niemożliwa.',
    ],
    explanation: 'Ta sama odchyłka w procentach jest zwyczajna w małej próbie i niezwykła w dużej.',
    samples: { correct: ['b'], wrong: ['a'] },
  },
  {
    id: 'mini-z3',
    kind: 'predykcja',
    title: 'Dwadzieścia światów',
    prompt: 'W dwudziestu światach szansa przycięcia jest identyczna: 30%. W każdym liczymy częstość z 10 wejść. Czy wszystkie światy pokażą tę samą częstość?',
    input: {
      type: 'choice',
      options: [
        { id: 'tak', text: 'Tak — szansa jest ta sama, więc częstość też' },
        { id: 'nie', text: 'Nie — częstości będą się różnić' },
      ],
    },
    demo: worldsDemo,
    reveal(answer, state) {
      const s = state as WorldsState;
      const distinct = new Set(s.freqs).size;
      const truth = distinct === 1 ? 'tak' : 'nie';
      return {
        truthText: `${fmtInt(distinct)} różnych częstości: od ${fmtFixed(Math.min(...s.freqs), 2)} do ${fmtFixed(Math.max(...s.freqs), 2)}`,
        verdict: answer === truth ? 'trafione' : 'daleko',
        comment: 'Ta sama szansa nie oznacza tego samego wyniku. Przy 10 wejściach przypadek rozrzuca częstości szeroko.',
      };
    },
    hints: [
      'Szansa to skłonność, a nie obietnica wyniku.',
      'W dziesięciu wejściach może wypaść 1 przycięcie, a może 5 — oba wyniki są zwyczajne.',
      'Nie. Światy pokażą różne częstości, choć szansa jest wszędzie ta sama.',
    ],
    explanation: 'Częstość z małej próby to prawdziwa szansa plus przypadek. Przypadek w każdym świecie jest inny.',
    samples: { correct: 'nie', wrong: 'tak' },
  },
  {
    id: 'mini-z4',
    kind: 'manipulacja',
    title: 'Zwęź rozrzut',
    prompt: 'Ustaw liczbę wejść tak, żeby co najmniej **18 z 20** światów pokazało częstość między 0,2 a 0,4.',
    demo: worldsDemo,
    check(state) {
      const s = state as WorldsState;
      const inside = s.freqs.filter(inBand).length;
      return {
        ok: inside >= 18,
        status: `Teraz ${fmtInt(inside)} z ${fmtInt(WORLDS)} światów mieści się w pasie (przy ${fmtInt(s.entries)} wejściach).`,
      };
    },
    hints: [
      'Rozrzut częstości zależy od liczby wejść.',
      'Im więcej wejść w każdym świecie, tym ciaśniej światy skupiają się wokół 0,3.',
      'Ustaw suwak na 200 wejść — wtedy wszystkie światy mieszczą się w pasie.',
    ],
    explanation: 'Więcej wejść = węższy rozrzut częstości. To dlatego duże próby są wiarygodniejsze.',
    samples: { correct: { wejscia: 200 }, wrong: { wejscia: 4 } },
  },
  {
    id: 'mini-z5',
    kind: 'kolejnosc',
    title: 'Jak policzyć częstość',
    prompt: 'Ułóż kroki w kolejności, w jakiej trzeba je wykonać.',
    items: [
      { id: 'zbierz', text: 'Zapisz wynik każdego wejścia', why: 'Bez danych nie ma czego liczyć.' },
      { id: 'policz', text: 'Policz wejścia z przycięciem i wszystkie wejścia', why: 'To dwa składniki wzoru.' },
      { id: 'podziel', text: 'Podziel pierwszą liczbę przez drugą', why: 'Dopiero dzielenie daje częstość.' },
    ],
    hints: [
      'Zacznij od tego, bez czego nic nie da się policzyć.',
      'Najpierw dane, potem liczenie sztuk.',
      'Zapisz wyniki → policz przycięcia i wszystkie wejścia → podziel.',
    ],
    explanation: 'Częstość to ostatni krok: dzielenie dwóch wcześniej policzonych liczb.',
    samples: { correct: ['zbierz', 'policz', 'podziel'], wrong: ['podziel', 'zbierz', 'policz'] },
  },
  {
    id: 'mini-z6',
    kind: 'znajdz-blad',
    title: 'Wniosek analityka',
    prompt: 'Wskaż fragment, w którym rozumowanie się psuje.',
    context: 'Zwykle przycięcie zdarza się w 30% wejść do Tunelu.',
    segments: [
      { id: 's1', text: 'Wczoraj 2 z 4 wejść miały przycięcie,', isError: false, why: 'To tylko opis danych — jest w porządku.' },
      { id: 's2', text: 'czyli częstość wyniosła 50%,', isError: false, why: 'Rachunek się zgadza: 2 / 4 = 0,5.' },
      {
        id: 's3',
        text: 'więc szansa przycięcia wzrosła z 30% do 50%.',
        isError: true,
        why: 'Cztery wejścia to za mało. Przy szansie 30% wynik 2 z 4 zdarza się często bez żadnej zmiany.',
      },
    ],
    correctReasoning: 'Częstość z 4 wejść wyniosła 50%, ale tak mała próba nie pozwala stwierdzić, że szansa się zmieniła. Trzeba zebrać więcej wejść.',
    hints: [
      'Odróżnij to, co policzono, od tego, co z tego wywnioskowano.',
      'Dwa pierwsze fragmenty to opis i rachunek. Błąd jest we wniosku.',
      'Błędny jest ostatni fragment: częstość z małej próby to jeszcze nie szansa.',
    ],
    explanation: 'Częstość z małej próby mocno skacze, więc sama nie dowodzi zmiany szansy.',
    samples: { correct: ['s3'], wrong: ['s2'] },
  },
  {
    id: 'mini-z7',
    kind: 'dobierz-metode',
    title: 'Częstość czy szansa?',
    prompt: 'Do każdej sytuacji dobierz właściwe słowo.',
    options: [
      { id: 'czestosc', label: 'częstość (policzona z danych)' },
      { id: 'szansa', label: 'szansa (skłonność, do której zmierza częstość)' },
    ],
    scenarios: [
      { id: 'sc1', text: '„W zeszłym tygodniu przycięcie wystąpiło w 212 z 700 wejść."', correct: 'czestosc', why: 'To liczba policzona z konkretnych wejść.' },
      { id: 'sc2', text: '„Ten build ma skłonność do przycinania mniej więcej w co trzecim wejściu."', correct: 'szansa', why: 'Mowa o skłonności, a nie o konkretnym zestawie wejść.' },
    ],
    hints: [
      'Zapytaj: czy to zdanie opisuje konkretne dane?',
      'Częstość zawsze ma za sobą policzone sztuki. Szansa opisuje to, czego się spodziewamy.',
      'Pierwsze zdanie to częstość (212 z 700), drugie to szansa (skłonność buildu).',
    ],
    explanation: 'Częstość liczymy, o szansie wnioskujemy.',
    samples: { correct: { sc1: 'czestosc', sc2: 'szansa' }, wrong: { sc1: 'szansa', sc2: 'szansa' } },
  },
  {
    id: 'mini-z8',
    kind: 'studium',
    title: 'Studium: raport z Tunelu',
    prompt: 'Przejdź kolejne etapy.',
    intro: 'Dostajesz raport: w poniedziałek 3 przycięcia na 5 wejść, w cały tydzień 150 na 500.',
    hints: [
      'Każdy etap ma własne podpowiedzi.',
      'Najpierw policz, potem oceń, której liczbie można ufać.',
      'Częstość tygodniowa to 150 / 500 = 0,30; poniedziałkowa pochodzi z zaledwie 5 wejść.',
    ],
    explanation: 'Tę samą metrykę policzoną z małej i z dużej próby trzeba czytać inaczej.',
    stages: [
      {
        id: 'mini-z8a',
        kind: 'liczbowe',
        title: 'Etap 1: częstość tygodniowa',
        prompt: 'Jaka jest częstość przycięć w całym tygodniu (150 na 500)?',
        answer: 0.3,
        tolerance: 0.005,
        answerText: '0,30',
        solution: ['`częstość = 150 / 500 = 0,30`'],
        hints: ['Jaka część wszystkich?', 'Podziel 150 przez 500.', '150 / 500 = 0,30.'],
        explanation: 'Dzielimy liczbę przycięć przez liczbę wszystkich wejść.',
        samples: { correct: '30%', wrong: '0,6' },
      },
      {
        id: 'mini-z8b',
        kind: 'wybor',
        title: 'Etap 2: której liczbie ufać?',
        prompt: 'Która liczba lepiej opisuje skłonność Tunelu do przycięć?',
        multiple: false,
        options: [
          { id: 'pon', text: 'Poniedziałkowa: 60%', correct: false, why: 'Pochodzi z 5 wejść — przy tak małej próbie wynik skacze.' },
          { id: 'tydz', text: 'Tygodniowa: 30%', correct: true, why: '500 wejść daje częstość bliską prawdziwej szansie.' },
        ],
        hints: ['Porównaj liczbę wejść.', 'Większa próba skacze mniej.', 'Tygodniowa, bo opiera się na 500 wejściach.'],
        explanation: 'Im więcej wejść, tym bliżej szansy leży częstość.',
        samples: { correct: ['tydz'], wrong: ['pon'] },
      },
    ],
  },
];

// ───────────────────────────── ściąga ─────────────────────────────

const sheet: Sheet = {
  words: [
    { name: 'częstość', formula: 'liczba pasujących / liczba wszystkich', note: 'Liczona z danych.' },
    { name: 'prawdopodobieństwo', formula: 'wartość, do której zmierza częstość przy wielu powtórzeniach' },
  ],
  symbols: [{ tex: '\\hat{p} = \\frac{k}{n}', words: 'częstość = liczba pasujących / liczba wszystkich' }],
  english: [
    { pl: 'częstość', en: 'relative frequency' },
    { pl: 'prawdopodobieństwo', en: 'probability' },
  ],
  python: [
    {
      title: 'Częstość z listy wyników',
      code: 'przyciecia = [1, 0, 0, 1, 0, 0, 0, 1, 0, 0]\nczestosc = sum(przyciecia) / len(przyciecia)\nprint(czestosc)  # 0.3',
    },
  ],
  sql: [
    {
      title: 'Częstość w BigQuery',
      code: 'SELECT COUNTIF(przyciecie) / COUNT(*) AS czestosc\nFROM stacja.wejscia\nWHERE strefa = "Tunel";',
      note: '`COUNTIF` liczy wiersze spełniające warunek.',
    },
  ],
  csharp: [
    {
      title: 'Częstość w C#',
      code: 'bool[] przyciecia = { true, false, false, true, false };\ndouble czestosc = przyciecia.Count(p => p) / (double)przyciecia.Length;',
    },
  ],
  links: [{ label: 'Prawdopodobieństwo jako częstość', lessonId: '2.1' }],
};

// ───────────────────────────── lekcja ─────────────────────────────

const miniLesson: Lesson<MiniState> = {
  id: 'mini',
  title: 'Lekcja-atrapa: częstość przycięć w Tunelu',
  part: 0,
  level: 'rdzeń',
  requires: [],
  question: (s) =>
    `Przy wejściu do Tunelu czasem jest przycięcie obrazu. Ktoś mówi: „szansa przycięcia to ${fmtPct(s.chance)}". Co to zdanie obiecuje?`,
  params: lessonParams,
  setup: (env) => ({ chance: numberParam(env, 'szansa', 0.3), outcomes: new Uint8Array(0) }),
  steps,
  view(state, env) {
    // Odpowiedź na predykcję służy WYŁĄCZNIE do rysowania — stan od niej nie zależy.
    const predicted = env.answers[PREDICT_ID];
    return sceneFor(state, state.outcomes.length, typeof predicted === 'number' ? predicted : undefined);
  },
  sandbox,
  traps,
  tasks,
  sheet,
};

export default miniLesson;
