/**
 * Lekcja 3.10 — pułapki (sceny płaskie, obszar ok. 667 × 450 px):
 *   1. „dwie minuty ciszy to anomalia” — doba błędów w czterech pasach po 6 godzin, lampki nad przerwami dłuższymi
 *      niż próg; suwak progu i odczyt alarmów na dobę (wzór: ok. 53 przy 120 s);
 *   2. „każde czekanie nie ma pamięci” — przełącznik „przerwy między błędami / czasy ładowania” (gamma: kształt 3,
 *      skala 0,8 s): ta sama operacja co w kroku 4; dla ładowania obrys reszty nie pokrywa się ze słupkami.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import { BIN_W, DAY_GAPS, DAY_MIN, LOAD, MEAN0, NB, NEXT, SEC, STREAM_TRAP, TRAP_THR, WAIT, ALARM, binCounts, countAbove, drawLoads, stepNo, drawUniforms, gapsOf, loadDist, loadEndChance, loadMeanLeft, pdfExp, residual, round, sfExp, summary } from './model';
import { type Box, histActors, histTop, label, p3, p4, p5, term } from './scene';

const CAM: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 };
const LEFT = -11;
const RIGHT = 11;
const TITLE_Y = 7.05;
const LEGEND_Y = 6.4;
const M = fmtInt(MEAN0);

function frame(actors: ActorSpec[], labels: LabelItem[], title: string, legend: string, caption: string, counter?: string): SceneSpec {
  const all: LabelItem[] = [
    ...labels,
    label('tytul', [LEFT, TITLE_Y, 0], title, { style: 'title', anchor: 'left', keepLit: true }),
    label('legenda', [LEFT, LEGEND_Y, 0], legend, { style: 'muted', anchor: 'left' }),
  ];
  if (counter) all.push(label('licznik', [RIGHT, TITLE_Y, 0], counter, { style: 'value', color: 'orange', anchor: 'right', tags: ['ogon'] }));
  return { camera: CAM, actors: [...actors, { kind: 'labels', id: 'podpisy', items: all }], caption };
}

// ───────────────────────────── 1. alarm ciszy ─────────────────────────────

export interface SilenceState {
  thr: number;
  g: Float64Array;
}

const ROWS = 4;
const ROW_S = (DAY_MIN * SEC) / ROWS;
const ROW_Y = [4.3, 1.6, -1.1, -3.8];
const X0 = -10;
const X1 = 10;
const hourText = (h: number): string => `${fmtInt(h)}:00`;

/** Długie przerwy doby: [początek (s od północy), długość (s)] dla przerw dłuższych niż próg, zaczętych w tej dobie. */
export function longGaps(g: Float64Array, thr: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let t = 0;
  for (let i = 0; i < g.length && t < DAY_MIN * SEC; i++) {
    if (g[i] > thr) out.push([t, g[i]]);
    t += g[i];
  }
  return out;
}

function silenceView(s: SilenceState): SceneSpec {
  const tx = (sec: number): number => X0 + (sec / ROW_S) * (X1 - X0);
  const segs: BlockItem[] = [];
  const lamps: BlockItem[] = [];
  const strips: BlockItem[] = [];
  const actors: ActorSpec[] = [];
  const long = longGaps(s.g, s.thr);
  long.forEach(([t0, len], k) => {
    const row = Math.min(ROWS - 1, Math.floor(t0 / ROW_S));
    const a = t0 - row * ROW_S;
    const b = Math.min(ROW_S, a + len);
    const y = ROW_Y[row];
    const info = `cisza ${fmtNum(len, 1)} s od ${hourText(Math.floor(t0 / 3600))}`;
    segs.push({ key: k, pos: [(tx(a) + tx(b)) / 2, y + 0.12, 0.2], size: [Math.max(0.04, tx(b) - tx(a)), 0.34, 0.1], color: 'orange', tags: ['ogon'], info });
    lamps.push({ key: k, pos: [(tx(a) + tx(b)) / 2, y + 0.62, 0.3], size: 0.2, color: 'orange', glow: true, tags: ['ogon'], info });
  });
  for (let r = 0; r < ROWS; r++) {
    strips.push({ key: r, pos: [0, ROW_Y[r] + 0.12, 0], size: [X1 - X0, 0.34, 0.05], color: 'blueSoft', tags: ['dane'], info: `${hourText(r * 6)}–${hourText(r * 6 + 6)}: błędy i krótkie przerwy` });
    const ticks = Array.from({ length: 7 }, (_, h) => ({ t: h / 6, ...(h % 2 === 0 ? { label: hourText(r * 6 + h) } : {}) }));
    actors.push({ kind: 'axis', id: `os-${r}`, from: [X0, ROW_Y[r] - 0.08, 0], to: [X1, ROW_Y[r] - 0.08, 0], ticks });
  }
  return frame(
    [{ kind: 'blocks', id: 'pasy', shape: 'box', items: strips }, { kind: 'blocks', id: 'cisze', shape: 'box', items: segs }, { kind: 'blocks', id: 'lampki', shape: 'sphere', items: lamps, glowMinSize: 0.35 }, ...actors],
    [],
    `Doba błędów: cisze dłuższe niż ${fmtInt(s.thr)} s`,
    `pas: ${fmtInt(ROW_S / 3600)} godzin pracy serwera · pomarańczowy odcinek z lampką: cisza dłuższa niż próg`,
    'Każda lampka to alarm „serwer zawieszony”, choć serwer działa i błędy przychodzą ze stałym tempem.',
    `alarmów: ${fmtInt(long.length)}`,
  );
}

const silenceDemo: Demo<SilenceState> = {
  params: [{ id: 'prog', label: 'Próg alarmu ciszy (s)', kind: 'slider', default: ALARM, min: TRAP_THR.min, max: TRAP_THR.max, step: TRAP_THR.step, format: (v) => `${fmtInt(v)} s` }],
  intro: `Zdrowy serwer, błędy średnio co ${M} s przez całą dobę. Przesuń próg i patrz, ile lampek się pali. Nowa doba — inne losowanie niż w krokach.`,
  init: (env) => ({ thr: Math.round(Math.min(TRAP_THR.max, Math.max(TRAP_THR.min, typeof env.params.prog === 'number' ? env.params.prog : ALARM))), g: gapsOf(drawUniforms(env, DAY_GAPS, STREAM_TRAP), MEAN0) }),
  view: silenceView,
  readouts(s): Readout[] {
    const n = longGaps(s.g, s.thr).length;
    const f = DAY_GAPS * round(sfExp(s.thr, MEAN0), 5);
    return [
      { label: `alarmów na dobę przy progu ${fmtInt(s.thr)} s — wzór`, text: fmtFixed(f, 1), value: round(f, 1), tag: 'ogon', strong: true },
      { label: 'alarmów w tej dobie — dane', text: fmtInt(n), value: n, tag: 'ogon', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const p = round(sfExp(s.thr, MEAN0), 5);
    return [
      { result: term(`szansa ciszy dłuższej niż ${fmtInt(s.thr)} s`, p, p5(p), 'ogon'), expr: ['e do potęgi (', term('minus próg (s)', -s.thr, `−${fmtInt(s.thr)}`), '/', term('średnia przerwa (s)', MEAN0, M), ')'] },
      { result: term('alarmów na dobę (wzór)', round(DAY_GAPS * p, 1), fmtFixed(DAY_GAPS * p, 1), 'ogon'), expr: [term('przerwy w dobie', DAY_GAPS, fmtInt(DAY_GAPS)), '×', term('szansa ciszy dłuższej niż próg', p, p5(p), 'ogon')] },
    ];
  },
};

// ───────────────────────────── 2. ładowanie ma pamięć ─────────────────────────────

export interface MemoryState {
  load: boolean;
  g: Float64Array;
  loads: Float64Array;
}

const BOX: Box = { x0: -8.5, x1: 10.4, y0: -5.7, h: 9.2 };
/** Ustawienia obu wariantów: koszyki, czekanie, „najbliższe” okno. */
export function kindOf(load: boolean) {
  return load ? { bw: LOAD.bw, nb: LOAD.nb, wait: LOAD.wait, next: LOAD.next, pdf: (x: number) => loadDist.pdf(x) } : { bw: BIN_W, nb: NB, wait: WAIT, next: NEXT, pdf: (x: number) => pdfExp(x, MEAN0) };
}
const unit = (load: boolean, x: number): string => (load ? `${fmtNum(x, 1)} s` : `${fmtInt(x)} s`);
/** Szansa końca w najbliższym oknie: na starcie i po czekaniu (wzór). */
export function endChances(load: boolean): { start: number; after: number } {
  const k = kindOf(load);
  if (load) return { start: loadEndChance(0, k.next), after: loadEndChance(k.wait, k.next) };
  const p = 1 - sfExp(k.next, MEAN0);
  return { start: p, after: p };
}

/** Pułapka 2, przerwy: średnia reszty z danych to liczba losowa — typowy rozrzut = średnia / pierwiastek z liczby przerw. */
export function restSpread(g: ArrayLike<number>, wait: number): string {
  const r = residual(g, wait);
  if (r.n === 0) return '';
  const spread = MEAN0 / Math.sqrt(r.n);
  return `Z ${fmtInt(r.n)} przerw średnia reszty skacze o ok. ${fmtNum(round(spread, 1), 1)} s w każdą stronę (tu ${fmtNum(round(r.excess / r.n, 1), 1)} s); ze wzoru dokładnie ${fmtInt(MEAN0)} s, tyle samo co cała przerwa.`;
}

function memoryView(s: MemoryState): SceneSpec {
  const k = kindOf(s.load);
  const g = s.load ? s.loads : s.g;
  const counts = binCounts(g, k.bw, k.nb);
  const m = countAbove(g, k.wait);
  const resid = binCounts(g, k.bw, k.nb, k.wait).map((c) => (m > 0 ? (c * g.length) / m : 0));
  const model = { n: g.length, pdf: k.pdf };
  const h = histActors(BOX, {
    bw: k.bw,
    nb: k.nb,
    counts,
    orangeFrom: Math.round(k.wait / k.bw),
    model,
    resid: { heights: resid, opacity: 1 },
    vline: { x: k.wait, text: `po ${unit(s.load, k.wait)}` },
    markers: [],
    top: histTop(counts, model, k.bw, resid),
    xTitle: s.load ? 'czas ładowania (s)' : 'długość przerwy (s)',
    yTitle: s.load ? 'liczba ładowań' : 'liczba przerw',
    xFmt: (v) => fmtNum(v, 1),
  });
  return frame(
    h.actors,
    h.labels,
    s.load ? `Czasy ładowania sceny: reszta po ${unit(true, k.wait)}` : `Przerwy między błędami: reszta po ${unit(false, k.wait)}`,
    `słupki: wszystkie · pomarańczowe: dłuższe niż ${unit(s.load, k.wait)} · obrys przerywany: reszta czekania (udziały)`,
    s.load ? 'Obrys reszty stoi przy zerze i jest węższy niż słupki: ładowanie, które już trwa, kończy się szybciej.' : `Obrys reszty pokrywa się ze słupkami: po minucie ciszy czekamy tak samo jak od początku. ${restSpread(g, k.wait)}`,
  );
}

const memoryDemo: Demo<MemoryState> = {
  params: [{ id: 'ladowanie', label: 'Czasy ładowania zamiast przerw między błędami', kind: 'toggle', default: false }],
  intro: `Ta sama operacja co w kroku ${fmtInt(stepNo("pamiec"))}: bierzemy tylko te czekania, które już trwają dłużej niż próg, odejmujemy próg i porównujemy resztę z pierwotnym histogramem.`,
  init: (env) => ({ load: env.params.ladowanie === true, g: gapsOf(drawUniforms(env, DAY_GAPS, STREAM_TRAP), MEAN0), loads: drawLoads(env, DAY_GAPS) }),
  view: memoryView,
  readouts(s): Readout[] {
    const k = kindOf(s.load);
    const g = s.load ? s.loads : s.g;
    const d = summary(g);
    const r = residual(g, k.wait, k.next);
    const c = endChances(s.load);
    const left = r.n > 0 ? r.excess / r.n : 0;
    const digits = s.load ? 2 : 1;
    const within = `szansa końca w ciągu ${k.next === 1 ? 'następnej sekundy' : `następnych ${fmtInt(k.next)} s`}`;
    return [
      { label: `${within} — na starcie (wzór)`, text: p3(c.start), value: round(c.start, 3) },
      { label: `${within} — po ${unit(s.load, k.wait)} czekania (wzór)`, text: p3(c.after), value: round(c.after, 3), strong: true },
      { label: 'średni czas — dane', text: `${fmtFixed(d.mean, digits)} s`, value: round(d.mean, digits) },
      { label: `średnio zostaje po ${unit(s.load, k.wait)} — dane (z ${fmtInt(r.n)})`, text: `${fmtFixed(left, digits)} s`, value: round(left, digits), tag: 'reszta', strong: true },
      ...(s.load ? [] : [{ label: `średnio zostaje po ${unit(false, k.wait)} — wzór`, text: `${fmtInt(MEAN0)} s`, value: MEAN0, tag: 'reszta' }]),
    ];
  },
  formulas(s): LiveFormula[] {
    if (!s.load) {
      const e = round(sfExp(NEXT, MEAN0), 3);
      return [{ result: term(`szansa błędu w najbliższych ${fmtInt(NEXT)} s — zawsze, także po ${fmtInt(WAIT)} s ciszy`, round(1 - e, 3), p3(1 - e)), expr: ['1', '−', term(`szansa ${fmtInt(NEXT)} s ciszy`, e, p3(e))] }];
    }
    const a = round(loadDist.cdf(LOAD.wait + LOAD.next), 4);
    const b = round(loadDist.cdf(LOAD.wait), 4);
    const c = round(loadDist.sf(LOAD.wait), 4);
    return [
      {
        result: term(`szansa końca w ${fmtInt(LOAD.wait)}–${fmtInt(LOAD.wait + LOAD.next)} s, gdy trwa już ${fmtInt(LOAD.wait)} s`, round((a - b) / c, 3), p3((a - b) / c), 'reszta'),
        expr: ['(', term(`szansa końca do ${fmtInt(LOAD.wait + LOAD.next)} s`, a, p4(a)), '−', term(`szansa końca do ${fmtInt(LOAD.wait)} s`, b, p4(b)), ')', '/', term(`szansa, że trwa dłużej niż ${fmtInt(LOAD.wait)} s`, c, p4(c))],
        note: `Na starcie ta sama szansa (koniec w pierwszej sekundzie) wynosi tylko ${p3(loadEndChance(0))}.`,
      },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const F120 = round(DAY_GAPS * round(sfExp(ALARM, MEAN0), 5), 1);
const L0 = endChances(true);
const LOAD_MEAN = LOAD.shape * LOAD.scale;

export const traps: Trap[] = [
  {
    id: 'cisza',
    title: 'Dwie minuty ciszy to anomalia',
    claim: `„Średnio błąd jest co ${M} s, więc ${fmtInt(ALARM / SEC)} minuty bez błędu znaczą, że serwer przestał logować.”`,
    body: `${fmtInt(ALARM)} s to ${fmtNum(ALARM / MEAN0, 1)} × średnia przerwa, więc wygląda na dużo. Ale przy stałym tempie szansa ciszy dłuższej niż ${fmtInt(ALARM)} s wynosi e^(−${fmtInt(ALARM)} / ${M}) = ${p5(sfExp(ALARM, MEAN0))}, a przerw w dobie jest ${fmtInt(DAY_GAPS)}: ${fmtInt(DAY_GAPS)} × ${p5(sfExp(ALARM, MEAN0))} = ${fmtNum(F120, 1)}. Ok. ${fmtInt(Math.round(F120))} alarmów na dobę przy całkiem zdrowym serwerze — rzadkie w jednej przerwie staje się codzienne w skali doby.\n\nPróg ciszy wybiera się pod liczbę fałszywych alarmów, którą da się znieść, i liczy z rozkładu przerw. Progi anomalii dla danych telemetrycznych buduje lekcja 10.6.`,
    watch: `Przesuń próg. Policz lampki przy ${fmtInt(ALARM)} s, potem znajdź próg, przy którym w dobie pali się najwyżej jedna lub dwie. Porównaj odczyt „wzór” z „dane”.`,
    demo: silenceDemo,
    fix: { lessonId: '10.6', text: 'Wykrywanie anomalii: progi z rozkładu, nie „na oko”' },
  },
  {
    id: 'ladowanie',
    title: 'Każde czekanie nie ma pamięci',
    claim: `„Ładowanie trwa już ${fmtInt(LOAD.wait)} s — to nic nie mówi o tym, kiedy się skończy.”`,
    body: `Brak pamięci ma tylko czekanie na zdarzenie przychodzące ze stałym tempem. Ładowanie sceny ma etapy (tu: ${fmtInt(LOAD.shape)} paczki danych po średnio ${fmtNum(LOAD.scale, 1)} s — rozkład z lekcji 3.11), więc postęp się zbiera. Szansa, że ładowanie skończy się w najbliższej sekundzie, rośnie z ${fmtPct(round(L0.start, 2))} na starcie do ${fmtPct(round(L0.after, 2))} po ${fmtInt(LOAD.wait)} s czekania. Średnio ładowanie trwa ${fmtNum(LOAD_MEAN, 1)} s, a po ${fmtInt(LOAD.wait)} s zostaje już tylko ok. ${fmtNum(round(loadMeanLeft(LOAD.wait), 1), 1)} s.\n\nInaczej bywa też z sesjami i zużyciem sprzętu: przy sesjach szansa końca z czasem maleje (kto został długo, zwykle zostaje dalej), przy zużyciu rośnie (lekcja 3.14). Zanim użyjesz wzoru wykładniczego, sprawdź na danych, czy reszta czekania wygląda jak całość.`,
    watch: `Włącz przełącznik. Dla przerw między błędami obrys reszty leży na słupkach; dla ładowania stoi przy zerze, jest węższy i wyższy. Porównaj odczyty „na starcie” i „po ${fmtInt(LOAD.wait)} s czekania”.`,
    demo: memoryDemo,
    fix: { lessonId: '3.11', text: 'Gamma i Erlanga: czas do końca kilku etapów' },
  },
];
