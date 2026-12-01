/**
 * Lekcja 7.11 — pułapki: test normalności jako bramka, „duża próba załatwia wszystko”, „tasowanie nie ma założeń”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { shapiroWilk } from '../../stats/htest-fit';
import { generateBeforeAfter } from '../../world';
import {
  ALPHA, ANCHOR, CRIT, EXPERIMENTS, ICC, MAP_SD_RATIOS, MAP_SIZE_RATIOS, MAP_TOTAL, ROZRZUTY, SCN, STREAM, batchGen, countAlarms, deff, drawWorld,
  mapSizes, pooledRateApprox, runBatch, type Alarms, type Scenario, type World,
} from './model';
import { mapScene, sceneOf } from './scene';

// ───────────────────────────── 1. test normalności ─────────────────────────────

export const BIG_N = 2500;
const STREAM_NORMAL = 31;
interface NormalState {
  values: Float64Array;
  p: number;
  alarms: Alarms | null;
}
const bigScn: Scenario = { ...SCN.wzorzec, sessions: BIG_N };

export const normalDemo: Demo<NormalState> = {
  params: [],
  init: (env) => {
    const d = generateBeforeAfter({ sessionsPerGroup: BIG_N, buildEffectMs: 0 }, env.rng(STREAM_NORMAL));
    return { values: d.frameMs, p: shapiroWilk(d.frameMs).pValue, alarms: null };
  },
  view: (d) =>
    sceneOf({
      strip: { hist: d.values, axisTitle: 'średni czas klatki sesji [ms]', note: `${fmtInt(2 * BIG_N)} sesji, test normalności: p ${fmtP(d.p).startsWith('<') ? fmtP(d.p) : `= ${fmtP(d.p)}`}` },
      grid: { alarms: d.alarms ?? [], shown: d.alarms?.length ?? 0, title: `${fmtInt(EXPERIMENTS)} eksperymentów` },
      bars: [{ key: 'fa', label: 'test średnich', rate: d.alarms ? countAlarms(d.alarms) / EXPERIMENTS : null, color: 'accent' }],
      barsTitle: 'odsetek alarmów',
      ranking: false,
      caption: `Na górze ${fmtInt(2 * BIG_N)} sesji Areny. Siatka: ${fmtInt(BIG_N)} + ${fmtInt(BIG_N)} sesji bez efektu, test średnich.`,
    }),
  readouts: (d) => [
    { label: 'test normalności (wartość p)', text: fmtP(d.p) },
    { label: 'fałszywe alarmy testu średnich', text: d.alarms ? `${fmtCount(countAlarms(d.alarms), 'alarm', 'alarmy', 'alarmów')} na ${fmtInt(d.alarms.length)}` : 'uruchom akcję', strong: true, tag: 'alarm' },
  ],
  actions: [
    {
      id: 'eksperymenty',
      label: `${fmtInt(EXPERIMENTS)} eksperymentów bez efektu`,
      *run(d, env) {
        const g = batchGen(bigScn, ['wspolny'], env.rng(STREAM_NORMAL + 1), EXPERIMENTS, 5);
        let r = g.next();
        while (!r.done) {
          yield { ...d, alarms: r.value[0] };
          r = g.next();
        }
        return { ...d, alarms: r.value[0] };
      },
      progress: (d) => (d.alarms?.length ?? 0) / EXPERIMENTS,
    },
  ],
};

// ───────────────────────────── 2. duża próba ─────────────────────────────

export const T2_SESSIONS = 8;
export const T2_SAMPLES = [1, 2, 5, 10, 20, 50, 100];
export const T2_REF_SAMPLES = 50;
interface SamplesState {
  scn: Scenario;
  world: World;
  alarms: Alarms;
}
export const samplesDemo: Demo<SamplesState> = {
  params: [{ id: 'probki', label: 'Próbek na sesję', kind: 'slider', default: 1, values: T2_SAMPLES, format: (v) => fmtInt(v) }],
  init: (env) => {
    const scn: Scenario = { ...SCN.probki, sessions: T2_SESSIONS, samples: Number(env.params.probki ?? 1) };
    const rng = env.rng(STREAM.p8x50);
    return { scn, world: drawWorld(scn, rng.fork(0)), alarms: runBatch(scn, ['wspolny'], env.rng(STREAM.p8x50))[0] };
  },
  view: (d) =>
    sceneOf({
      strip: { s: d.scn, w: d.world },
      grid: { alarms: d.alarms, shown: d.alarms.length, title: `${fmtInt(EXPERIMENTS)} eksperymentów` },
      bars: [{ key: 'fa', label: 'próbki', rate: countAlarms(d.alarms) / EXPERIMENTS, color: 'accent' }],
      barsTitle: 'odsetek alarmów',
      ranking: false,
      caption: `Zawsze ${fmtInt(T2_SESSIONS)} sesji na grupę; zmienia się tylko liczba próbek w sesji. Fioletowe = fałszywy alarm.`,
    }),
  readouts: (d) => [
    { label: 'próbek w grupie', text: fmtInt(T2_SESSIONS * d.scn.samples) },
    { label: 'efekt schematu', text: fmtFixed(deff(d.scn.samples), 2), value: deff(d.scn.samples) },
    { label: 'fałszywe alarmy', text: `${fmtCount(countAlarms(d.alarms), 'alarm', 'alarmy', 'alarmów')} na ${fmtInt(d.alarms.length)}`, strong: true, tag: 'alarm' },
  ],
};

/** Ten sam scenariusz co pułapka 2 lekcji 7.7: 30 + 30 sesji po 833 próbki, korelacja z prawdy Areny. */
const BIG_SAMPLES = 2 * 30 * 833;
const BIG_SESSIONS = 60;
const PER_SESSION = BIG_SAMPLES / BIG_SESSIONS;
const BIG_DEFF = 1 + (PER_SESSION - 1) * ICC;

// ───────────────────────────── 3. mapa rozrzutów ─────────────────────────────

interface MapState {
  sdRatio: number;
  sizeRatio: number;
}
const sizeLabel = (r: number): string => (r >= 1 ? `${fmtInt(r)} : 1` : `1 : ${fmtInt(1 / r)}`);
export const mapDemo: Demo<MapState> = {
  params: [
    { id: 'rozrzut', label: 'Odchylenie po / przed', kind: 'slider', default: ROZRZUTY.ratio, min: 1, max: 5, step: 1, format: (v) => `× ${fmtInt(v)}` },
    { id: 'liczebnosc', label: 'Liczebności przed : po', kind: 'choice', default: String(ROZRZUTY.big / ROZRZUTY.small), options: MAP_SIZE_RATIOS.map((r) => ({ value: String(r), label: sizeLabel(r) })) },
  ],
  init: (env) => ({ sdRatio: Number(env.params.rozrzut ?? ROZRZUTY.ratio), sizeRatio: Number(env.params.liczebnosc ?? ROZRZUTY.big / ROZRZUTY.small) }),
  view: (d) => {
    const cells = MAP_SD_RATIOS.flatMap((sd, row) =>
      MAP_SIZE_RATIOS.map((r, col) => {
        const [nb, na] = mapSizes(r);
        return { row, col, rate: pooledRateApprox(nb, na, sd), selected: sd === d.sdRatio && r === d.sizeRatio };
      }),
    );
    return mapScene(cells, MAP_SD_RATIOS.map((v) => `× ${fmtInt(v)}`), MAP_SIZE_RATIOS.map(sizeLabel), MAP_TOTAL, `Rzeczywisty odsetek fałszywych alarmów testu ze wspólnym odchyleniem (przybliżenie dzwonem). Pomarańczowe: więcej niż obiecane ${fmtPct(ALPHA)}, niebieskie: test ślepnie.`);
  },
  readouts: (d) => {
    const [nb, na] = mapSizes(d.sizeRatio);
    const r = pooledRateApprox(nb, na, d.sdRatio);
    return [
      { label: 'sesje przed i po', text: `${fmtInt(nb)} i ${fmtInt(na)}` },
      { label: 'wspólne odchylenie', text: fmtPct(r, r < 0.01 ? 1 : 0), value: r, strong: true },
      { label: 'osobne błędy standardowe', text: `ok. ${fmtPct(ALPHA)} (dzwon, ±${fmtFixed(CRIT, 2)})` },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'test-normalnosci',
    title: 'Test normalności jako bramka',
    claim: '„Sprawdziłem normalność testem: p < 0,001, więc dane się nie nadają i przechodzę na inny test.”',
    body: `Kusi, bo to wygląda na sumienność. Ale przy tysiącach sesji test normalności odrzuca nawet drobne odchylenia od dzwonu, które testowi średnich nie szkodzą: średnie ${fmtInt(BIG_N)} sesji mają kształt dzwonu, jakikolwiek kształt mają pojedyncze sesje ([[centralne twierdzenie graniczne]]). Do tego niezależności żaden test kształtu nie sprawdzi, a to ona psuje najwięcej. Kształt oceniaj na histogramie i [[wykres kwantyl–kwantyl|wykresie kwantyl–kwantyl]]: pytanie brzmi „jak bardzo odbiega”, nie „czy odbiega”.`,
    watch: `Na górze histogram ${fmtInt(2 * BIG_N)} sesji Areny i wartość p testu normalności. Uruchom „${fmtInt(EXPERIMENTS)} eksperymentów bez efektu” i policz fałszywe alarmy testu średnich na ${fmtInt(BIG_N)} + ${fmtInt(BIG_N)} sesjach.`,
    demo: normalDemo,
    fix: { lessonId: '8.E4', text: 'Shapiro–Wilk: czego nie mówi' },
  },
  {
    id: 'duza-proba',
    title: 'Duża próba nie naprawia zależności',
    claim: `„Mam ${fmtInt(BIG_SAMPLES)} próbek, więc założenia są bez znaczenia: z tak dużą próbą wszystko jest dzwonem.”`,
    body: `Kusi, bo [[centralne twierdzenie graniczne]] „załatwia” kształt. Ale dzwon średnich nie naprawia zależności. ${fmtInt(BIG_SAMPLES)} próbek z ${fmtInt(BIG_SESSIONS)} sesji to ok. ${fmtCount(Math.round(PER_SESSION), 'próbka', 'próbki', 'próbek')} na sesję; przy korelacji w sesji ${fmtFixed(ICC, 4)} efekt schematu wynosi ok. ${fmtInt(Math.round(BIG_DEFF))}, a [[efektywna liczebność]] ok. ${fmtCount(Math.round(BIG_SAMPLES / BIG_DEFF), 'niezależna próbka', 'niezależne próbki', 'niezależnych próbek')}, nie ${fmtInt(BIG_SAMPLES)}. Tyle samo informacji niosą średnie wszystkich ${fmtInt(BIG_SESSIONS)} sesji. Im więcej próbek z tych samych sesji, tym *pewniej* fałszywy alarm: przy ${fmtInt(T2_SESSIONS)} sesjach po ${fmtInt(T2_REF_SAMPLES)} próbek w symulacji offline alarm pada w ok. ${fmtPct(ANCHOR.p8x50)} eksperymentów. Lekarstwo: test na średnich sesji albo bootstrap grupowy (lekcja 6.9).`,
    watch: `Przesuwaj suwak „Próbek na sesję” od ${fmtInt(T2_SAMPLES[0])} do ${fmtInt(T2_SAMPLES[T2_SAMPLES.length - 1])}. Sesji jest zawsze ${fmtInt(T2_SESSIONS)} na grupę. Patrz, jak rośnie odsetek fałszywych alarmów.`,
    demo: samplesDemo,
    fix: { lessonId: '12.1', text: 'Pseudoreplikacja' },
  },
  {
    id: 'tasowanie-bez-zalozen',
    title: 'Tasowanie też ma założenie',
    claim: '„Różne rozrzuty to drobiazg, tasowanie nie ma założeń.”',
    body: `Kusi, bo test permutacyjny bywa przedstawiany jako „bez założeń”. Ale zakłada [[wymienialność]]: po zamianie etykiet grupy wyglądają tak samo. Przy różnych rozrzutach i nierównych grupach tak nie jest. ${fmtInt(ROZRZUTY.big)} sesji przed i ${fmtInt(ROZRZUTY.small)} po, z odchyleniem ${fmtInt(ROZRZUTY.ratio)} razy większym w małej grupie, daje w symulacji offline ok. ${fmtPct(ANCHOR.r80)} fałszywych alarmów, a układ odwrotny prawie nigdy nie alarmuje. Mapa liczy rzeczywisty odsetek przybliżeniem dzwonem, bez losowania.`,
    watch: `Zmieniaj stosunek odchyleń i liczebności. Pomarańczowe pola leżą w rogu „mała grupa ma duży rozrzut”, niebieskie w przeciwnym. Przy równych liczebnościach (1 : 1) wszystkie pola są bliskie ${fmtPct(ALPHA)}.`,
    demo: mapDemo,
    fix: { lessonId: '8.B3', text: 'test z osobnymi błędami standardowymi (Welch)' },
  },
];
