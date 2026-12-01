/**
 * Lekcja 1.3 — pułapki („kiedy to kłamie”), każda z pokazem na płasko:
 *   1. „mediana jest zawsze lepsza” — łączny czas czekania z czterech miar: 10 graczy z pytania albo 1000 sesji,
 *   2. „ucięcie skrajnych to porządki w danych” — 1000 sesji, 25% na słabym sprzęcie (ładowanie 2,5 razy dłuższe);
 *      kogo naprawdę odcina średnia ucinana.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { BlockItem, Demo, FormulaTerm, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  AXIS_MAX,
  BASE,
  CUT_PCT,
  N_GEN,
  STREAM_TRAP1,
  STREAM_TRAP2,
  TAIL_DEFAULT,
  WEAK_FACTOR,
  WEAK_SHARE,
  cutReport,
  drawHardwareLoads,
  drawZ,
  hardwareCutTruth,
  LOADS,
  loadsFromZ,
  summarize,
  truthRatio,
  type CutReport,
  type HardwareLoads,
  type Summary,
} from './model';
import { TRAP_LAYOUT, compose, countMax, graczy, histCounts, histItems, markActors, overLabel, sek, sesji, timeAxis, titleLabel } from './scene';

const L = TRAP_LAYOUT;
const term = (label: string, value: number, digits = 1, tag?: string): FormulaTerm => ({ label, value, text: fmtNum(value, digits), ...(tag ? { tag } : {}) });

// ───────────────────────────── 1. łączny czas ─────────────────────────────

interface TotalState {
  set: 'gracze' | 'sesje';
  sum: Summary;
}

const ROWS = [
  { key: 'prawda', label: 'prawdziwy łączny czas (suma)', color: 'neutral' as const },
  { key: 'srednia', label: 'średnia × liczba', color: 'blue' as const },
  { key: 'mediana', label: 'mediana × liczba', color: 'orange' as const },
  { key: 'ucinana', label: 'średnia ucinana × liczba', color: 'orange' as const },
];
const ROW_Y = [2.7, 1.1, -0.5, -2.1];
const BX0 = -3.4;
const BW = 9;

function totals(sum: Summary): number[] {
  return [sum.sum, sum.mean * sum.n, sum.median * sum.n, sum.trimMean * sum.n];
}
const digitsOf = (s: TotalState): number => (s.set === 'gracze' ? 2 : 1);

const totalDemo: Demo<TotalState> = {
  params: [
    {
      id: 'zestaw',
      label: 'Dane',
      kind: 'choice',
      default: 'gracze',
      options: [
        { value: 'gracze', label: `${graczy(LOADS.length)} z pytania` },
        { value: 'sesje', label: `${sesji(N_GEN)} z generatora` },
      ],
    },
  ],
  intro: 'Cztery sposoby policzenia łącznego czasu czekania. Prawda to suma wszystkich czasów; pozostałe paski to „miara × liczba”.',
  init(env) {
    const set = env.params.zestaw === 'sesje' ? 'sesje' : 'gracze';
    const values = set === 'gracze' ? LOADS : loadsFromZ(drawZ(env.rng(STREAM_TRAP1), N_GEN), TAIL_DEFAULT);
    return { set, sum: summarize(values) };
  },
  view(s): SceneSpec {
    const t = totals(s.sum);
    const max = Math.max(...t);
    const d = digitsOf(s);
    const items: BlockItem[] = [];
    const labels: LabelItem[] = [titleLabel(L, s.set === 'gracze' ? `Łączny czas czekania: ${graczy(s.sum.n)}` : `Łączny czas czekania: ${sesji(s.sum.n)}`)];
    ROWS.forEach((r, i) => {
      const len = Math.max(0.05, (t[i] / max) * BW);
      items.push({ key: r.key, pos: [BX0 + len / 2, ROW_Y[i], 0], size: [len, 0.9, 0.2], color: r.color, tags: [r.key], info: `${r.label}: ${sek(t[i], d)}` });
      labels.push(
        { key: `n-${r.key}`, pos: [BX0 - 0.3, ROW_Y[i], 0], text: r.label, anchor: 'right', tags: [r.key] },
        { key: `v-${r.key}`, pos: [BX0 + len + 0.2, ROW_Y[i], 0], text: sek(t[i], d), anchor: 'left', style: 'value', tags: [r.key] },
      );
    });
    return {
      camera: L.cam,
      actors: [
        { kind: 'blocks', id: 'paski', shape: 'box', items },
        { kind: 'lines', id: 'prawda', series: [{ key: 'prawda', points: [[BX0 + BW, ROW_Y[0] + 0.7, 0.3], [BX0 + BW, ROW_Y[3] - 0.7, 0.3]], color: 'ink', dashed: true, width: 2, tags: ['prawda'] }] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Pionowa przerywana linia: prawdziwy łączny czas. Pasek średniej sięga jej dokładnie; pomarańczowe paski kończą się przed nią.',
    };
  },
  readouts(s): Readout[] {
    const t = totals(s.sum);
    const d = digitsOf(s);
    return [
      { label: 'prawdziwy łączny czas (s)', text: fmtNum(t[0], d), value: t[0], tag: 'prawda', strong: true },
      { label: 'średnia × liczba (s)', text: fmtNum(t[1], d), value: t[1], tag: 'srednia' },
      { label: 'mediana × liczba (s)', text: fmtNum(t[2], d), value: t[2], tag: 'mediana' },
      { label: 'średnia ucinana × liczba (s)', text: fmtNum(t[3], d), value: t[3], tag: 'ucinana' },
      { label: 'mediana zaniża łączny czas o', text: fmtPct(1 - t[2] / t[0]), value: 1 - t[2] / t[0], tag: 'mediana' },
    ];
  },
  formulas(s): LiveFormula[] {
    const t = totals(s.sum);
    const d = digitsOf(s);
    return [
      {
        result: { label: 'o ile mediana zaniża łączny czas', value: 1 - (s.sum.median * s.sum.n) / s.sum.sum, text: fmtPct(1 - (s.sum.median * s.sum.n) / s.sum.sum), tag: 'mediana' },
        expr: ['1', '−', '(', term('mediana', s.sum.median, 2, 'mediana'), '×', { label: 'liczba', value: s.sum.n, text: fmtInt(s.sum.n) }, ')', '/', term('suma wszystkich czasów', t[0], d, 'prawda')],
      },
    ];
  },
};

// ───────────────────────────── 2. kogo odcina ucięcie ─────────────────────────────

interface CutState {
  on: boolean;
  h: HardwareLoads;
  rep: CutReport;
}

const TRUTH = hardwareCutTruth(CUT_PCT, TAIL_DEFAULT);

const cutDemo: Demo<CutState> = {
  params: [{ id: 'utnij', label: `Ucięcie ${fmtInt(CUT_PCT)}% z każdej strony`, kind: 'toggle', default: false }],
  intro: `${sesji(N_GEN)}: ${fmtPct(WEAK_SHARE)} na słabym sprzęcie (pomarańczowe), u nich ładowanie trwa zwykle ${krotnie(WEAK_FACTOR)} dłużej. Reszta — niebieska.`,
  init(env) {
    const h = drawHardwareLoads(env.rng(STREAM_TRAP2), N_GEN, TAIL_DEFAULT);
    return { on: env.params.utnij === true, h, rep: cutReport(h, CUT_PCT) };
  },
  view(s): SceneSpec {
    const cut = new Uint8Array(s.h.loads.length);
    if (s.on) for (const i of [...s.rep.low, ...s.rep.high]) cut[i] = 1;
    const pick = (weak: number, isCut: number): number[] => Array.from(s.h.loads).filter((_, i) => s.h.weak[i] === weak && cut[i] === isCut);
    const hs = [pick(0, 0), pick(1, 0), pick(0, 1), pick(1, 1)].map((v) => histCounts(v, AXIS_MAX));
    const total = hs[0].counts.map((_, k) => hs.reduce((a, h) => a + h.counts[k], 0));
    const yMax = countMax(Math.max(...total));
    const sum = summarize(s.h.loads, CUT_PCT);
    const m = markActors(
      L,
      AXIS_MAX,
      [{ key: 'mediana', value: sum.median, text: `mediana ${sek(sum.median)}`, row: 0 }],
      s.on ? [{ key: 'srednia', value: sum.mean, text: `średnia ${sek(sum.mean)}`, row: 0, color: 'muted' }, { key: 'ucinana', value: sum.trimMean, text: `średnia ucinana ${sek(sum.trimMean)}`, row: 1 }] : [{ key: 'srednia', value: sum.mean, text: `średnia ${sek(sum.mean)}`, row: 0 }],
    );
    const nHigh = s.rep.high.length;
    return compose(L, {
      axis: timeAxis(L, AXIS_MAX),
      bricks: [],
      bars: histItems(
        L,
        [
          { counts: hs[0].counts, color: 'blue', tag: 'inny', name: 'pozostały sprzęt' },
          { counts: hs[1].counts, color: 'orange', tag: 'slaby', name: 'słaby sprzęt' },
          { counts: hs[2].counts, color: 'blue', opacity: 0.25, tag: 'odciete', name: 'pozostały sprzęt, odcięte' },
          { counts: hs[3].counts, color: 'orange', opacity: 0.25, tag: 'odciete', name: 'słaby sprzęt, odcięte' },
        ],
        AXIS_MAX,
        yMax,
      ),
      lines: m.lines,
      labels: [
        titleLabel(L, `${sesji(N_GEN)}: słaby sprzęt i pozostały`),
        ...m.labels,
        ...(s.on ? [{ key: 'licznik', pos: [L.x1, L.upRows[1], 0] as [number, number, number], text: `odcięte od góry: słaby sprzęt ${fmtInt(s.rep.weakHigh)} z ${fmtInt(nHigh)}`, anchor: 'right' as const, style: 'muted' as const }] : []),
        ...overLabel(L, hs.reduce((a, h) => a + h.over, 0), AXIS_MAX),
      ],
      caption: s.on ? 'Przygaszone słupki: sesje odcięte z obu końców szeregu. Pomarańczowe: słaby sprzęt.' : 'Pomarańczowe: sesje na słabym sprzęcie, niebieskie: pozostałe. Słupki stoją jeden na drugim.',
    });
  },
  readouts(s): Readout[] {
    const sum = summarize(s.h.loads, CUT_PCT);
    const nHigh = s.rep.high.length;
    const nLow = s.rep.low.length;
    return [
      { label: 'słaby sprzęt wśród wszystkich sesji', text: `${fmtInt(s.rep.weakAll)} z ${fmtInt(s.h.loads.length)} (${fmtPct(s.rep.weakAll / s.h.loads.length)})`, tag: 'slaby' },
      { label: 'słaby sprzęt wśród odciętych od góry', text: `${fmtInt(s.rep.weakHigh)} z ${fmtInt(nHigh)} (${fmtPct(s.rep.weakHigh / nHigh)})`, strong: true, tag: 'odciete' },
      { label: 'słaby sprzęt wśród odciętych od dołu', text: `${fmtInt(s.rep.weakLow)} z ${fmtInt(nLow)} (${fmtPct(s.rep.weakLow / nLow)})`, tag: 'odciete' },
      { label: 'średnia (s)', text: fmtFixed(sum.mean, 2), value: sum.mean, tag: 'srednia' },
      { label: `średnia ucinana ${fmtInt(CUT_PCT)}% (s)`, text: fmtFixed(sum.trimMean, 2), value: sum.trimMean, tag: 'ucinana' },
    ];
  },
  formulas(s): LiveFormula[] {
    const nHigh = s.rep.high.length;
    return [
      {
        result: { label: 'udział słabego sprzętu wśród odciętych od góry', value: s.rep.weakHigh / nHigh, text: fmtPct(s.rep.weakHigh / nHigh), tag: 'odciete' },
        expr: [{ label: 'odcięte od góry na słabym sprzęcie', value: s.rep.weakHigh, text: fmtInt(s.rep.weakHigh), tag: 'odciete' }, '/', { label: 'wszystkie odcięte od góry', value: nHigh, text: fmtInt(nHigh) }],
        note: `Wśród wszystkich sesji słaby sprzęt to ${fmtPct(s.rep.weakAll / s.h.loads.length)}.`,
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

/** 1 − 1 / iloraz, z ilorazem zaokrąglonym do trzech miejsc tak jak w tekście. */
const LOSS_TRUTH = 1 - 1000 / Math.round(truthRatio(TAIL_DEFAULT) * 1000);
const N10 = LOADS.length;

export const traps: Trap[] = [
  {
    id: 'zawsze-mediana',
    title: 'Mediana jest zawsze lepsza',
    claim: '„Mediana jest odporna, średnia nie. Więc wszędzie, gdzie mogę, raportuję medianę.”',
    body: `Odporność to zaleta tylko wtedy, gdy pytanie dotyczy typowego gracza. Gdy pytanie dotyczy sumy — łącznego czasu czekania, godzin pracy serwerów, kosztu — potrzebna jest średnia, bo tylko ona przelicza się na sumę: suma = średnia × liczba.\n\nU ${graczy(N10)} z pytania prawdziwy łączny czas to ${sek(BASE.sum, 1)}. Średnia × liczba daje ${fmtNum(BASE.mean, 2)} × ${fmtInt(N10)} = ${fmtNum(BASE.mean * N10, 2)} s, mediana × liczba — ${fmtNum(BASE.median, 2)} × ${fmtInt(N10)} = ${fmtNum(BASE.median * N10, 2)} s, średnia ucinana × liczba — ${fmtNum(BASE.trimMean, 2)} × ${fmtInt(N10)} = ${fmtNum(BASE.trimMean * N10, 2)} s. Przy ${sesjiLocal(N_GEN)} z ogonem ${fmtNum(TAIL_DEFAULT, 2)} suma liczona z mediany zaniża łączny czas średnio o 1 − 1 / ${fmtFixed(truthRatio(TAIL_DEFAULT), 3)} = ${fmtFixed(LOSS_TRUTH, 2)}, czyli ok. ${fmtPct(LOSS_TRUTH)}: tyle sekund niosą długie ładowania, których mediana nie widzi.`,
    watch: 'Przełącz dane z graczy na sesje z generatora. Patrz, gdzie kończą się paski mediany i średniej ucinanej względem przerywanej linii prawdziwej sumy.',
    demo: totalDemo,
    fix: { lessonId: '1.13', text: 'Średnia ważona: kiedy średnie da się składać w sumy' },
  },
  {
    id: 'porzadki',
    title: 'Ucięcie skrajnych to porządki w danych',
    claim: `„Utnę po ${fmtInt(CUT_PCT)}% z każdej strony, to wyrzucę śmieci, a średnia ucinana ładnie wygląda w raporcie.”`,
    body: `Ucięte sesje to często prawdziwi gracze, a nie błędy pomiaru. W tym świecie ${fmtPct(WEAK_SHARE)} sesji to słaby sprzęt, na którym ładowanie trwa zwykle ${krotnie(WEAK_FACTOR)} dłużej. Średnia ucinana odcina od góry przede wszystkim ich: w świecie generatora słaby sprzęt to ok. ${fmtPct(TRUTH.high)} sesji odciętych od góry (choć tylko ${fmtPct(WEAK_SHARE)} wszystkich), a od dołu — ok. ${fmtPct(TRUTH.low)}. Z ${sesjiGenLocal(N_GEN)} wychodzi zwykle blisko tych liczb; dokładny wynik widać w odczytach pokazu. Ich problem znika z wykresu i z raportu.\n\nOdcięcie ustal z góry, zanim zobaczysz wynik, i raportuj, kogo dotyczy: ilu odciętych, z jakiego sprzętu. Jeśli skrajne wartości są podejrzane, sprawdź je osobno (lekcja 1.6), zamiast po cichu wyrzucać.`,
    watch: 'Włącz ucięcie. Patrz, jaki kolor mają przygaszone słupki po prawej stronie i po lewej, i porównaj odczyt „słaby sprzęt wśród odciętych od góry” z udziałem słabego sprzętu wśród wszystkich sesji.',
    demo: cutDemo,
    fix: { lessonId: '1.6', text: 'Wykres pudełkowy: które pomiary odstają i co z nimi zrobić' },
  },
];

function sesjiLocal(n: number): string {
  return `${fmtInt(n)} sesjach`;
}
function sesjiGenLocal(n: number): string {
  return `${fmtInt(n)} sesji`;
}

/** Do testów. */
export const _trapData = { TRUTH, LOSS_TRUTH };
