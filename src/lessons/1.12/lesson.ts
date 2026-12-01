/**
 * LEKCJA 1.12 „Tabele krzyżowe, odsetki, wskaźniki” (specyfikacja: docs/specs/1.12.md).
 *
 * Układ plików: model.ts — stałe i czyste obliczenia; scene.ts — klocki, mozaika, tabela, paski czasu;
 * lesson.ts — stan, osiem kroków, obraz i animacja (ten plik); sandbox/traps/tasks/sheet — pozostałe zakładki.
 *
 * Stan = faza + surowe wyniki losowania (klasa sprzętu i flaga przycięcia każdej sesji). Tabelę, odsetki,
 * godziny i tempo liczy się z tych tablic (model.ts), wszystkie teksty — z tabeli i stałych.
 */
import { ease, mixLabels, phase } from '../../engine/anim';
import { fmtCountCase, fmtFixed, fmtInt, fmtList, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { ActorSpec, BlockItem, Env, FormulaTerm, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CLASSES,
  CLASSES_GEN,
  CLASSES_LOC,
  COUNTS,
  CLIP_RATES,
  EVENTS_PER_CLIP,
  MID,
  MINUTES,
  MIN_PER_HOUR,
  STREAM_MAIN,
  STRONG,
  WEAK,
  argMaxAll,
  drawSessions,
  everyNth,
  exposureOf,
  guessVerdict,
  pctCol,
  pctDigits,
  pctRow,
  pctTotal,
  shareOf,
  tableOf,
  type Table,
} from './model';
import { CAM, ROW, cellTag, fitX, ppText, colCenter, columnsOf, mosaicActors, mosaicRowLabel, placeSessions, przyciec, sessionBlocks, sesji, tableOverlay, timeBars } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | 'tabela' | 'calosc' | 'wiersz' | 'kolumna' | 'mozaika' | 'stosunek' | 'tempo' | 'odpowiedz';

export interface State {
  phase: Phase;
  /** Klasa sprzętu każdej sesji (0 słaby, 1 średni, 2 mocny). */
  hw: Uint8Array;
  /** Czy sesja miała przycięcie (1/0). */
  clip: Uint8Array;
}

export const PREDICT_COL = '1.12-p-kolumna';

function setup(env: Env): State {
  const s = drawSessions(env.rng(STREAM_MAIN), COUNTS, CLIP_RATES);
  return { phase: 'pytanie', hw: s.hw, clip: s.clip };
}

export const tableOfState = (s: State): Table => tableOf(s);
const exposureOfState = (s: State) => exposureOf(tableOf(s));

/** Liczby miejsc po przecinku: odsetki z całości / z wiersza / z kolumny, udziały i tempo. */
function digits(t: Table): { tot: number; row: number; col: number; share: number } {
  const ks = [0, 1, 2];
  return {
    tot: pctDigits(ks.map((k) => pctTotal(t, k))),
    row: pctDigits(ks.map((k) => pctRow(t, k))),
    col: pctDigits(ks.map((k) => pctCol(t, k))),
    share: pctDigits(ks.map((k) => shareOf(t, k))),
  };
}

/** Najmniejsza liczba miejsc (1…2), przy której liczby zapisują się dokładnie. */
function numDigits(values: readonly number[]): number {
  return values.every((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-9) ? 1 : 2;
}

const PHASES_MOSAIC: ReadonlySet<Phase> = new Set(['mozaika', 'stosunek', 'tempo', 'odpowiedz']);

// ───────────────────────────── obraz ─────────────────────────────

const label = (key: string, x: number, y: number, text: string, extra: Partial<LabelItem> = {}): LabelItem => {
  const style = extra.style ?? 'value';
  return { key, pos: [fitX(x, text, style === 'muted' ? 'muted' : style), y, 0.1], text, style: 'value', ...extra };
};

function titleText(p: Phase, t: Table): string {
  switch (p) {
    case 'pytanie':
    case 'tabela':
      return `${sesji(t.total)} z wejściem do Tunelu według sprzętu`;
    case 'calosc':
      return 'odsetek z całości: komórka / wszystkie sesje';
    case 'wiersz':
      return 'odsetek z wiersza: przycięcia wśród sesji danego sprzętu';
    case 'kolumna':
      return 'odsetek z kolumny: skąd pochodzą sesje z przycięciem';
    default:
      return 'szerokość: udział w sesjach, wysokość: odsetek z wiersza';
  }
}

/** Podpisy obrazu z klockami (kroki 1–4). */
function blockLabels(s: State, t: Table): LabelItem[] {
  const c = columnsOf(t.n);
  const d = digits(t);
  const out: LabelItem[] = [label('tytul', 0, ROW.title, titleText(s.phase, t), { style: 'title', keepLit: true })];
  for (let k = 0; k < 3; k++) {
    const x = colCenter(c, k);
    out.push(label(`glowa-${k}`, x, ROW.head, `${CLASSES[k]}: ${fmtInt(t.n[k])}`, { style: 'title', tags: [`klasa-${k}`] }));
    out.push(label(`dol-${k}`, x, ROW.below, `z przycięciem: ${fmtInt(t.clip[k])}`, { style: 'normal', color: 'orange', tags: [cellTag(k, true)] }));
    let pct: string | null = null;
    if (s.phase === 'calosc' && k === WEAK) pct = fmtPct(pctTotal(t, k), d.tot);
    if (s.phase === 'wiersz') pct = fmtPct(pctRow(t, k), d.row);
    if (s.phase === 'kolumna') pct = fmtPct(pctCol(t, k), d.col);
    if (pct !== null) out.push(label(`proc-${k}`, x, ROW.pct, pct, { color: 'orange', tags: [cellTag(k, true)] }));
  }
  return out;
}

/** Podpisy mozaiki (kroki 5–8). */
function mosaicLabels(s: State, t: Table): LabelItem[] {
  const c = columnsOf(t.n);
  const d = digits(t);
  const out: LabelItem[] = [label('tytul', 0, ROW.title, titleText(s.phase, t), { style: 'title', keepLit: true })];
  for (let k = 0; k < 3; k++) {
    const x = colCenter(c, k);
    out.push(label(`glowa-${k}`, x, ROW.head, `${CLASSES[k]}: ${fmtPct(shareOf(t, k), d.share)}`, { style: 'title', tags: [`klasa-${k}`] }));
    out.push(label(`dol-${k}`, x, ROW.below, `pole ${fmtPct(pctTotal(t, k), d.tot)}`, { style: 'normal', color: 'orange', tags: [cellTag(k, true)] }));
    const row = mosaicRowLabel(t, c, k, d.row);
    if (row) out.push(row);
  }
  return out;
}

const EMPHASIZE: Partial<Record<Phase, string[]>> = {
  calosc: [cellTag(WEAK, true)],
  wiersz: [`klasa-${WEAK}`],
  kolumna: ['przyciecie'],
  stosunek: [cellTag(WEAK, true), cellTag(STRONG, true)],
};

const CAPTION: Record<Phase, string> = {
  pytanie: 'Każdy klocek to jedna sesja. Bloki: słaby, średni i mocny sprzęt. Pomarańczowe klocki u dołu bloku: sesje z przycięciem, niebieskie: bez przycięcia.',
  tabela: 'Pod blokami ta sama treść jako tabela: liczba sesji w każdej parze „sprzęt × przycięcie” i sumy na brzegach.',
  calosc: 'Wyróżniona komórka „słaby, z przycięciem” i jej klocki. Mianownik to wszystkie sesje.',
  wiersz: 'Wyróżniony wiersz słabego sprzętu. Nad blokami odsetek z wiersza: jaka część sesji danego sprzętu ma przycięcie.',
  kolumna: 'Niebieskie klocki przygasły: zostały sesje z przycięciem. Nad blokami odsetek z kolumny: jaką część przycięć daje każdy sprzęt.',
  mozaika: 'Mozaika: szerokość kolumny to udział sprzętu w sesjach, wysokość pomarańczowej części to odsetek z wiersza, pole to odsetek z całości.',
  stosunek: 'Wyróżnione pomarańczowe prostokąty słabego i mocnego sprzętu: porównujemy ich wysokości.',
  tempo: 'Pod mozaiką paski czasu gry: długość paska odpowiada liczbie godzin gry na danym sprzęcie.',
  odpowiedz: 'Wysokość pomarańczowego prostokąta mówi, gdzie przycięcie jest częste; pole — skąd pochodzi najwięcej przycięć.',
};

/** Obraz stanu liczony raz (klatki animacji i przejścia biorą go z pamięci). */
const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let v = viewCache.get(s);
  if (!v) {
    v = buildView(s);
    viewCache.set(s, v);
  }
  return v;
}

function buildView(s: State): SceneSpec {
  const t = tableOf(s);
  const emphasize = EMPHASIZE[s.phase];
  const base = { camera: CAM, caption: CAPTION[s.phase], ...(emphasize ? { emphasize } : {}) };
  if (!PHASES_MOSAIC.has(s.phase)) {
    const placed = placeSessions(s);
    const items = sessionBlocks(placed, (p) => (s.phase === 'kolumna' && !p.clipped ? 0.12 : 1));
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'sesje', shape: 'box', items },
      { kind: 'labels', id: 'podpisy', items: blockLabels(s, t) },
    ];
    return { ...base, actors, overlays: [tableOverlay(t, 'bottom', `Tabela krzyżowa: ${sesji(t.total)}`)] };
  }
  const actors: ActorSpec[] = [...mosaicActors(t)];
  let labels = mosaicLabels(s, t);
  if (s.phase === 'tempo' || s.phase === 'odpowiedz') {
    const bars = timeBars(exposureOfState(s));
    actors.push({ kind: 'blocks', id: 'czas', shape: 'box', items: bars.blocks });
    labels = [...labels, ...bars.labels];
  }
  actors.push({ kind: 'labels', id: 'podpisy', items: labels });
  return { ...base, actors };
}

// ───────────────────────────── animacja kroku 5: klocki → mozaika ─────────────────────────────

/** Części niezależne od t: obrazy przed i po kroku (liczone raz na parę stanów). */
const frameCache = new WeakMap<State, { prev: State; from: SceneSpec; to: SceneSpec; blocks: BlockItem[] }>();

function mosaicFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let c = frameCache.get(next);
  if (!c || c.prev !== prev) {
    const from = view(prev);
    const to = view(next);
    const a = from.actors.find((x) => x.id === 'sesje');
    c = { prev, from, to, blocks: a && a.kind === 'blocks' ? a.items : [] };
    frameCache.set(next, c);
  }
  void env;
  const fade = 1 - phase(t, 0, 0.55);
  const appear = phase(t, 0.35, 1);
  const labelsOf = (spec: SceneSpec): LabelItem[] => {
    const a = spec.actors.find((x) => x.id === 'podpisy');
    return a && a.kind === 'labels' ? a.items : [];
  };
  const planes: ActorSpec[] = c.to.actors.filter((a) => a.kind === 'plane').map((a) => (a.kind === 'plane' ? { ...a, opacity: (a.opacity ?? 1) * appear } : a));
  return {
    camera: CAM,
    actors: [
      { kind: 'blocks', id: 'sesje', shape: 'box', items: c.blocks.map((b) => ({ ...b, opacity: (b.opacity ?? 1) * fade })) },
      ...planes,
      { kind: 'labels', id: 'podpisy', items: mixLabels(labelsOf(c.from), labelsOf(c.to), ease(phase(t, 0.2, 0.8))) },
    ],
    ...(t < 0.3 && c.from.overlays ? { overlays: c.from.overlays } : {}),
    caption: 'Klocki gasną, a na ich miejscu stają prostokąty o tych samych wymiarach.',
  };
}

// ───────────────────────────── wzory ─────────────────────────────

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

function rowFormula(t: Table, k: number): LiveFormula {
  const d = digits(t);
  return {
    result: term(`odsetek z wiersza (${CLASSES[k]})`, pctRow(t, k), fmtPct(pctRow(t, k), d.row), cellTag(k, true)),
    expr: [term(`sesje na ${CLASSES_LOC[k]} sprzęcie z przycięciem`, t.clip[k], fmtInt(t.clip[k]), cellTag(k, true)), '/', term(`wszystkie sesje na ${CLASSES_LOC[k]} sprzęcie`, t.n[k], fmtInt(t.n[k]), `klasa-${k}`)],
  };
}

function colFormula(t: Table, k: number): LiveFormula {
  const d = digits(t);
  return {
    result: term(`odsetek z kolumny (${CLASSES[k]})`, pctCol(t, k), fmtPct(pctCol(t, k), d.col), cellTag(k, true)),
    expr: [term(`sesje z przycięciem na ${CLASSES_LOC[k]} sprzęcie`, t.clip[k], fmtInt(t.clip[k]), cellTag(k, true)), '/', term('wszystkie sesje z przycięciem', t.totalClip, fmtInt(t.totalClip), 'przyciecie')],
  };
}

/** „75 / 150 = 50%” — dzielenie zapisane w tekście. */
const division = (a: number, b: number, d: number): string => `${fmtInt(a)} / ${fmtInt(b)} = ${fmtPct(a / b, d)}`;

// ───────────────────────────── predykcja (krok 4) ─────────────────────────────

const pctPoints = (v: number): string => fmtPct(v / 100);
const COUNTS_TEXT = fmtList(CLASSES.map((c, k) => `${c} ${fmtInt(COUNTS[k])}`));

const predictCol: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_COL,
  title: 'skąd pochodzą przycięcia',
  prompt: `Sesje na scenie: ${COUNTS_TEXT}. **Jaki odsetek wszystkich sesji z przycięciem to sesje na słabym sprzęcie?** Ustaw suwak, zanim klikniesz „Dalej”.`,
  input: { type: 'slider', min: 0, max: 100, step: 1, format: pctPoints },
  hints: [
    'Patrz tylko na pomarańczowe klocki: to wszystkie sesje z przycięciem. Jaka ich część stoi w bloku słabego sprzętu?',
    'Odsetek z wiersza liczył przycięcia wśród sesji jednego sprzętu. Tu mianownik jest inny: wszystkie sesje z przycięciem, z trzech bloków razem. Liczby są pod blokami.',
    'Policz z tabeli: sesje z przycięciem razem = słaby + średni + mocny. Potem podziel przycięcia słabego sprzętu przez tę sumę i zapisz wynik w procentach.',
  ],
  explanation: 'Mianownikiem są wszystkie sesje z przycięciem, a nie wszystkie sesje słabego sprzętu. Ten sam licznik podzielony przez inną sumę odpowiada na inne pytanie.',
  reveal(answer, state) {
    const t = tableOf(state as State);
    const truth = pctCol(t, WEAK);
    const g = Math.round(Number(answer));
    const d = digits(t);
    const truthText = `${fmtPct(truth, d.col)} (${fmtInt(t.clip[WEAK])} z ${fmtInt(t.totalClip)} sesji z przycięciem)`;
    const verdict = guessVerdict(g, truth);
    let comment: string;
    if (verdict === 'trafione') comment = `Dobrze: mianownikiem są wszystkie sesje z przycięciem, z trzech bloków razem. Ten sam rachunek dla średniego sprzętu daje ${division(t.clip[MID], t.totalClip, d.col)}, czyli liczbę z raportu.`;
    else if (g === Math.round(pctRow(t, WEAK) * 100)) comment = `${pctPoints(g)} to odsetek z wiersza: przycięcia wśród ${fmtInt(t.n[WEAK])} sesji na słabym sprzęcie. Pytanie dzieli przez ${fmtInt(t.totalClip)} sesji z przycięciem.`;
    else if (g === Math.round((t.n[WEAK] / t.total) * 100)) comment = `${pctPoints(g)} to udział słabego sprzętu we wszystkich sesjach (${fmtInt(t.n[WEAK])} z ${fmtInt(t.total)}), a nie w sesjach z przycięciem.`;
    else comment = `Słaby sprzęt daje ${fmtInt(t.clip[WEAK])} z ${fmtInt(t.totalClip)} sesji z przycięciem. ${g > truth * 100 ? 'Typ był za wysoki' : 'Typ był za niski'}: policz pomarańczowe klocki w każdym bloku i porównaj.`;
    return { truthText, verdict, comment };
  },
  samples: { correct: Math.round((COUNTS[WEAK] * CLIP_RATES[WEAK] * 100) / COUNTS.reduce((a, n, k) => a + n * CLIP_RATES[k], 0)), wrong: Math.round(CLIP_RATES[WEAK] * 100) },
};

// ───────────────────────────── kroki ─────────────────────────────

/** „mniej więcej co trzecia sesja” albo „30% sesji”, gdy liczebnika nie ma. */
function everyText(p: number, d: number): string {
  const w = everyNth(p);
  return w ? `mniej więcej co ${w} sesja` : `${fmtPct(p, d)} sesji`;
}

const steps: Array<Step<State>> = [
  {
    id: 'tabela',
    title: 'Tabela',
    what: (s) => {
      const t = tableOf(s);
      return `Każdy klocek to jedna sesja z wejściem do Tunelu: ${sesji(t.total)} w trzech blokach według klasy sprzętu — słaby ${fmtInt(t.n[0])}, średni ${fmtInt(t.n[1])}, mocny ${fmtInt(t.n[2])}. Pomarańczowe klocki u dołu bloku to sesje z przycięciem, niebieskie — bez przycięcia. Pod blokami ta sama treść jako [[tabela krzyżowa]] (contingency table, cross-tabulation): wiersz to klasa sprzętu, kolumna — czy było przycięcie, a w komórce liczba sesji z tą parą cech. Wiersz i kolumna „razem” to [[liczby brzegowe]] (marginal totals): sumy wierszy i kolumn.`;
    },
    why: () =>
      'Każda liczba z raportu i od inżyniera to [[odsetek]] z tej tabeli: jedna komórka podzielona przez jakąś sumę. Różnią się tylko tym, przez co dzielimy. Liczby brzegowe to możliwe mianowniki — w trzech następnych krokach tę samą komórkę podzielimy przez trzy różne sumy.',
    formulas: (s) => {
      const t = tableOf(s);
      return [
        {
          result: term('sesje na słabym sprzęcie (suma wiersza)', t.n[WEAK], fmtInt(t.n[WEAK]), `klasa-${WEAK}`),
          expr: [term('z przycięciem', t.clip[WEAK], fmtInt(t.clip[WEAK]), cellTag(WEAK, true)), '+', term('bez przycięcia', t.smooth[WEAK], fmtInt(t.smooth[WEAK]), cellTag(WEAK, false))],
          note: 'Najedź na składnik: podświetlą się jego klocki i komórka tabeli.',
        },
        {
          result: term('sesje z przycięciem (suma kolumny)', t.totalClip, fmtInt(t.totalClip), 'przyciecie'),
          expr: CLASSES.flatMap((c, k) => [...(k > 0 ? ['+'] : []), term(`${c} sprzęt`, t.clip[k], fmtInt(t.clip[k]), cellTag(k, true))]),
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'tabela' }),
  },
  {
    id: 'calosc',
    title: 'Odsetek z całości',
    what: (s) => {
      const t = tableOf(s);
      return `Wyróżniamy jedną komórkę: słaby sprzęt i przycięcie, ${sesji(t.clip[WEAK])}. Dzielimy ją przez wszystkie sesje w tabeli — liczbę w prawym dolnym rogu, ${fmtInt(t.total)}.`;
    },
    why: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      return `Taki odsetek z całości odpowiada na pytanie: jaka część WSZYSTKICH sesji to jednocześnie słaby sprzęt i przycięcie. Dla średniego sprzętu wychodzi ${division(t.clip[MID], t.total, d.tot)}, dla mocnego ${division(t.clip[STRONG], t.total, d.tot)}. Te liczby mówią, ile czego jest w całym ruchu, ale nic o tym, jak sprzęt sobie radzi: do tego trzeba porównać sesje jednego sprzętu między sobą. To robi następny krok.`;
    },
    formulas: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      return [
        {
          result: term('odsetek z całości (słaby, z przycięciem)', pctTotal(t, WEAK), fmtPct(pctTotal(t, WEAK), d.tot), cellTag(WEAK, true)),
          expr: [term('sesje na słabym sprzęcie z przycięciem', t.clip[WEAK], fmtInt(t.clip[WEAK]), cellTag(WEAK, true)), '/', term('wszystkie sesje', t.total, fmtInt(t.total), 'sesje')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'calosc' }),
  },
  {
    id: 'wiersz',
    title: 'Odsetek z wiersza',
    what: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      return `Wyróżniamy wiersz słabego sprzętu, reszta przygasa. Komórkę dzielimy teraz przez sumę jej wiersza: ${sesji(t.clip[WEAK])} z przycięciem wśród ${fmtInt(t.n[WEAK])} sesji na słabym sprzęcie. Tak samo w pozostałych wierszach: średni ${division(t.clip[MID], t.n[MID], d.row)}, mocny ${division(t.clip[STRONG], t.n[STRONG], d.row)}.`;
    },
    why: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      return `To [[odsetek z wiersza]] (row percentage): jak często zdarza się przycięcie WŚRÓD sesji na danym sprzęcie. Tę liczbę podał inżynier: na słabym sprzęcie przycięcie ma ${everyText(pctRow(t, WEAK), d.row)}, na średnim ${everyText(pctRow(t, MID), d.row)}. Na scenie to wysokość pomarańczowej części bloku. Liczby z raportu nie ma w żadnym wierszu, więc ktoś dzielił tę samą komórkę przez inną sumę. Następny krok sprawdzi, przez którą.`;
    },
    formulas: (s) => {
      const t = tableOf(s);
      return [WEAK, MID, STRONG].map((k) => rowFormula(t, k));
    },
    apply: (s) => ({ ...s, phase: 'wiersz' }),
  },
  {
    id: 'kolumna',
    title: 'Odsetek z kolumny',
    predict: predictCol,
    what: (s) => {
      const t = tableOf(s);
      return `Gasną niebieskie klocki. Zostaje ${sesji(t.totalClip)} z przycięciem — cała kolumna „z przycięciem”. Liczymy, jaką jej część stanowi średni sprzęt: ${fmtInt(t.clip[MID])} z ${fmtInt(t.totalClip)}. Nad blokami ten sam rachunek dla każdego sprzętu.`;
    },
    why: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      const top = argMaxAll([0, 1, 2].map((k) => t.n[k]));
      return `To [[odsetek z kolumny]] (column percentage) i dokładnie liczba z raportu. Odpowiada na pytanie „skąd pochodzą przycięcia”, a nie „gdzie są częste”. Słaby sprzęt daje ${fmtPct(pctCol(t, WEAK), d.col)} przycięć, mocny ${fmtPct(pctCol(t, STRONG), d.col)}. ${top.length === 1 && top[0] === MID ? `Średni ma ich najwięcej, bo sesji na średnim sprzęcie jest najwięcej (${fmtInt(t.n[MID])} z ${fmtInt(t.total)}), choć przycięcie zdarza się na nim rzadziej niż na słabym (${fmtPct(pctRow(t, MID), d.row)} wobec ${fmtPct(pctRow(t, WEAK), d.row)}).` : ''} Następny krok pokaże oba odsetki na jednym obrazie.`;
    },
    formulas: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      return [{ ...colFormula(t, MID), note: `Słaby: ${division(t.clip[WEAK], t.totalClip, d.col)}, mocny: ${division(t.clip[STRONG], t.totalClip, d.col)}. Trzy odsetki z kolumny dają razem 100%.` }];
    },
    apply: (s) => ({ ...s, phase: 'kolumna' }),
  },
  {
    id: 'mozaika',
    title: 'Mozaika',
    what: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      const list = (f: (k: number) => string): string => fmtList([0, 1, 2].map(f));
      return `Klocki gasną, a na ich miejscu stają prostokąty — to [[mozaika]] (mosaic plot). Szerokość kolumny to udział sprzętu we wszystkich sesjach: ${list((k) => fmtPct(shareOf(t, k), d.share))}. Wysokość pomarańczowej części to odsetek z wiersza: ${list((k) => fmtPct(pctRow(t, k), d.row))}. Pole pomarańczowego prostokąta = szerokość × wysokość, czyli odsetek z całości: ${list((k) => fmtPct(pctTotal(t, k), d.tot))}.`;
    },
    why: (s) => {
      const t = tableOf(s);
      const high = argMaxAll([0, 1, 2].map((k) => pctRow(t, k)));
      const big = argMaxAll([0, 1, 2].map((k) => pctTotal(t, k)));
      const names = (ks: number[]): string => fmtList(ks.map((k) => `„${CLASSES[k]}”`));
      const differ = big.length === 1 && high.length === 1 && big[0] !== high[0];
      return `Jeden obraz niesie wszystkie trzy odsetki. Najwyżej sięga pomarańczowa część ${high.length > 1 ? 'kolumn' : 'kolumny'} ${names(high)}: tam przycięcie jest najczęstsze. Największe pomarańczowe pole ma ${big.length > 1 ? 'kilka kolumn' : 'kolumna'} ${names(big)}${differ ? ' — choć nie sięga najwyżej, jest najszersza, bo tego sprzętu jest najwięcej. Stąd bierze się najwięcej przycięć' : ''}. Raport patrzył na pole, inżynier na wysokość. Dalej porównamy wysokości dwóch kolumn liczbą.`;
    },
    formulas: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      return [0, 1, 2].map((k) => ({
        result: term(`pole pomarańczowego prostokąta (${CLASSES[k]})`, pctTotal(t, k), fmtPct(pctTotal(t, k), d.tot), cellTag(k, true)),
        expr: [term(`szerokość: udział ${CLASSES_GEN[k]} sprzętu w sesjach`, shareOf(t, k), fmtNum(shareOf(t, k), 3), `klasa-${k}`), '×', term(`wysokość: odsetek z wiersza (${CLASSES[k]})`, pctRow(t, k), fmtNum(pctRow(t, k), 3), cellTag(k, true))],
      }));
    },
    apply: (s) => ({ ...s, phase: 'mozaika' }),
    animate: { duration: 3, frame: mosaicFrame, lead: 'Bloki klocków zamieniają się w prostokąty o tych samych wymiarach.' },
  },
  {
    id: 'stosunek',
    title: 'Stosunek i punkty procentowe',
    what: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      return `Porównujemy słaby sprzęt z mocnym, na odsetkach z wiersza: ${fmtPct(pctRow(t, WEAK), d.row)} i ${fmtPct(pctRow(t, STRONG), d.row)}. Można to zrobić na dwa sposoby: podzielić jeden przez drugi albo odjąć jeden od drugiego.`;
    },
    why: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      const r = pctRow(t, WEAK) / pctRow(t, STRONG);
      const pp = (pctRow(t, WEAK) - pctRow(t, STRONG)) * 100;
      return `Dzielenie daje [[stosunek]] (ratio): przycięcie na słabym sprzęcie jest ${krotnie(r)} częstsze niż na mocnym. Odejmowanie daje różnicę w [[punkt procentowy|punktach procentowych]] (percentage points): ${ppText(pp, d.row)}. Oba opisy są poprawne. Błędem byłoby „częstsze o ${fmtNum(pp, d.row)}%”: procent przy zmianie znaczy zmianę względną, a ta wynosi tu ${fmtNum(pp, d.row)} / ${fmtNum(pctRow(t, STRONG) * 100, d.row)} = ${fmtPct(pp / (pctRow(t, STRONG) * 100))}. Tę pomyłkę rozbiera pierwsza pułapka.`;
    },
    formulas: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      const a = term('odsetek z wiersza (słaby)', pctRow(t, WEAK), fmtPct(pctRow(t, WEAK), d.row), cellTag(WEAK, true));
      const b = term('odsetek z wiersza (mocny)', pctRow(t, STRONG), fmtPct(pctRow(t, STRONG), d.row), cellTag(STRONG, true));
      const r = pctRow(t, WEAK) / pctRow(t, STRONG);
      const pp = (pctRow(t, WEAK) - pctRow(t, STRONG)) * 100;
      return [
        { result: term('stosunek: słaby / mocny', r, fmtNum(r, 2)), expr: [a, '/', b], note: `Czytaj: „${krotnie(r)} częściej”.` },
        { result: term('różnica w punktach procentowych', pp, fmtNum(pp, d.row)), expr: [a, '−', b], note: `Czytaj: „o ${ppText(pp, d.row)} częściej”.` },
      ];
    },
    apply: (s) => ({ ...s, phase: 'stosunek' }),
  },
  {
    id: 'tempo',
    title: 'Tempo na godzinę',
    what: (s) => {
      const t = tableOf(s);
      const e = exposureOfState(s);
      return `Pod mozaiką trzy paski: łączny czas gry na każdym sprzęcie. Sesja na słabym sprzęcie trwa średnio ${fmtInt(MINUTES[WEAK])} min, na średnim ${fmtInt(MINUTES[MID])}, na mocnym ${fmtInt(MINUTES[STRONG])}. Każda sesja z przycięciem ma ${przyciec(EVENTS_PER_CLIP)}, więc wszystkich przycięć jest ${fmtList(e.events.map((x) => fmtInt(x)))} — razem ${fmtInt(e.totalEvents)} w ${fmtCountCase(t.totalClip, 'sesji', 'sesjach')}. Dzielimy liczbę przycięć przez godziny gry.`;
    },
    why: (s) => {
      const e = exposureOfState(s);
      const dh = numDigits(e.perHour);
      const ds = numDigits(e.perSession);
      return `Tak liczy się [[tempo]] (rate): liczbę zdarzeń na jednostkę [[czas obserwacji|czasu obserwacji]] (exposure). Zdarzenia trzeba dzielić przez to, ile było okazji do ich wystąpienia — tu przez godziny gry. Na sesję słaby sprzęt ma ${fmtFixed(e.perSession[WEAK], ds)} przycięcia, mocny ${fmtFixed(e.perSession[STRONG], ds)}: ${krotnie(e.perSession[WEAK] / e.perSession[STRONG])} więcej. Na godzinę: ${fmtFixed(e.perHour[WEAK], dh)} wobec ${fmtFixed(e.perHour[STRONG], dh)}, czyli ${krotnie(e.perHour[WEAK] / e.perHour[STRONG])} więcej. Różnica bierze się z długości sesji: sesje na słabym sprzęcie są ${krotnie(MINUTES[STRONG] / MINUTES[WEAK])} krótsze niż na mocnym, więc te same przycięcia mieszczą się w krótszym czasie gry.`;
    },
    formulas: (s) => {
      const t = tableOf(s);
      const e = exposureOfState(s);
      const dh = numDigits(e.perHour);
      const ds = numDigits(e.perSession);
      const tempo = (k: number): LiveFormula => ({
        result: term(`tempo (${CLASSES[k]}), przycięcia na godzinę`, e.perHour[k], fmtFixed(e.perHour[k], dh), `czas-${k}`),
        expr: [term(`przycięcia na ${CLASSES_LOC[k]} sprzęcie`, e.events[k], fmtInt(e.events[k]), cellTag(k, true)), '/', term(`godziny gry na ${CLASSES_LOC[k]} sprzęcie`, e.hours[k], fmtNum(e.hours[k], 2), `czas-${k}`)],
      });
      const first = tempo(WEAK);
      first.note = `Skąd liczby: przycięcia = sesje z przycięciem × ${fmtInt(EVENTS_PER_CLIP)} = ${fmtInt(t.clip[WEAK])} × ${fmtInt(EVENTS_PER_CLIP)} = ${fmtInt(e.events[WEAK])}; godziny gry = sesje × minuty / ${fmtInt(MIN_PER_HOUR)} = ${fmtInt(t.n[WEAK])} × ${fmtInt(MINUTES[WEAK])} / ${fmtInt(MIN_PER_HOUR)} = ${fmtNum(e.hours[WEAK], 2)}. Razem dla wszystkich sesji: ${fmtInt(e.totalEvents)} / ${fmtNum(e.totalHours, 2)} = ${fmtFixed(e.totalPerHour, 2)} na godzinę.`;
      const rH = e.perHour[WEAK] / e.perHour[STRONG];
      const rS = e.perSession[WEAK] / e.perSession[STRONG];
      return [
        first,
        tempo(MID),
        tempo(STRONG),
        {
          result: term('stosunek na godzinę: słaby / mocny', rH, fmtNum(rH, 2)),
          expr: [term('tempo (słaby)', e.perHour[WEAK], fmtFixed(e.perHour[WEAK], dh), `czas-${WEAK}`), '/', term('tempo (mocny)', e.perHour[STRONG], fmtFixed(e.perHour[STRONG], dh), `czas-${STRONG}`)],
        },
        {
          result: term('stosunek na sesję: słaby / mocny', rS, fmtNum(rS, 2)),
          expr: [term('przycięcia na sesję (słaby)', e.perSession[WEAK], fmtFixed(e.perSession[WEAK], ds), `klasa-${WEAK}`), '/', term('przycięcia na sesję (mocny)', e.perSession[STRONG], fmtFixed(e.perSession[STRONG], ds), `klasa-${STRONG}`)],
          note: `Przycięcia na sesję = przycięcia / sesje: ${fmtInt(e.events[WEAK])} / ${fmtInt(t.n[WEAK])} = ${fmtFixed(e.perSession[WEAK], ds)} i ${fmtInt(e.events[STRONG])} / ${fmtInt(t.n[STRONG])} = ${fmtFixed(e.perSession[STRONG], ds)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'tempo' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const t = tableOf(s);
      const e = exposureOfState(s);
      const d = digits(t);
      return `Obie liczby są prawdziwe, ale odpowiadają na różne pytania. „${fmtPct(pctCol(t, MID), d.col)} przycięć to średni sprzęt” to odsetek z kolumny: mówi, skąd pochodzi najwięcej zgłoszeń — a pochodzi z miejsca, gdzie sesji jest najwięcej. „Na słabym sprzęcie przycięcie ma ${everyText(pctRow(t, WEAK), d.row)}” to odsetek z wiersza: mówi, gdzie problem jest najczęstszy. Słaby sprzęt ma przycięcia ${krotnie(pctRow(t, WEAK) / pctRow(t, STRONG))} częściej na sesję i ${krotnie(e.perHour[WEAK] / e.perHour[STRONG])} częściej na godzinę gry niż mocny.`;
    },
    why: (s) => {
      const t = tableOf(s);
      const d = digits(t);
      return `Optymalizacja pod słaby sprzęt usuwa problem najczęstszy, pod średni — najliczniejszy. Który wybrać, to decyzja zespołu; statystyka pilnuje, żeby nikt nie pomylił liczb. Dlatego przy każdym odsetku pisz, przez co dzielisz: „${fmtPct(pctRow(t, WEAK), d.row)} sesji NA słabym sprzęcie miało przycięcie” albo „${fmtPct(pctCol(t, WEAK), d.col)} sesji z przycięciem to sesje NA słabym sprzęcie” — i podawaj mianownik.`;
    },
    formulas: (s) => {
      const t = tableOf(s);
      return [
        { ...colFormula(t, MID), note: 'Liczba z raportu: skąd pochodzą przycięcia.' },
        { ...rowFormula(t, WEAK), note: 'Liczba inżyniera: jak często przycięcie zdarza się na danym sprzęcie.' },
      ];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Ziarno domyślne: liczby kroków od ziarna nie zależą (tryb dokładny). Ziarno wybrano skryptem pod pokaz
 * pułapki 2: na górze rankingu stoi Taras z 2 z 4 sesji (jak w treści pułapki), a Tunel jest drugi
 * (tests/lessons/1.12.test.ts, „przebieg domyślny”).
 */
export const DEFAULT_SEED_1_12 = 20;

function question(s: State): string {
  const t = tableOf(s);
  const d = digits(t);
  const w = everyNth(pctRow(t, WEAK));
  const m = everyNth(pctRow(t, MID));
  const eng = w && m ? `na słabym sprzęcie przycięcie ma co ${w} sesja, na średnim — co ${m}` : `na słabym sprzęcie przycięcie ma ${fmtPct(pctRow(t, WEAK), d.row)} sesji, na średnim ${fmtPct(pctRow(t, MID), d.row)}`;
  return `Raport kwartalny: „**${fmtPct(pctCol(t, MID), d.col)} przycięć** przy wejściu do Tunelu pochodzi z sesji na średnim sprzęcie — optymalizujmy pod średni sprzęt”. Inżynier odpowiada: „**${eng}**”. Obie liczby pochodzą z tej samej tabeli ${fmtInt(t.total)} sesji. Kto ma rację — i jak to zapisać, żeby nikt nie pomylił liczb?`;
}

const lesson: Lesson<State> = {
  id: '1.12',
  title: 'Połowa przycięć to średni sprzęt — więc to jego trzeba naprawiać?',
  part: 1,
  level: 'rdzeń',
  requires: ['0.2', '0.3'],
  defaultSeed: DEFAULT_SEED_1_12,
  question,
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
