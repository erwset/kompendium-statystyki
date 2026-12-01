/**
 * Lekcja 5.1 — pułapki („kiedy to kłamie”), każda z pokazem (scena płaska):
 *   1. „mam wszystkie wiersze, więc to cała populacja” — spis pełny i próba wokół wyniku tabeli, prawda obok,
 *   2. „braki są przypadkowe, więc nie szkodzą” — te same 1 450 brakujących: losowo albo głównie słaby sprzęt,
 *   3. „wiersz to sesja” — tabela wejść do stref: sesja z wieloma wejściami ma wiele wierszy.
 */
import { fmtCount, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import {
  BOTS,
  ENTRIES_MAX,
  REPEATS,
  SAMPLE_N,
  STREAM_TRAP_ENTRIES,
  STREAM_TRAP_RANDOM,
  STREAM_TRAP_SAMPLE,
  dayCounts,
  drawDay,
  drawEntries,
  drawSample,
  entriesMean,
  randomOld,
  rates,
  realRows,
  repeatCrashes,
  sampleCrashes,
  truthCounts,
  type Counts,
  type Day,
} from './model';
import { assemble, missingOverlay, pct, rateChart, stationParts, wierszy, type ChartRow } from './scene';

const T = truthCounts();
const TR = rates(T);
const T0 = truthCounts(undefined, 0);
const TR0 = rates(T0);

/** Kamera wykresów pułapek (obszar ok. 667 × 450 px). */
const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 13.6, viewWidth: 20 };
const CHART = { x0: -8.6, x1: 8.6, top: 3.6, pitch: 2.7, max: 0.3 };

// ───────────────────────────── 1. spis pełny to nie populacja ─────────────────────────────

export interface CensusState extends Day {
  mode: 'spis' | 'proba';
  filter: boolean;
  /** Próba z tabeli (po filtrze) i awarie w kolejnych losowaniach. */
  sample: Uint32Array;
  repeats: number[];
}

export function censusRows(s: CensusState): ChartRow[] {
  const c = dayCounts(s, s.filter ? 0 : BOTS);
  const r = rates(c);
  const rows: ChartRow[] = [{ key: 'stacja', title: 'Stacja (populacja)', rate: r.pop, color: 'blue', tags: ['populacja'] }];
  const table = s.filter ? 'tabela bez botów' : 'cała tabela';
  if (s.mode === 'spis') rows.push({ key: 'wynik', title: `${table}: spis pełny (${wierszy(c.rows)})`, rate: r.table, color: 'blue', tags: ['operat'] });
  else {
    const k = sampleCrashes(s, realRows(s), s.sample);
    rows.push({ key: 'wynik', title: `${table}: próba ${fmtInt(s.sample.length)} wierszy`, rate: k / s.sample.length, color: 'orange', tags: ['proba'], dots: s.repeats.map((x) => x / s.sample.length) });
  }
  return rows;
}

const censusDemo: Demo<CensusState> = {
  params: [
    {
      id: 'tryb',
      label: 'Jak liczymy',
      kind: 'choice',
      default: 'spis',
      options: [
        { value: 'spis', label: 'spis pełny' },
        { value: 'proba', label: `próba ${fmtInt(SAMPLE_N)}` },
      ],
    },
    { id: 'filtr', label: 'Filtr WHERE NOT czy_test', kind: 'toggle', default: false },
  ],
  intro: `Ten sam dzień co w krokach. Przełączaj spis pełny i próbę ${fmtInt(SAMPLE_N)} wierszy (kropki: ${fmtInt(REPEATS)} kolejnych losowań), z filtrem botów i bez.`,
  init(env) {
    const day = drawDay(env);
    const filter = env.params.filtr === true;
    const rows = realRows(day).length + (filter ? 0 : BOTS);
    const rng = env.rng(STREAM_TRAP_SAMPLE);
    const sample = drawSample(rows, SAMPLE_N, rng.fork());
    const repeats = repeatCrashes(day, realRows(day), rows, SAMPLE_N, REPEATS, rng.fork());
    return { ...day, mode: env.params.tryb === 'proba' ? 'proba' : 'spis', filter, sample, repeats };
  },
  view(s) {
    return {
      camera: FLAT,
      actors: rateChart(censusRows(s), rates(dayCounts(s, 0)).pop, CHART),
      caption: 'Górny pasek: prawda w Stacji. Dolny: wynik z tabeli. Przerywana kreska: prawda w Stacji; kropki: wyniki kolejnych losowań.',
    };
  },
  readouts(s): Readout[] {
    const rows = censusRows(s);
    const d = (rows[1].rate - rows[0].rate) * 100;
    return [
      { label: 'odsetek awarii w Stacji', text: pct(rows[0].rate), value: rows[0].rate, tag: 'populacja' },
      { label: s.mode === 'spis' ? 'spis pełny tabeli' : 'próba z tabeli', text: pct(rows[1].rate), value: rows[1].rate, tag: s.mode === 'spis' ? 'operat' : 'proba', strong: true },
      { label: 'różnica (punkty procentowe)', text: fmtSigned(Math.round(d * 100) / 100, 2), value: Math.round(d * 100) / 100 },
    ];
  },
};

// ───────────────────────────── 2. braki przypadkowe i nieprzypadkowe ─────────────────────────────

export interface MissingState extends Day {
  who: 'slaby' | 'losowe';
}

/** Kamera pokazu: pola Stacji i tabeli; w miejscu pola próby stoi tabelka braków. */
const CAM2: CameraSpec = { mode: 'ortho', position: [-3.6, 0.6, 30], target: [-3.6, 0.6, 0], viewHeight: 21, viewWidth: 30 };

export function missingCounts(s: MissingState): Counts {
  return dayCounts(s, 0);
}

const missingDemo: Demo<MissingState> = {
  params: [
    {
      id: 'kogo',
      label: 'Kogo brakuje w tabeli',
      kind: 'choice',
      default: 'slaby',
      options: [
        { value: 'slaby', label: 'głównie słaby sprzęt' },
        { value: 'losowe', label: 'losowe sesje' },
      ],
    },
  ],
  intro: `W obu wariantach brakuje tylu samo sesji: ${fmtInt(T.old)}. Zmienia się tylko to, które to sesje. Boty są tu odfiltrowane.`,
  init(env) {
    const day = drawDay(env);
    if (env.params.kogo === 'losowe') return { ...day, old: randomOld(day, T.old, env.rng(STREAM_TRAP_RANDOM)), who: 'losowe' };
    return { ...day, who: 'slaby' };
  },
  view(s, env) {
    const c = missingCounts(s);
    const p = stationParts({
      day: s,
      seed: env.seed,
      counts: c,
      titles: ['Stacja (populacja)', 'tabela sesje (operat)', null],
      revealMissing: true,
      table: true,
      bots: 0,
      botsMode: 'brak',
      sample: null,
      bars: [true, true, false],
      barPrefix: ['awarie: ', 'awarie: '],
    });
    return {
      ...assemble(p, CAM2),
      overlays: [missingOverlay(c)],
      caption: s.who === 'losowe' ? 'Brakuje losowych sesji: szare klocki rozsiane po wszystkich pasach.' : 'Brakuje głównie słabego sprzętu: szare klocki skupione w górnym pasie.',
    };
  },
  readouts(s): Readout[] {
    const c = missingCounts(s);
    const r = rates(c);
    const d = (r.real - r.pop) * 100;
    return [
      { label: 'brakujące sesje', text: fmtInt(c.old), value: c.old, tag: 'brak' },
      { label: 'odsetek awarii wśród brakujących', text: pct(r.missing), value: r.missing, tag: 'brak-awaria' },
      { label: 'odsetek awarii w Stacji', text: pct(r.pop), value: r.pop, tag: 'populacja' },
      { label: 'odsetek awarii w tabeli bez botów', text: pct(r.real), value: r.real, tag: 'operat', strong: true },
      { label: 'rozjazd operatu (punkty procentowe)', text: fmtSigned(Math.round(d * 100) / 100, 2), value: Math.round(d * 100) / 100 },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = missingCounts(s);
    const r = rates(c);
    return [
      {
        result: { label: 'odsetek awarii wśród brakujących', value: r.missing, text: pct(r.missing), tag: 'brak-awaria' },
        expr: [
          { label: 'awarie wśród brakujących', value: c.oldCrash, text: fmtInt(c.oldCrash), tag: 'brak-awaria' },
          '/',
          { label: 'brakujące sesje', value: c.old, text: fmtInt(c.old), tag: 'brak' },
        ],
      },
    ];
  },
};

// ───────────────────────────── 3. wiersz to nie sesja ─────────────────────────────

/** Ile przykładowych sesji pokazać i ile z nich z awarią. */
export const SHOWN = { all: 12, crash: 3 };
/** Spodziewana liczba wierszy tabeli wejść (bez losowania), zaokrąglona do tysięcy. */
export const EXPECTED_ROWS = T0.realCrash * entriesMean(true) + (T0.real - T0.realCrash) * entriesMean(false);
const ROWS_ROUND = Math.round(EXPECTED_ROWS / 1000) * 1000;

export interface EntriesState {
  by: 'sesje' | 'wiersze';
  /** Awaria i liczba wejść dla każdej sesji graczy w tabeli. */
  crash: Uint8Array;
  entries: Uint8Array;
}

export function entriesCounts(s: EntriesState): { sessions: number; crashSessions: number; rows: number; crashRows: number } {
  let crashSessions = 0;
  let rows = 0;
  let crashRows = 0;
  for (let i = 0; i < s.crash.length; i++) {
    rows += s.entries[i];
    if (s.crash[i]) {
      crashSessions++;
      crashRows += s.entries[i];
    }
  }
  return { sessions: s.crash.length, crashSessions, rows, crashRows };
}

/** Przykładowe sesje: pierwsze bez awarii i pierwsze z awarią, w kolejności numerów. */
export function shownSessions(s: EntriesState): number[] {
  const ok: number[] = [];
  const bad: number[] = [];
  for (let i = 0; i < s.crash.length && (ok.length < SHOWN.all - SHOWN.crash || bad.length < SHOWN.crash); i++) {
    if (s.crash[i] && bad.length < SHOWN.crash) bad.push(i);
    else if (!s.crash[i] && ok.length < SHOWN.all - SHOWN.crash) ok.push(i);
  }
  return [...ok, ...bad].sort((a, b) => a - b);
}

const CHART3 = { x0: 0.6, x1: 9.2, top: 2.4, pitch: 2.9, max: 0.3 };

const entriesDemo: Demo<EntriesState> = {
  params: [
    {
      id: 'po',
      label: 'Licz odsetek awarii po',
      kind: 'choice',
      default: 'wiersze',
      options: [
        { value: 'wiersze', label: 'wierszach tabeli wejść' },
        { value: 'sesje', label: 'sesjach' },
      ],
    },
  ],
  intro: `Tabela \`wejscia_strefa\`: jeden wiersz na każde wejście do strefy. Z lewej przykładowe sesje, każdy kwadrat to jeden wiersz. Sesja z awarią kończy się wcześniej, więc ma mniej wejść.`,
  init(env) {
    const day = drawDay(env);
    const real = realRows(day);
    const crash = new Uint8Array(real.length);
    real.forEach((i, j) => (crash[j] = day.crash[i]));
    return { by: env.params.po === 'sesje' ? 'sesje' : 'wiersze', crash, entries: drawEntries(crash, env.rng(STREAM_TRAP_ENTRIES)) };
  },
  view(s) {
    const shown = shownSessions(s);
    const items: BlockItem[] = [];
    const labels: LabelItem[] = [];
    shown.forEach((i, row) => {
      const y = 5.3 - row * 0.92;
      const crash = s.crash[i] === 1;
      labels.push({ key: `s${row}`, pos: [-9.6, y, 0], text: `sesja ${fmtInt(i + 1)}${crash ? ', awaria' : ''}`, style: 'muted', anchor: 'left', tags: crash ? ['awaria'] : [] });
      for (let e = 0; e < s.entries[i]; e++) {
        const h = crash ? 0.62 : 0.31;
        items.push({
          key: `w${row}-${e}`,
          pos: [-5.4 + e * 0.6, y - 0.3 + h / 2, 0],
          size: [0.46, h, 0.1],
          color: s.by === 'wiersze' || e === 0 ? 'blue' : 'muted',
          tags: crash ? ['wiersz', 'awaria'] : ['wiersz'],
          info: `sesja ${fmtInt(i + 1)}: wejście ${fmtInt(e + 1)} z ${fmtInt(s.entries[i])}`,
        });
      }
    });
    const c = entriesCounts(s);
    const rows: ChartRow[] = [
      { key: 'sesje', title: 'sesje z awarią', rate: c.crashSessions / c.sessions, color: s.by === 'sesje' ? 'orange' : 'blue', tags: ['sesje'] },
      { key: 'wiersze', title: 'wiersze z awarią', rate: c.crashRows / c.rows, color: s.by === 'wiersze' ? 'orange' : 'blue', tags: ['wiersz'] },
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'wejscia', shape: 'box', items },
        { kind: 'labels', id: 'sesje', items: labels },
        ...rateChart(rows, TR0.pop, CHART3),
      ],
      caption:
        s.by === 'wiersze'
          ? 'Liczone po wierszach: każde wejście to osobny głos, więc sesje z wieloma wejściami ważą więcej. Wyższe kwadraty: wejścia sesji z awarią.'
          : 'Liczone po sesjach: każda sesja ma jeden głos (niebieski kwadrat; pozostałe wejścia są szare), niezależnie od liczby wejść.',
    };
  },
  readouts(s): Readout[] {
    const c = entriesCounts(s);
    return [
      { label: 'wiersze tabeli wejść', text: fmtInt(c.rows), value: c.rows, tag: 'wiersz' },
      { label: 'sesje graczy', text: fmtInt(c.sessions), value: c.sessions, tag: 'sesje' },
      { label: 'odsetek sesji z awarią', text: pct(c.crashSessions / c.sessions), value: c.crashSessions / c.sessions, tag: 'sesje', strong: s.by === 'sesje' },
      { label: 'odsetek wierszy z awarią', text: pct(c.crashRows / c.rows), value: c.crashRows / c.rows, tag: 'wiersz', strong: s.by === 'wiersze' },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = entriesCounts(s);
    const f = (label: string, k: number, kl: string, n: number, nl: string, tag: string): LiveFormula => ({
      result: { label, value: k / n, text: pct(k / n), tag },
      expr: [{ label: kl, value: k, text: fmtInt(k), tag }, '/', { label: nl, value: n, text: fmtInt(n), tag }],
    });
    return s.by === 'sesje'
      ? [f('odsetek sesji z awarią', c.crashSessions, 'sesje z awarią', c.sessions, 'wszystkie sesje', 'sesje')]
      : [f('odsetek wierszy z awarią', c.crashRows, 'wejścia sesji z awarią', c.rows, 'wszystkie wiersze', 'wiersz')];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'spis-to-nie-populacja',
    title: 'Wszystkie wiersze to jeszcze nie cała populacja',
    claim: '„Nie losowałem, policzyłem na całej tabeli. Wynik jest dokładny.”',
    body: `Dokładny jest tylko opis tabeli. [[spis pełny|Spis pełny]] (census) usuwa rozrzut losowania: przy każdym przeliczeniu wychodzi to samo, ${pct(TR.table)}. Nie usuwa różnicy między tabelą a Stacją, bo ta różnica nie pochodzi z losowania, tylko z tego, kto trafił do tabeli. W Stacji odsetek awarii wynosi ${pct(TR.pop)}.\n\nTo ten sam mechanizm co [[obciążenie doboru]] z lekcji 2.4: o tym, kto trafia do danych, decyduje coś związanego z wynikiem — tu klasa sprzętu, a z nią szansa awarii. Próba z tej samej tabeli ma ten sam problem: jej wyniki skaczą wokół wyniku tabeli, nie wokół prawdy.`,
    watch: 'Przy spisie pełnym pasek tabeli stoi na lewo od przerywanej kreski prawdy. Przełącz na próbę: pojedynczy wynik skacze, ale kropki kolejnych losowań skupiają się wokół wyniku spisu, nie wokół kreski. Włącz filtr: spis przybliża się do kreski, ale do niej nie dochodzi.',
    demo: censusDemo,
    fix: { lessonId: '5.12', text: 'obciążenia doboru, w tym utrata logów przy awarii — ta sama mechanika wewnątrz operatu' },
  },
  {
    id: 'braki-przypadkowe',
    title: 'Braki nie zawsze są przypadkowe',
    claim: `„W tabeli brakuje ${fmtInt(T.old)} sesji z ${fmtInt(T.pop)}. To tylko ${fmtPct(T.old / T.pop, 1)}, a braki są przypadkowe, więc wyniku to nie ruszy.”`,
    body: `Liczba brakujących nie mówi, czy wynik się przesunie. Mówi to dopiero to, *kogo* brakuje. Gdy brakuje losowych sesji, wśród brakujących awarii jest mniej więcej tyle samo co w całej Stacji, więc reszta ma prawie ten sam odsetek. Gdy brakuje głównie słabego sprzętu, który psuje się najczęściej, z tabeli ubywa awarii bardziej niż innych sesji: wśród brakujących awarię ma ${pct(TR0.missing)}, w tabeli zostaje ${pct(TR0.real)} wobec ${pct(TR0.pop)} w Stacji.\n\nZałożenie „braki są przypadkowe” trzeba sprawdzić, a nie przyjąć. Sprawdza się je, porównując skład tabeli ze składem całości z innego źródła.`,
    watch: 'Przełącz „kogo brakuje”. Liczba szarych klocków zostaje ta sama, zmienia się ich rozkład w pasach. Przy losowych brakach pasek tabeli staje przy przerywanej kresce; przy brakach na słabym sprzęcie odjeżdża w lewo.',
    demo: missingDemo,
    fix: { lessonId: '5.23', text: 'jak porównać skład operatu z całością' },
  },
  {
    id: 'wiersz-to-sesja',
    title: 'Wiersz to nie zawsze sesja',
    claim: `„Tabela \`wejscia_strefa\` ma około ${fmtInt(ROWS_ROUND)} wierszy, więc mam tyle obserwacji o sesjach. Odsetek wierszy z awarią to odsetek awarii w sesjach.”`,
    body: `W tabeli \`wejscia_strefa\` jeden wiersz to jedno wejście do strefy, nie jedna sesja. Sesja z ${fmtCount(ENTRIES_MAX.ok, 'wejściem', 'wejściami', 'wejściami')} ma ${wierszy(ENTRIES_MAX.ok)}, sesja z jednym wejściem — jeden. Element listy (wiersz) i [[jednostka analizy]] (sesja) to dwie różne rzeczy.\n\nLiczenie po wierszach daje każdemu wejściu osobny głos. Sesje z wieloma wejściami ważą więcej, a sesje z awarią zwykle kończą się wcześniej i mają mniej wejść. Odsetek wierszy z awarią wychodzi więc dużo niższy niż odsetek sesji z awarią. Najpierw policz jedną liczbę na sesję (\`GROUP BY sesja_id\`), potem odsetek.`,
    watch: 'Przełącz liczenie po wierszach i po sesjach. Te same sesje, a wynik różni się kilka punktów procentowych. Porównaj liczbę wierszy z liczbą sesji w odczytach.',
    demo: entriesDemo,
    fix: { lessonId: '5.6', text: 'na jakim poziomie losować i liczyć: zdarzenia, sesje czy użytkownicy' },
  },
];
