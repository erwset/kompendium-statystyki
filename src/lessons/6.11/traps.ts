/**
 * Lekcja 6.11 — pułapki.
 *   1. „Średnia i rozrzut się zgadzają, więc kształt też” — przełącznik „dodaj doczyt 25 s”: krzywa momentów
 *      przeskakuje (kształt poniżej 1), krzywa wiarygodności zmienia się mniej; odczyt szansy doczytu ponad 5 s.
 *   2. „Przepis zawsze coś zwróci” — suwak udziału użytkowników „wszystko albo nic”: wariancja dochodzi do
 *      średnia × (1 − średnia), wspólny czynnik a + b spada do zera (przez liczbę − 1 — poniżej zera).
 */
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec, Trap } from '../../engine/types';
import { betaDist, gammaDist } from '../../stats/dist';
import {
  ALL_OR_NONE,
  FIT,
  LOAD_AXIS,
  LOAD_BIN,
  LOAD_VAR,
  N_LOAD,
  N_USERS,
  OUT,
  OUTLIER,
  OUT_SHOWN,
  SHARE_AXIS,
  SHARE_BIN,
  SHARE_MEAN,
  TAIL_FIT,
  TAIL_OUT,
  THRESHOLD,
  TRUE_SCALE,
  TRUE_SHAPE,
  betaFromMoments,
  loadData,
  mixedShares,
  mleOf,
  momentsOf,
  roundTo,
  shareData,
} from './model';
import { L_TRAP, f2, histPeak, niceMax, pct1, scene, sec, table, yLoad } from './scene';

// ───────────────────────────── pułapka 1 ─────────────────────────────

interface T1State {
  load: Float64Array;
  on: boolean;
}

const trap1Demo: Demo<T1State> = {
  intro: `Przełącznik dokłada do ${fmtInt(N_LOAD)} doczytów jeden zerwany doczyt ${sec(OUTLIER, 0)}.`,
  params: [{ id: 'odstajacy', label: `Dodaj doczyt ${sec(OUTLIER, 0)}`, kind: 'toggle', default: false }],
  init: (env: Env) => ({ load: loadData(env), on: env.params.odstajacy === true }),
  view(s): SceneSpec {
    const ml = mleOf(s.load);
    const fit = s.on ? OUT : FIT;
    const m = s.on ? ml.out : ml.clean;
    return scene(L_TRAP, {
      kind: 'czas',
      data: s.load,
      axis: LOAD_AXIS,
      bin: LOAD_BIN,
      axisTitle: 'czas doczytu (s)',
      outlier: s.on ? OUTLIER : null,
      curves: { prawda: gammaDist(TRUE_SHAPE, TRUE_SCALE), mle: gammaDist(m.shape, m.scale), fit: gammaDist(fit.shape, fit.scale) },
      yMax: yLoad(s.load),
      table: table('Kształt', ['momenty', 'wiarygodność'], [{ header: s.on ? `z doczytem ${sec(OUTLIER, 0)}` : `bez doczytu ${sec(OUTLIER, 0)}`, cells: [{ text: f2(fit.shape), tag: 'krzywa', strong: true }, { text: f2(m.shape), tag: 'mle' }] }]),
      caption: s.on ? `${fmtInt(N_LOAD)} doczytów i jeden zerwany (${sec(OUTLIER, 0)}, za przerwą osi).` : `${fmtInt(N_LOAD)} doczytów bez wartości odstającej.`,
    });
  },
  readouts(s): Readout[] {
    const ml = mleOf(s.load);
    const mlOver = (g: { shape: number; scale: number }): number => gammaDist(g.shape, g.scale).sf(THRESHOLD);
    const t = `szansa doczytu > ${fmtInt(THRESHOLD)} s`;
    return [
      { label: 'kształt: metoda momentów', text: s.on ? f2(OUT_SHOWN.shape) : f2(FIT.shape), value: roundTo(s.on ? OUT_SHOWN.shape : FIT.shape, 2), tag: 'krzywa' },
      { label: 'kształt: największa wiarygodność', text: f2((s.on ? ml.out : ml.clean).shape), value: roundTo((s.on ? ml.out : ml.clean).shape, 2), tag: 'mle' },
      s.on ? { label: `${t}: momenty`, text: `${pct1(TAIL_FIT.over)} → ${pct1(TAIL_OUT.over)}`, tag: 'krzywa', strong: true } : { label: `${t}: momenty`, text: pct1(TAIL_FIT.over), value: roundTo(TAIL_FIT.over, 3), tag: 'krzywa' },
      s.on
        ? { label: `${t}: wiarygodność`, text: `${pct1(mlOver(ml.clean))} → ${pct1(mlOver(ml.out))}`, tag: 'mle' }
        : { label: `${t}: wiarygodność`, text: pct1(mlOver(ml.clean)), value: roundTo(mlOver(ml.clean), 3), tag: 'mle' },
    ];
  },
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

interface T2State {
  pct: number;
  shares: Float64Array;
  nMinus1: boolean;
}

/** Średnia, wariancja (przez n albo n − 1) i beta z momentów. */
export function t2Numbers(s: T2State): { mean: number; variance: number; limit: number; fit: ReturnType<typeof betaFromMoments> } {
  const m = momentsOf(s.shares);
  const n = s.shares.length;
  const variance = s.nMinus1 ? (m.variance * n) / (n - 1) : m.variance;
  return { mean: m.mean, variance, limit: m.mean * (1 - m.mean), fit: betaFromMoments(m.mean, variance) };
}

const trap2Demo: Demo<T2State> = {
  intro: `Suwak zamienia część z ${fmtInt(N_USERS)} użytkowników na takich, którzy robią wszystkie zadania albo żadnego (${fmtPct(SHARE_MEAN)} z nich wszystkie).`,
  params: [
    { id: 'wszystkoAlboNic', label: 'Użytkownicy „wszystko albo nic”', kind: 'slider', default: 0, values: [...ALL_OR_NONE], format: (v) => `${fmtInt(v)}%` },
    { id: 'nMinus1', label: 'Wariancja przez liczbę − 1 (jak domyślnie w pandas)', kind: 'toggle', default: false },
  ],
  init(env) {
    const pct = ALL_OR_NONE.includes(Number(env.params.wszystkoAlboNic)) ? Number(env.params.wszystkoAlboNic) : 0;
    return { pct, shares: mixedShares(shareData(env), pct), nMinus1: env.params.nMinus1 === true };
  },
  view(s): SceneSpec {
    const r = t2Numbers(s);
    const peak = histPeak(s.shares, SHARE_AXIS, SHARE_BIN);
    return scene(L_TRAP, {
      kind: 'udzial',
      data: s.shares,
      axis: SHARE_AXIS,
      bin: SHARE_BIN,
      axisTitle: 'udział ukończonych zadań',
      outlier: null,
      curves: { fit: r.fit.ok ? betaDist(r.fit.a, r.fit.b) : null },
      yMax: niceMax(Math.max(peak, 2)),
      table: table('Beta z momentów', ['wartość'], [
        { header: 'wariancja', cells: [{ text: fmtFixed(r.variance, 4), tag: 'dane' }] },
        { header: 'granica: średnia × (1 − średnia)', cells: [{ text: fmtFixed(r.limit, 4) }] },
        { header: 'a + b', cells: [{ text: fmtFixed(r.fit.sum, 4), tag: 'krzywa', strong: !r.fit.ok }] },
      ]),
      caption: r.fit.ok
        ? `${fmtInt(s.pct)}% użytkowników „wszystko albo nic”. Pomarańczowa krzywa: beta z metody momentów.`
        : `${fmtInt(s.pct)}% użytkowników „wszystko albo nic”: metoda momentów nie daje żadnej bety.`,
    });
  },
  readouts(s): Readout[] {
    const r = t2Numbers(s);
    return [
      { label: 'średnia', text: fmtFixed(r.mean, 3), value: roundTo(r.mean, 3) },
      { label: 'wariancja', text: fmtFixed(r.variance, 4), value: roundTo(r.variance, 4), tag: 'dane' },
      { label: 'wspólny czynnik a + b', text: fmtFixed(r.fit.sum, 4), value: roundTo(r.fit.sum, 4), tag: 'krzywa' },
      r.fit.ok
        ? { label: 'dopasowana beta', text: `a ${fmtFixed(r.fit.a, 2)}, b ${fmtFixed(r.fit.b, 2)}`, tag: 'krzywa', strong: r.fit.a < 1 && r.fit.b < 1 }
        : { label: 'dopasowana beta', text: 'parametry niemożliwe', tag: 'krzywa', strong: true },
    ];
  },
};

// ───────────────────────────── teksty ─────────────────────────────

const LIMIT = SHARE_MEAN * (1 - SHARE_MEAN);
const V1 = roundTo((LIMIT * N_USERS) / (N_USERS - 1), 4);
const C1 = roundTo(LIMIT / V1 - 1, 4);

export const traps: Trap[] = [
  {
    id: 'odstajacy',
    title: 'Średnia i rozrzut się zgadzają, więc kształt też',
    claim: '„Krzywa ma dokładnie średnią i odchylenie moich doczytów — więc dobrze je opisuje.”',
    body: `Kusi, bo dopasowanie trafia w dwie liczby z danych co do cyfry. Ale te dwie liczby same łatwo się psują. Jeden zerwany doczyt ${sec(OUTLIER, 0)} podnosi wariancję z ${f2(LOAD_VAR)} do ${f2(OUT_SHOWN.variance)}, czyli ${krotnie(OUT_SHOWN.variance / LOAD_VAR)}, bo wariancja liczy kwadraty odległości od średniej. Kształt spada z ${f2(FIT.shape)} do ${f2(OUT_SHOWN.shape)}, a krzywa zmienia charakter: szczyt przesuwa się do zera. Tymczasem ${fmtInt(N_LOAD)} z ${fmtInt(N_LOAD + 1)} pomiarów się nie zmieniło. Szansa doczytu dłuższego niż ${fmtInt(THRESHOLD)} s z dopasowania rośnie z ${pct1(TAIL_FIT.over)} do ${pct1(TAIL_OUT.over)}. Największa wiarygodność (lekcja 6.10) też się przesuwa, ale mniej — kształt zostaje powyżej 1. Zgodność średniej i wariancji nie mówi nic o tym, czy pasuje reszta kształtu.`,
    watch: `Przełączaj „Dodaj doczyt ${sec(OUTLIER, 0)}”. Patrz, jak skacze pomarańczowa krzywa, a jak szara przerywana, i porównaj odczyty szansy doczytu ponad ${fmtInt(THRESHOLD)} s.`,
    demo: trap1Demo,
    fix: { lessonId: '1.6', text: 'Wartości odstające — wykryć i zdecydować, co z nimi zrobić' },
  },
  {
    id: 'niemozliwe',
    title: 'Przepis zawsze coś zwróci',
    claim: '„To tylko arytmetyka: wstawię średnią i wariancję udziałów i zawsze dostanę parametry bety.”',
    body: `Kusi, bo wzory to zwykłe działania. Ale beta opisze tylko taki rozrzut, który jest mniejszy niż średnia × (1 − średnia); przy średniej ${f2(SHARE_MEAN)} to ${f2(SHARE_MEAN)} × ${f2(1 - SHARE_MEAN)} = ${f2(LIMIT)}. Tyle wynosi wariancja danych złożonych z samych zer i jedynek. Gdy przybywa użytkowników „wszystko albo nic” (robią wszystkie zadania albo żadnego), wariancja zbliża się do tej granicy, a wspólny czynnik a + b spada do zera. Najpierw wychodzą a i b poniżej 1: beta w kształcie litery U, z garbami przy 0 i 1 i pustym środkiem, choć część użytkowników wciąż siedzi w środku. Przy samych zerach i jedynkach a + b = ${f2(LIMIT)} / ${f2(LIMIT)} − 1 = 0 — takiej bety nie ma. Jeśli wariancję policzysz przez liczbę − 1 (tak domyślnie liczy pandas i \`VARIANCE\` w BigQuery), dostaniesz ${f2(LIMIT)} × ${fmtInt(N_USERS)} / ${fmtInt(N_USERS - 1)} = ${fmtFixed(V1, 4)} i a + b = ${f2(LIMIT)} / ${fmtFixed(V1, 4)} − 1 = ${fmtFixed(C1, 4)}: liczbę ujemną, której żadna beta nie przyjmie. Takie dane to mieszanka dwóch typów użytkowników, a nie jedna beta.`,
    watch: `Przesuwaj suwak od ${fmtInt(ALL_OR_NONE[0])}% do ${fmtInt(ALL_OR_NONE[ALL_OR_NONE.length - 1])}% i patrz na wiersz „a + b” w tabeli. Potem włącz wariancję przez liczbę − 1 przy ${fmtInt(ALL_OR_NONE[ALL_OR_NONE.length - 1])}%.`,
    demo: trap2Demo,
    fix: { lessonId: '3.17', text: 'Mieszanki — dwa typy użytkowników pod jednym histogramem' },
  },
];
