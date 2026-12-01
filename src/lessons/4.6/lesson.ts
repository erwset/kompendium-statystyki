/**
 * LEKCJA 4.6 „Słabe niskie bity” — reszta z dzielenia przez 2, 4, 8, … to mały generator na zegarze 2, 4, 8, …;
 * `stan % 6` dziedziczy parzystość; naprawa: liczba z górnej części stanu.
 *
 * Układ plików: model.ts (obliczenia, stałe), scene.ts (taśma, tabela par, pas botów), lesson.ts (ten plik: stan,
 * sześć kroków, obraz, animacja kroku 4), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Wszystkie liczby kroków są stałe — to temat lekcji (ziarno generatora 2026 to stała lekcji, nie `env.seed`).
 * Od ziarna kompendium zależy tylko krok 6: sprawdzenie na innym ziarnie generatora (`otherSeed`).
 */
import { ease, phase } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList, fmtPct } from '../../engine/format';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BOTS,
  DIVS,
  GEN,
  HALF,
  HIGH_FIRST,
  K_STEP,
  LOW_STATS,
  MAIN,
  MINSTD,
  MINSTD_SHOWN,
  PAIRS_ALL,
  PRED_DIGIT,
  ROWS,
  RUN_HIGH,
  RUN_MOD,
  SEED,
  STEP_ORDER,
  STRIP,
  TAPE,
  TOP_STATS,
  TOY,
  TOY_DIGITS,
  TOY_DIGIT_PERIOD,
  TOY_TAPE,
  ZONE_N,
  ZONE_NAMES,
  aMod,
  cMod,
  otherRuns,
  otherSeed,
  pairCounts,
  pairStats,
  periodOf,
  residues,
  stepNo,
  zoneCounts,
  type StepId,
  type ZoneRun,
} from './model';
import { sandbox } from './sandbox';
import {
  compose,
  emptyPiece,
  fadeScene,
  legend,
  mergePieces,
  niceMax,
  pairGrid,
  strip,
  tapeActors,
  type GridLook,
  type Piece,
  type ResidueColumn,
} from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Wykładnik k z suwaka kroku 3 (dzielnik 2^k). */
  k: number;
  /** Ziarno generatora z kroku 6 (inne niż 2026, z ziarna kompendium); przed krokiem 6 — null. */
  other: number | null;
}

export const PREDICT_DIGIT = '4.6-p-cyfra';
export const PREDICT_ZONES = '4.6-p-strefy';

const sliderK = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= K_STEP.min && v <= K_STEP.max ? v : K_STEP.def);
const setup = (): State => ({ phase: 'pytanie', k: K_STEP.def, other: null });

// ───────────────────────────── liczby i teksty wspólne ─────────────────────────────

const EVEN_ZONES = fmtList(ZONE_NAMES.filter((_, i) => i % 2 === 0));
const ODD_ZONES = fmtList(ZONE_NAMES.filter((_, i) => i % 2 === 1));
const CELLS = ZONE_N * ZONE_N;
/** Komórki „ta sama parzystość” w jednej połowie tabeli: (liczba stref / 2)². */
const EMPTY_HALF = (ZONE_N / 2) ** 2;
const cellsText = (n: number): string => fmtCount(n, 'komórka', 'komórki', 'komórek');
const histRange = (r: ZoneRun): string => `od ${fmtInt(Math.min(...r.hist))} do ${fmtInt(Math.max(...r.hist))}`;
const botsText = (n: number): string => fmtCount(n, 'bot', 'boty', 'botów');
const toyRecipe = `(${fmtInt(TOY.a)} × stan + ${fmtInt(TOY.c)}) modulo ${fmtInt(TOY.m)}`;
const term = (label: string, value: number, tag?: string, text: string = fmtInt(value)) => ({ label, value, text, ...(tag ? { tag } : {}) });
const pct = (x: number, d = 2): string => fmtPct(x, d);

// ───────────────────────────── obraz ─────────────────────────────

const GRID = { yTop: 4.0, histH: 3.2 };
/** Krok 4: jedna tabela, pas botów z lewej. */
const G4 = { ...GRID, x0: -4.2, pitch: 1.75 };
/** Kroki 5–6: dwie tabele obok siebie. */
const G5A = { ...GRID, x0: -9.5, pitch: 1.6 };
const G5B = { ...GRID, x0: 2.8, pitch: 1.6 };

function gridOf(id: string, run: ZoneRun, count: number, at: { x0: number; yTop: number; pitch: number; histH: number }, title: string, rowHeaders: boolean, pairMax: number, histMax: number): Piece {
  const look: GridLook = {
    id,
    ...at,
    n: ZONE_N,
    pairs: pairCounts(run.zones, ZONE_N, count),
    pairMax,
    hist: zoneCounts(run.zones, ZONE_N, count),
    histMax,
    title,
    rowHeaders,
  };
  return pairGrid(look);
}

/** Podpisy pod tabelą: pary parzysta → parzysta i puste komórki dla `count` pierwszych botów. */
function gridStats(key: string, run: ZoneRun, count: number, x: number, y: number): Piece {
  const st = pairStats(pairCounts(run.zones, ZONE_N, count), ZONE_N);
  const piece = emptyPiece();
  piece.labels.push(
    ...legend(
      [
        { text: `parzysta → parzysta: ${fmtInt(st.evenEven)} z ${fmtInt(st.pairs)}`, color: st.evenEven === 0 ? 'orange' : 'blue' },
        { text: `puste komórki: ${fmtInt(st.empty)} z ${fmtInt(CELLS)}`, color: st.empty === 0 ? 'blue' : 'orange' },
      ],
      x,
      y,
      0.75,
      key,
    ),
  );
  return piece;
}

const maxCell = (...runs: ZoneRun[]): number => Math.max(...runs.flatMap((r) => r.pairs));
const maxHist = (...runs: ZoneRun[]): number => niceMax(Math.max(...runs.flatMap((r) => r.hist)));

/** Pas 20 botów z lewej i tabela par `stan % 6` z histogramem; `stripShown` botów na pasie, `count` botów w tabeli. */
function zonesScene(stripShown: number, count: number): SceneSpec {
  const pairMax = maxCell(RUN_MOD);
  const piece = mergePieces(
    strip(RUN_MOD.zones.slice(0, STRIP), stripShown),
    gridOf('a', RUN_MOD, count, G4, `strefa = stan % ${ZONE_N}, ${fmtCount(count, 'bot', 'boty', 'botów')}`, true, pairMax, maxHist(RUN_MOD)),
    gridStats('st', RUN_MOD, count, G4.x0, -7.5),
  );
  piece.labels.push(
    ...legend(
      [
        { text: `niebieski klocek: strefa parzysta (${EVEN_ZONES})`, color: 'blue' },
        { text: `szary klocek: strefa nieparzysta (${ODD_ZONES})`, color: 'muted' },
        { text: 'pomarańczowy obrys w tabeli: komórka bez ani jednej pary', color: 'orange' },
      ],
      G4.x0,
      -9.3,
      0.75,
      'leg',
    ),
  );
  return compose(piece, `Pas: pierwsze ${botsText(STRIP)} i ich strefy. Tabela: wiersz to strefa bota, kolumna — strefa następnego bota, słupek — liczba takich par.`);
}

/** Dwie tabele par obok siebie dla jednego przebiegu: reszta (a) i górna część (b). */
function twinScene(runA: ZoneRun, runB: ZoneRun, extra: Piece, caption: string): SceneSpec {
  const pairMax = maxCell(runA, runB);
  const histMax = maxHist(runA, runB);
  const piece = mergePieces(
    gridOf('a', runA, BOTS, G5A, `reszta: stan % ${ZONE_N}`, true, pairMax, histMax),
    gridOf('b', runB, BOTS, G5B, 'górna część stanu', false, pairMax, histMax),
    gridStats('sa', runA, BOTS, G5A.x0, -6.9),
    gridStats('sb', runB, BOTS, G5B.x0, -6.9),
    extra,
  );
  return compose(piece, caption);
}

function bitsLines(): Piece {
  const piece = emptyPiece();
  piece.labels.push(
    ...legend(
      [
        { text: `najwyższy bit stanu: ${pct(TOP_STATS.ones / BOTS)} jedynek, ${fmtInt(TOP_STATS.runs)} serii (uczciwie ok. ${fmtInt(BOTS / 2)})`, color: 'blue' },
        { text: `najniższy bit (reszta z 2): ${pct(LOW_STATS.ones / BOTS)} jedynek, ${fmtInt(LOW_STATS.runs)} serii`, color: 'orange' },
      ],
      G5A.x0,
      -8.6,
      0.75,
      'bity',
    ),
  );
  return piece;
}

function minstdRow(): Piece {
  const piece = emptyPiece();
  const x0 = -5.6;
  piece.labels.push({ key: 'min-tytul', pos: [-12.2, -9.35, 0], text: `minstd, ziarno ${fmtInt(MINSTD.seed)}: reszta z 2`, style: 'normal', anchor: 'left', keepLit: true });
  MINSTD_SHOWN.forEach((b, i) => {
    piece.blocks.push({ key: `min-${i}`, pos: [x0 + 3.9 + i * 1.0, -9.35, 0], size: [0.82, 0.8, 0.2], color: b === 1 ? 'blue' : 'neutral', tags: ['minstd'], info: `wynik ${fmtInt(i + 1)}: ${b}` });
    piece.labels.push({ key: `min-v-${i}`, pos: [x0 + 3.9 + i * 1.0, -9.35, 0.3], text: String(b), style: 'normal', tags: ['minstd'] });
  });
  return piece;
}

function view(s: State, env: Env): SceneSpec {
  switch (s.phase) {
    case 'pytanie': {
      const piece = strip(RUN_MOD.zones.slice(0, STRIP), STRIP);
      piece.labels.push(
        ...legend(
          [
            { text: `niebieski klocek: strefa parzysta (${EVEN_ZONES})`, color: 'blue' },
            { text: `szary klocek: strefa nieparzysta (${ODD_ZONES})`, color: 'muted' },
          ],
          -5.6,
          8.6,
        ),
      );
      return compose(piece, `Pierwsze ${botsText(STRIP)} z przebiegu symulatora i ich strefy. Kolor klocka mówi tylko, czy numer strefy jest parzysty.`);
    }
    case 'cyfra': {
      const t = tapeActors({
        title: `generator-zabawka, ziarno ${fmtInt(TOY.seed)}`,
        stateHeader: 'stan',
        states: TOY_TAPE.map(fmtInt),
        group: 'ostatnia cyfra',
        columns: [{ key: 'd10', header: 'cyfra', values: TOY_DIGITS, period: TOY_DIGIT_PERIOD }],
        focus: 0,
      });
      return compose({ ...t, planes: [] }, `Taśma ${fmtInt(TOY.rows)} stanów (pierwszy wiersz to ziarno) i ich ostatnie cyfry. Pomarańczowa klamra obejmuje kawałek, który potem się powtarza.`);
    }
    case 'parzystosc': {
      const t = tapeActors({
        title: `norma C, ziarno ${fmtInt(SEED)}`,
        stateHeader: 'stan',
        states: TAPE.map(fmtInt),
        group: 'reszta z dzielenia przez:',
        columns: [{ key: 'd2', header: 'z 2', values: residues(2), period: periodOf(2) }],
        focus: 0,
      });
      return compose({ ...t, planes: [] }, `Pierwsze ${fmtInt(ROWS)} stanów generatora z normy C i ich reszta z 2. Klocki poza klamrą to powtórka kawałka objętego klamrą.`);
    }
    case 'reszty': {
      const k = s.k;
      const d = 2 ** k;
      const dk = residues(d);
      const columns: ResidueColumn[] = [
        ...DIVS.map((x) => ({ key: `d${x}`, header: `z ${fmtInt(x)}`, values: residues(x), period: periodOf(x) })),
        { key: 'dk', header: `z ${fmtInt(d)}`, values: dk, period: periodOf(d), width: Math.max(...dk) >= 100 ? 1.8 : undefined },
      ];
      const t = tapeActors({ title: `norma C, ziarno ${fmtInt(SEED)}`, stateHeader: 'stan', states: TAPE.map(fmtInt), group: 'reszta z dzielenia przez:', columns, focus: 0 });
      return compose({ ...t, planes: [] }, `Reszty z 2, 4 i 8 oraz z dzielnika ${fmtInt(d)} ustawionego suwakiem. Pod każdą kolumną okres: po ilu wierszach reszty zaczynają się powtarzać.`);
    }
    case 'strefy':
      return zonesScene(STRIP, BOTS);
    case 'naprawa':
      return twinScene(RUN_MOD, RUN_HIGH, bitsLines(), 'Lewa tabela: reszta z dzielenia przez 6, prawa: strefa z górnej części stanu. Te same boty, ten sam generator.');
    case 'odpowiedz': {
      const o = otherRuns(s.other ?? otherSeed(env));
      return twinScene(o.mod, o.high, minstdRow(), `Te same dwa przepisy na innym ziarnie generatora (${fmtInt(s.other ?? 0)}). Pod spodem kontrast: generator minstd z zakresem będącym liczbą pierwszą.`);
    }
  }
}

// ───────────────────────────── wzory ─────────────────────────────

const DIGIT_RAW = (TOY.a % TOY.base) * PRED_DIGIT.from + (TOY.c % TOY.base);

const lastDigitFormulas = (): LiveFormula[] => [
  {
    result: term('rachunek', DIGIT_RAW, 'cyfra'),
    expr: [term('ostatnia cyfra mnożnika', TOY.a % TOY.base), '×', term('ostatnia cyfra stanu', PRED_DIGIT.from, 'cyfra'), '+', term('ostatnia cyfra przyrostu', TOY.c % TOY.base)],
  },
  {
    result: term('ostatnia cyfra nowego stanu', PRED_DIGIT.answer, 'cyfra'),
    expr: ['ostatnia cyfra (', term('rachunek', DIGIT_RAW, 'cyfra'), ')'],
    note: `Przykład z taśmy: ${fmtInt(TOY.a)} × ${fmtInt(TOY.seed)} + ${fmtInt(TOY.c)} = ${fmtInt(TOY.a * TOY.seed + TOY.c)}, po modulo ${fmtInt(TOY.m)} zostaje ${fmtInt(TOY_TAPE[1])}. Ostatnia cyfra stanu ${fmtInt(TOY.seed)} to ${PRED_DIGIT.from}, a nowego stanu ${fmtInt(TOY_TAPE[1])} to ${PRED_DIGIT.answer}.`,
  },
  { result: term('okres ostatniej cyfry', TOY_DIGIT_PERIOD, 'powtorka'), expr: [term('liczba cyfr na zegarze', TOY.base)], note: 'Zegar ma tyle miejsc, ile jest cyfr, i ostatnia cyfra obiega je wszystkie.' },
];

const parityFormulas = (): LiveFormula[] => {
  const raw = (aMod(2) * TAPE[0] % 2) + cMod(2);
  return [
    {
      result: term('rachunek', raw, 'reszta'),
      expr: [term('mnożnik modulo 2', aMod(2)), '×', term('reszta z 2 stanu', TAPE[0] % 2, 'reszta'), '+', term('przyrost modulo 2', cMod(2))],
    },
    {
      result: term('reszta z 2 nowego stanu', TAPE[1] % 2, 'reszta'),
      expr: [term('rachunek', raw, 'reszta'), 'modulo', term('dzielnik', 2)],
      note: `Sprawdzenie na taśmie: stan ${fmtInt(TAPE[1])} ma resztę z 2 równą ${TAPE[1] % 2}.`,
    },
  ];
};

const residueFormulas = (s: State): LiveFormula[] => {
  const raw = aMod(8) * (TAPE[0] % 8) + cMod(8);
  const d = 2 ** s.k;
  return [
    {
      result: term('rachunek', raw, 'reszta'),
      expr: [term('mnożnik modulo 8', aMod(8)), '×', term('reszta z 8 stanu', TAPE[0] % 8, 'reszta'), '+', term('przyrost modulo 8', cMod(8))],
    },
    {
      result: term('reszta z 8 nowego stanu', TAPE[1] % 8, 'reszta'),
      expr: [term('rachunek', raw, 'reszta'), 'modulo', term('dzielnik', 8)],
      note: `Zgadza się z taśmą: stan ${fmtInt(TAPE[1])} ma resztę z 8 równą ${TAPE[1] % 8}.`,
    },
    {
      result: term(`okres reszty z ${fmtInt(d)}`, periodOf(d), 'powtorka'),
      expr: [term('dzielnik 2^k', d)],
      note: `Reszta z ${fmtInt(d)} ma okres ${fmtInt(periodOf(d))}, czyli ${periodOf(d) === d ? 'dokładnie tyle, ile miejsc ma jej zegar' : 'mniej, niż miejsc ma jej zegar'}.`,
    },
  ];
};

const zoneFormulas = (): LiveFormula[] => [
  {
    result: term('strefa', MAIN[0] % ZONE_N, 'strefa'),
    expr: [term('stan pierwszego bota', MAIN[0]), 'modulo', term('liczba stref', ZONE_N)],
    note: `Pierwszy bot trafia do strefy ${fmtInt(MAIN[0] % ZONE_N)}: ${ZONE_NAMES[MAIN[0] % ZONE_N]}.`,
  },
  {
    result: term('reszta z 2 strefy', (MAIN[0] % ZONE_N) % 2, 'reszta'),
    expr: [term('strefa', MAIN[0] % ZONE_N, 'strefa'), 'modulo', term('dzielnik', 2)],
    note: `To ta sama reszta z 2, co stanu ${fmtInt(MAIN[0])}: ${MAIN[0] % 2}. Liczba 6 dzieli się przez 2, więc reszta z 6 niesie parzystość stanu.`,
  },
];

const fixFormulas = (): LiveFormula[] => [
  {
    result: term('wynik dzielenia', HIGH_FIRST.ratio, 'strefa', fmtFixed(HIGH_FIRST.ratio, 2)),
    expr: [term('stan pierwszego bota', HIGH_FIRST.state), '×', term('liczba stref', ZONE_N), '/', term('zakres generatora', GEN.modulus)],
  },
  {
    result: term('strefa', HIGH_FIRST.zone, 'strefa'),
    expr: ['część całkowita (', term('wynik dzielenia', HIGH_FIRST.ratio, 'strefa', fmtFixed(HIGH_FIRST.ratio, 2)), ')'],
    note: `Strefa ${fmtInt(HIGH_FIRST.zone)}: ${ZONE_NAMES[HIGH_FIRST.zone]}. Przy reszcie z 6 ten sam bot trafił do strefy ${fmtInt(MAIN[0] % ZONE_N)}.`,
  },
  {
    result: term('jedynki wśród najwyższych bitów', TOP_STATS.ones / BOTS, 'bit', pct(TOP_STATS.ones / BOTS)),
    expr: [term('jedynki', TOP_STATS.ones), '/', term('losowania', BOTS)],
  },
];

const answerFormulas = (s: State): LiveFormula[] => {
  const o = otherRuns(s.other ?? SEED).high.stats;
  const frac = o.evenEven / o.pairs;
  return [
    {
      result: term('udział par parzysta → parzysta', frac, 'strefa', pct(frac, 1)),
      expr: [term('pary parzysta → parzysta', o.evenEven), '/', term('wszystkie pary', o.pairs)],
      note: 'Uczciwe losowanie dałoby jedną czwartą: połowa botów ma strefę parzystą, a po parzystej przychodzi parzysta z szansą jednej drugiej.',
    },
  ];
};

// ───────────────────────────── predykcje ─────────────────────────────

const predictDigit: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_DIGIT,
  title: 'ostatnia cyfra następnego stanu',
  prompt: `W generatorze z lekcji 4.1 nowy stan = ${toyRecipe}. Stan kończy się cyfrą ${PRED_DIGIT.from}. **Na jaką cyfrę skończy się następny stan?** Wpisz cyfrę od 0 do 9.`,
  input: { type: 'number', min: 0, max: 9, step: 1, format: (v) => `cyfra ${fmtInt(v)}` },
  hints: [
    'Ostatnia cyfra wyniku zależy tylko od ostatnich cyfr liczb, które mnożysz i dodajesz. Resztę stanu możesz zignorować.',
    `Mnożnik ${fmtInt(TOY.a)} kończy się na ${TOY.a % TOY.base}, więc ostatnia cyfra iloczynu ${fmtInt(TOY.a)} × stan to po prostu ostatnia cyfra stanu. Zostaje dodać ${fmtInt(TOY.c)}.`,
    `ostatnia cyfra (${fmtInt(TOY.a)} × stan + ${fmtInt(TOY.c)}) = ostatnia cyfra (${TOY.a % TOY.base} × ${PRED_DIGIT.from} + ${fmtInt(TOY.c)}) = ostatnia cyfra (${fmtInt((TOY.a % TOY.base) * PRED_DIGIT.from + TOY.c)}) = ${PRED_DIGIT.answer}. Modulo ${fmtInt(TOY.m)} zostawia dwie ostatnie cyfry, więc ostatnia cyfra się nie zmienia.`,
  ],
  explanation: 'Ostatnia cyfra nowego stanu zależy wyłącznie od ostatniej cyfry starego stanu.',
  reveal(answer) {
    const a = Math.round(Number(answer));
    const truthText = `cyfra ${fmtInt(PRED_DIGIT.answer)}`;
    if (a === PRED_DIGIT.answer) return { truthText, verdict: 'trafione', comment: `Tak. ${TOY.a % TOY.base} × ${PRED_DIGIT.from} + ${fmtInt(TOY.c)} = ${PRED_DIGIT.answer}, a przykład z taśmy to ${fmtInt(TOY.seed)} → ${fmtInt(TOY_TAPE[1])}.` };
    if (a === PRED_DIGIT.wrong) return { truthText, verdict: 'daleko', comment: `Cyfra ${PRED_DIGIT.wrong} to początek iloczynu ${fmtInt(TOY.a)} × ${PRED_DIGIT.from} = ${fmtInt(TOY.a * PRED_DIGIT.from)}, a liczy się jego koniec. Do tego dochodzi jeszcze przyrost ${fmtInt(TOY.c)}.` };
    if (Math.abs(a - PRED_DIGIT.answer) === 1) return { truthText, verdict: 'blisko', comment: `Rozumowanie dobre, rachunek o jeden obok: ${TOY.a % TOY.base} × ${PRED_DIGIT.from} + ${fmtInt(TOY.c)} = ${PRED_DIGIT.answer}.` };
    return { truthText, verdict: 'daleko', comment: `Nowa ostatnia cyfra to ostatnia cyfra z (${TOY.a % TOY.base} × ${PRED_DIGIT.from} + ${fmtInt(TOY.c)}), czyli ${PRED_DIGIT.answer}. Reszty stanu nie trzeba znać.` };
  },
  samples: { correct: PRED_DIGIT.answer, wrong: PRED_DIGIT.wrong },
};

const predictZones: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_ZONES,
  title: 'puste komórki tabeli par',
  prompt: `Boty dostają strefę z przepisu strefa = stan % ${ZONE_N}, a stanem jest generator z normy C. Tabela par ma ${cellsText(CELLS)}: wiersz to strefa bota, kolumna — strefa następnego bota. Przez ${botsText(BOTS)} przechodzi ${fmtCount(PAIRS_ALL, 'para', 'pary', 'par')}. **Ile z ${fmtInt(CELLS)} komórek zostanie pustych, czyli nie dostanie ani jednej pary?** Wpisz liczbę od 0 do ${fmtInt(CELLS)}.`,
  input: { type: 'number', min: 0, max: CELLS, step: 1, format: cellsText },
  hints: [
    'Strefy idą na przemian trójkami. Które pary stref w ogóle mogą wtedy wystąpić?',
    'Po strefie parzystej zawsze przychodzi nieparzysta. Pusta zostaje każda komórka, w której obie strefy mają tę samą parzystość.',
    `parzysta → parzysta: ${ZONE_N / 2} × ${ZONE_N / 2} = ${cellsText(EMPTY_HALF)}, nieparzysta → nieparzysta: ${ZONE_N / 2} × ${ZONE_N / 2} = ${cellsText(EMPTY_HALF)}; razem ${fmtInt(EMPTY_HALF)} + ${fmtInt(EMPTY_HALF)} = ${fmtInt(2 * EMPTY_HALF)} z ${fmtInt(CELLS)}.`,
  ],
  explanation: `Reszta z ${ZONE_N} zdradza parzystość stanu, a ta zmienia się z każdym botem, więc pary dwóch stref tej samej parzystości nie występują wcale.`,
  reveal(answer) {
    const a = Math.round(Number(answer));
    const truth = RUN_MOD.stats.empty;
    const truthText = `${fmtInt(truth)} z ${fmtInt(CELLS)} komórek`;
    if (a === truth) return { truthText, verdict: 'trafione', comment: `Tak. Po strefie parzystej zawsze przychodzi nieparzysta i odwrotnie, więc puste są wszystkie komórki „ta sama parzystość”: ${fmtInt(EMPTY_HALF)} + ${fmtInt(EMPTY_HALF)}.` };
    if (a === 0) return { truthText, verdict: 'daleko', comment: 'Równy histogram mówi tylko, że każda strefa dostaje tyle samo botów. Tabela par patrzy, co po czym następuje, a tu rytm wyklucza całe pary stref.' };
    if (a === EMPTY_HALF) return { truthText, verdict: 'blisko', comment: `Dobrze, że parzysta → parzysta jest pusta. Ale tak samo pusta jest nieparzysta → nieparzysta: to drugie ${fmtInt(EMPTY_HALF)} komórek.` };
    return { truthText, verdict: 'daleko', comment: `Pusta zostaje każda komórka, w której obie strefy mają tę samą parzystość: ${fmtInt(EMPTY_HALF)} + ${fmtInt(EMPTY_HALF)} = ${fmtInt(truth)}.` };
  },
  samples: { correct: 2 * EMPTY_HALF, wrong: 0 },
};

// ───────────────────────────── animacja kroku 4 ─────────────────────────────

const FADE_END = 0.12;

function zonesFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  if (t < FADE_END) return fadeScene(view(prev, env), 1 - t / FADE_END);
  const p = ease((t - FADE_END) / (1 - FADE_END));
  return zonesScene(STRIP * phase(p, 0, 0.45), Math.round(BOTS * phase(p, 0.4, 1)));
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'cyfra',
    title: 'Ostatnia cyfra w generatorze z 4.1',
    predict: predictDigit,
    what: () =>
      `Wracamy do generatora z lekcji 4.1: nowy stan = ${toyRecipe}, ziarno ${fmtInt(TOY.seed)}. Taśma pokazuje ${fmtInt(TOY.rows)} kolejnych stanów (pierwszy wiersz to ziarno), a obok ich ostatnie cyfry: ${TOY_DIGITS.join(', ')}. Po ${fmtInt(TOY_DIGIT_PERIOD)} krokach ostatnie cyfry wracają i idą tak samo (pomarańczowa klamra „okres ${fmtInt(TOY_DIGIT_PERIOD)}”). To nie przypadek. Mnożnik ${fmtInt(TOY.a)} kończy się na 1, więc ostatnia cyfra iloczynu ${fmtInt(TOY.a)} × stan jest taka sama jak ostatnia cyfra stanu. Zostaje dodać ${fmtInt(TOY.c)}: **ostatnia cyfra nowego stanu = ostatnia cyfra (ostatnia cyfra stanu + ${fmtInt(TOY.c)})**. Ze stanu ${fmtInt(TOY.seed)}: ${PRED_DIGIT.from} + ${fmtInt(TOY.c)} = ${PRED_DIGIT.from + TOY.c}, więc nowy stan kończy się na ${PRED_DIGIT.answer}, i rzeczywiście ${fmtInt(TOY.seed)} → ${fmtInt(TOY_TAPE[1])}.`,
    why: () =>
      `Ostatnia cyfra zależy tylko od ostatniej cyfry, więc jest osobnym małym generatorem na zegarze ${fmtInt(TOY.base)}: sama wraca co ${fmtInt(TOY_DIGIT_PERIOD)} kroków, choć cały stan ma ${fmtInt(String(TOY.m - 1).length)} cyfry. Dlatego w lekcji 4.1 wyjściem była cyfra dziesiątek, a nie jedności. Komputer liczy w dwójkach, więc w prawdziwym generatorze zegar ${fmtInt(TOY.base)} zamieni się w zegar 2, czyli w parzystość. Pokazuje to następny krok.`,
    formulas: lastDigitFormulas,
    apply: (s) => ({ ...s, phase: 'cyfra' }),
  },
  {
    id: 'parzystosc',
    title: 'Parzystość w prawdziwym generatorze',
    what: () =>
      `Teraz generator z normy języka C: mnożnik ${fmtInt(GEN.multiplier)}, przyrost ${fmtInt(GEN.increment)}, zakres ${fmtInt(GEN.modulus)}, ziarno ${fmtInt(SEED)}. Taśma pokazuje jego pierwsze ${fmtInt(ROWS)} stanów, a w kolumnie obok resztę z dzielenia przez 2: ${residues(2).join(', ')}. Rytm jest ścisły: raz nieparzysty, raz parzysty. Powód: mnożnik i przyrost są nieparzyste. Nieparzysty × nieparzysty + nieparzysty = parzysty, a nieparzysty × parzysty + nieparzysty = nieparzysty. Słownie: **reszta z 2 nowego stanu = reszta z 2 (nieparzysty mnożnik × reszta z 2 stanu + nieparzysty przyrost)**. Taką „końcówkę” liczby nazywamy [[niskie bity|niskimi bitami]] (low-order bits): to reszty z dzielenia przez 2, 4, 8, … Odwrotnie, [[wysokie bity]] (high-order bits) to „początek” liczby: część całkowita z dzielenia przez dużą potęgę dwójki. Stan ${fmtInt(MAIN[0])} podzielony przez ${fmtInt(HALF)} daje ${fmtFixed(MAIN[0] / HALF, 2)}, czyli część całkowita to ${fmtInt(Math.floor(MAIN[0] / HALF))}.`,
    why: () =>
      `To, co w lekcji 4.1 było ostatnią cyfrą (zegar ${fmtInt(TOY.base)}), w generatorze z potęgą dwójki jest parzystością (zegar 2). Zostaje pytanie: czy reszta z 4 i z 8 zachowuje się podobnie? Następny krok sprawdza to na tej samej taśmie.`,
    formulas: parityFormulas,
    apply: (s) => ({ ...s, phase: 'parzystosc' }),
  },
  {
    id: 'reszty',
    title: 'Reszta z 4 i z 8',
    what: (s) =>
      `Dochodzą kolumny z resztami z 4 i z 8: ${residues(4).join(', ')} oraz ${residues(8).join(', ')}. Okres rośnie, ale dalej jest mały: ${fmtInt(periodOf(4))} i ${fmtInt(periodOf(8))}. Powód ten sam: zakres ${fmtInt(GEN.modulus)} dzieli się przez 8, więc reszta z 8 nowego stanu zależy tylko od reszty z 8 starego. Z reguły z lekcji 4.3 (resztę z iloczynu wolno liczyć z reszt): **reszta z 8 nowego stanu = (mnożnik modulo 8 × reszta z 8 + przyrost modulo 8) modulo 8**. Dla pierwszego rachunku: (${aMod(8)} × ${TAPE[0] % 8} + ${cMod(8)}) modulo 8 = ${aMod(8) * (TAPE[0] % 8) + cMod(8)} modulo 8 = ${TAPE[1] % 8}. To mały generator liniowy kongruencyjny na zegarze 8. Suwak „Wykładnik k” ustawia dzielnik 2^k w ostatniej kolumnie (2^k to iloczyn k dwójek; dla k = 3 to 2 × 2 × 2 = 8). Teraz k = ${fmtInt(s.k)}, dzielnik ${fmtInt(2 ** s.k)}, okres reszty ${fmtInt(periodOf(2 ** s.k))}.`,
    why: () =>
      `Każda reszta z potęgi dwójki jest takim zegarem, a zegar o 2^k miejscach ma najwyżej 2^k różnych stanów, więc okres reszty nie przekroczy 2^k. Im niżej w liczbie, tym krótszy rytm. Co to robi ze strefami, pokazuje następny krok.`,
    formulas: residueFormulas,
    controls: ['k'],
    apply: (s, env) => ({ ...s, phase: 'reszty', k: sliderK(env.params.k) }),
  },
  {
    id: 'strefy',
    title: 'Sześć stref',
    predict: predictZones,
    what: () =>
      `Boty dostają strefę z przepisu strefa = stan % ${ZONE_N}, czyli reszta z dzielenia stanu przez ${ZONE_N}. Pas z lewej: pierwsze ${botsText(STRIP)}. Niebieski klocek to strefa parzysta (${EVEN_ZONES}), szary — nieparzysta (${ODD_ZONES}), i kolory idą na przemian. Tabela z prawej liczy pary „strefa bota → strefa następnego bota” dla ${botsText(BOTS)}: wysokość słupka to liczba par, pomarańczowy obrys to komórka bez ani jednej pary. Pustych komórek jest ${fmtInt(RUN_MOD.stats.empty)} z ${fmtInt(CELLS)}, ułożonych w szachownicę, a parzysta → parzysta wypada ${fmtInt(RUN_MOD.stats.evenEven)} razy na ${fmtInt(RUN_MOD.stats.pairs)} par. Histogram nad tabelą jest równy: ${histRange(RUN_MOD)} botów na strefę. Powód: ${ZONE_N} = 2 × ${ZONE_N / 2}, więc reszta z ${ZONE_N} zdradza parzystość stanu, a ta skacze 1, 0, 1, 0.`,
    why: () =>
      `Wada niskich bitów przechodzi na każdą resztę z dzielenia przez liczbę parzystą, nie tylko na resztę z 2. Histogram jej nie widzi, bo liczy każdą strefę osobno, a rytm siedzi w tym, co po czym następuje. Czy da się to naprawić, nie ruszając generatora? Następny krok bierze liczbę z drugiego końca stanu.`,
    formulas: zoneFormulas,
    apply: (s) => ({ ...s, phase: 'strefy' }),
    animate: {
      duration: 6,
      lead: `Wpuszczamy ${botsText(STRIP)} na pas, a potem liczymy pary kolejnych botów w tabeli.`,
      frame: zonesFrame,
    },
  },
  {
    id: 'naprawa',
    title: 'Naprawa: wysokie bity',
    what: () =>
      `Zamiast reszty bierzemy liczbę z górnej części stanu, czyli z jego wysokich bitów: **strefa = część całkowita z (stan × liczba stref / zakres generatora)**. Dla pierwszego bota: część całkowita z (${fmtInt(HIGH_FIRST.state)} × ${fmtInt(ZONE_N)} / ${fmtInt(GEN.modulus)}) = część całkowita z (${fmtFixed(HIGH_FIRST.ratio, 2)}) = ${fmtInt(HIGH_FIRST.zone)}. Z prawej druga tabela par, już dla tego przepisu: wszystkie komórki są pełne (${fmtInt(CELLS - RUN_HIGH.stats.empty)} z ${fmtInt(CELLS)}), a parzysta → parzysta to ${fmtInt(RUN_HIGH.stats.evenEven)} z ${fmtInt(RUN_HIGH.stats.pairs)} par, czyli ok. jedna czwarta, jak przy uczciwym losowaniu. Histogram nadal jest równy (${histRange(RUN_HIGH)} botów na strefę). Odczyt najwyższego bitu (stan podzielony przez ${fmtInt(HALF)}, w dół: 0 albo 1): ${pct(TOP_STATS.ones / BOTS)} jedynek i ${fmtInt(TOP_STATS.runs)} serii. Seria to kawałek tej samej cyfry z rzędu, a przy uczciwym losowaniu wychodzi ich ok. ${fmtInt(BOTS / 2)}. Najniższy bit (reszta z 2) ma ${pct(LOW_STATS.ones / BOTS)} jedynek, ale aż ${fmtInt(LOW_STATS.runs)} serii, bo każda liczba jest inna niż poprzednia.`,
    why: () =>
      `Wysokie bity generatora liniowego kongruencyjnego mają okres bliski całemu zakresowi, więc nie ma w nich krótkiego rytmu. Stąd zasada: bierz liczbę z górnej części stanu. Java odcina 16 najniższych bitów stanu, a PCG (lekcja 4.11) odcina ich 27. Ostatni krok zbiera odpowiedź i sprawdza ją na innym ziarnie.`,
    formulas: fixFormulas,
    apply: (s) => ({ ...s, phase: 'naprawa' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const o = otherRuns(s.other ?? SEED);
      return `Rytm bierze się z reszty z dzielenia przez liczbę parzystą: **stan % ${ZONE_N} dziedziczy parzystość stanu**, a parzystość tego generatora zmienia się z każdym krokiem. Bez zmiany generatora wystarczy wziąć strefę z górnej części: strefa = część całkowita z (stan × ${fmtInt(ZONE_N)} / ${fmtInt(GEN.modulus)}), albo, gdy mamy liczbę od 0 do 1, część całkowita z (ułamek × ${fmtInt(ZONE_N)}) (lekcja 4.13). Sprawdzenie na innym ziarnie, ${fmtInt(s.other ?? 0)} (wylosowane z ziarna kompendium; w lekcji było ${fmtInt(SEED)}): reszta zostawia ${fmtInt(o.mod.stats.empty)} pustych komórek z ${fmtInt(CELLS)}, górna część ${fmtInt(o.high.stats.empty)}, a pary parzysta → parzysta to odpowiednio ${fmtInt(o.mod.stats.evenEven)} i ${fmtInt(o.high.stats.evenEven)} z ${fmtInt(o.mod.stats.pairs)}. Kontrast: generator minstd ma zakres ${fmtInt(MINSTD.params.modulus)}, czyli liczbę pierwszą, więc jego reszta z 2 nie tworzy własnego zegara. Od ziarna ${fmtInt(MINSTD.seed)} daje ${MINSTD_SHOWN.join(', ')}: bez rytmu.`;
    },
    why: () =>
      `Reguła praktyczna: nie bierz reszty z dzielenia przez liczbę parzystą z generatora o zakresie będącym potęgą dwójki, tylko liczbę z górnej części stanu. Granica reguły: poprawiony przepis usuwa rytm parzystości, ale nie inne wady generatora, na przykład płaszczyzny z lekcji 4.5. Jak badać generator, pokazuje lekcja 4.19.`,
    formulas: answerFormulas,
    apply: (s, env) => ({ ...s, phase: 'odpowiedz', other: otherSeed(env) }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 4.6: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno kompendium dla „przebiegu domyślnego”: wystarczy dowolne — liczby kroków 1–5 są stałe. */
export const DEFAULT_SEED_4_6 = 7;

const lesson: Lesson<State> = {
  id: '4.6',
  title: 'Dlaczego boty skaczą na przemian między dwiema trójkami stref?',
  part: 4,
  level: 'pogłębienie',
  requires: ['4.4'],
  defaultSeed: DEFAULT_SEED_4_6,
  question: () =>
    `Symulator obciążenia rozsyła boty do ${fmtInt(ZONE_N)} stref Stacji, ponumerowanych od 0 do ${fmtInt(ZONE_N - 1)}: ${fmtList(ZONE_NAMES)}. Przepis jest prosty: \`strefa = stan % ${ZONE_N}\`, czyli reszta z dzielenia stanu generatora przez ${ZONE_N}. Stan daje generator z normy języka C: mnożnik ${fmtInt(GEN.multiplier)}, przyrost ${fmtInt(GEN.increment)}, zakres ${fmtInt(GEN.modulus)}. Histogram ${fmtInt(BOTS)} botów jest równy: ${histRange(RUN_MOD)} botów na strefę. A jednak w logu widać rytm: bot po bocie trafia na przemian do jednej z dwóch trójek stref, {${ZONE_NAMES.filter((_, i) => i % 2 === 0).join(', ')}} i {${ZONE_NAMES.filter((_, i) => i % 2 === 1).join(', ')}}. **Skąd ten rytm i jak go usunąć, nie zmieniając generatora?**`,
  params: [{ id: 'k', label: 'Wykładnik k', help: 'Dzielnik w ostatniej kolumnie to 2 do potęgi k.', kind: 'slider', default: K_STEP.def, min: K_STEP.min, max: K_STEP.max, step: 1, format: (v) => `k = ${fmtInt(v)}, dzielnik ${fmtInt(2 ** v)}` }],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

export { stepNo };
