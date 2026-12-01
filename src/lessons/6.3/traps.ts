/**
 * Lekcja 6.3 — pułapki.
 *   1. „Od 30 obserwacji zawsze jest dzwon” — 100 przedziałów „± 2 błędy standardowe” z prób po 30 sesji:
 *      ok. 10 chybia, prawie wszystkie z tej samej strony (prawda nad przedziałem).
 *   2. „Duża próba robi dane normalnymi” — histogram 5 000 pojedynczych sesji (wciąż długi ogon) nad histogramem średnich.
 *   3. „Więcej pomiarów naprawia wszystko” — 100 / 1 000 klatek z jednej sesji: odchylenie średnich zostaje ok. 3,9 ms.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, LabelItem, LineSeries, Readout, SceneSpec, Trap } from '../../engine/types';
import { linearScale, axisTicks } from '../../engine/scales';
import { mean, median, skewness } from '../../stats/describe';
import {
  ANCHOR_REPS,
  BATCH,
  BELL_TAIL,
  COVER30,
  DATA_BIG,
  DATA_SMALL,
  DUR_MEAN,
  FRAME,
  FRAME_ALL_SD,
  FRAME_SD,
  FRAMES,
  FRAMES_BIG,
  K_SE,
  LONG_MIN,
  MEANS,
  N_BELL,
  N_RULE,
  coverage,
  meanStats,
  oneSessionSe,
  Z,
  roundTo,
  sessionData,
  simulate,
  type Sim,
} from './model';
import { L_SMALL, X, klatkach, zZe, botTitle, f2, klatek, klatekGen, p1, popMarks, scene, sesjach, sesji, sesjiGen, val } from './scene';

// ───────────────────────────── pułapka 1 ─────────────────────────────

interface T1State {
  sim: Sim;
  /** Numer setki przedziałów (0 … MEANS / BATCH − 1). */
  batch: number;
}

const T1_DOMAIN: [number, number] = [0, 60];

function intervalScene(s: T1State): SceneSpec {
  const L = L_SMALL;
  const x = linearScale(T1_DOMAIN, X);
  const clampX = (v: number): number => x(Math.min(T1_DOMAIN[1], Math.max(T1_DOMAIN[0], v)));
  const y0 = L.botAxis + 0.5;
  const step = (L.topRows[0] - 0.6 - y0) / BATCH;
  const lines: LineSeries[] = [];
  const dots: BlockItem[] = [];
  for (let i = 0; i < BATCH; i++) {
    const k = s.batch * BATCH + i;
    const m = s.sim.means[k];
    const h = (K_SE * s.sim.sds![k]) / Math.sqrt(s.sim.n);
    const miss = m + h < DUR_MEAN || m - h > DUR_MEAN;
    const y = y0 + i * step;
    lines.push({ key: `p${i}`, points: [[clampX(m - h), y, 0.1], [clampX(m + h), y, 0.1]], color: 'orange', width: miss ? 3.5 : 1.5, opacity: miss ? 1 : 0.45, tags: [miss ? 'chybione' : 'trafione'] });
    if (miss) dots.push({ key: `d${i}`, pos: [clampX(m), y, 0.2], size: step * 1.6, color: 'orange', glow: true, tags: ['chybione'], info: `próba ${fmtInt(k + 1)}: ${val('sesja', m)} ± ${val('sesja', h)}` });
  }
  const tx = x(DUR_MEAN);
  lines.push({ key: 'prawda', points: [[tx, L.botAxis, 0.15], [tx, L.topRows[0] - 0.3, 0.15]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
  const labels: LabelItem[] = [{ key: 'prawda', pos: [tx, L.topRows[0], 0], text: `prawdziwa średnia: ${val('sesja', DUR_MEAN)}`, anchor: 'center', tags: ['prawda'], keepLit: true }];
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [X[0], L.botAxis, 0], to: [X[1], L.botAxis, 0], ticks: axisTicks(T1_DOMAIN, 7, fmtInt), title: `średnia z próby ${sesjiGen(s.sim.n)} ± ${fmtInt(K_SE)} błędy standardowe (min)` },
    { kind: 'lines', id: 'przedzialy', series: lines },
    { kind: 'blocks', id: 'lampki', shape: 'sphere', items: dots, glowMinSize: 0.25 },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: L.cam, actors, caption: `Setka przedziałów numer ${fmtInt(s.batch + 1)}: grube kreski z lampką chybiły prawdy, cienkie — trafiły.` };
}

const trap1Demo: Demo<T1State> = {
  params: [],
  init: (env) => ({ sim: simulate(env.seed, 'sesja', N_RULE), batch: 0 }),
  view: intervalScene,
  readouts(s): Readout[] {
    const b = coverage(s.sim, s.batch * BATCH, (s.batch + 1) * BATCH);
    const all = coverage(s.sim);
    return [
      { label: `w tej setce: prawda nad przedziałem`, text: fmtInt(b.above), value: b.above, tag: 'chybione', strong: true },
      { label: `w tej setce: prawda pod przedziałem`, text: fmtInt(b.below), value: b.below, tag: 'chybione', strong: true },
      { label: `we wszystkich ${fmtInt(all.count)}: nad / pod`, text: `${p1(all.above / all.count)} / ${p1(all.below / all.count)}` },
    ];
  },
  actions: [
    {
      id: 'setka',
      label: `Następne ${fmtInt(BATCH)} przedziałów`,
      *run(s) {
        return { ...s, batch: (s.batch + 1) % (MEANS / BATCH) };
      },
    },
  ],
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

interface T2State {
  data: Float64Array;
  means: Sim;
}

const t2Stats = (s: T2State) => {
  let over = 0;
  for (const v of s.data) if (v > LONG_MIN) over++;
  return { med: median(s.data), mean: mean(s.data), over: over / s.data.length, skew: skewness(s.data), skewMeans: skewness(s.means.means) };
};

const trap2Demo: Demo<T2State> = {
  params: [
    {
      id: 'dane',
      label: 'Ile sesji w danych',
      kind: 'choice',
      default: String(DATA_BIG),
      options: [
        { value: String(DATA_BIG), label: sesji(DATA_BIG) },
        { value: String(DATA_SMALL), label: sesji(DATA_SMALL) },
      ],
    },
  ],
  init: (env) => ({ data: sessionData(env.seed, env.params.dane === String(DATA_SMALL) ? DATA_SMALL : DATA_BIG), means: simulate(env.seed, 'sesja', N_BELL) }),
  view(s) {
    const st = t2Stats(s);
    return scene(L_SMALL, {
      top: { pop: 'sesja', values: s.data, marks: [{ value: st.med, text: `mediana: ${val('sesja', st.med)}` }, { value: st.mean, text: `średnia: ${val('sesja', st.mean)}` }], title: `${sesji(s.data.length)} analityka: czas jednej sesji (min)` },
      bot: { sim: s.means, bell: 1, tails: 1, title: botTitle('sesja', s.means.n), truthText: `prawdziwa średnia: ${val('sesja', DUR_MEAN)}` },
      caption: `U góry: dane — ${sesji(s.data.length)}. Na dole: ${fmtInt(s.means.means.length)} średnich z prób po ${sesjiGen(s.means.n)}.`,
    });
  },
  readouts(s): Readout[] {
    const st = t2Stats(s);
    return [
      { label: 'skośność danych', text: f2(st.skew), value: roundTo(st.skew, 2), tag: 'populacja', strong: true },
      { label: `skośność średnich z prób po ${sesjiGen(s.means.n)}`, text: f2(st.skewMeans), value: roundTo(st.skewMeans, 2), tag: 'srednie', strong: true },
      { label: `sesje dłuższe niż ${fmtInt(LONG_MIN)} min w danych`, text: p1(st.over), value: st.over },
    ];
  },
};

// ───────────────────────────── pułapka 3 ─────────────────────────────

interface T3State {
  sim: Sim;
}

const trap3Demo: Demo<T3State> = {
  params: [
    {
      id: 'klatki',
      label: 'Klatki z jednej sesji',
      kind: 'choice',
      default: String(FRAMES),
      options: [
        { value: String(FRAMES), label: klatek(FRAMES) },
        { value: String(FRAMES_BIG), label: klatek(FRAMES_BIG) },
      ],
    },
  ],
  init: (env) => ({ sim: simulate(env.seed, 'jedna', env.params.klatki === String(FRAMES_BIG) ? FRAMES_BIG : FRAMES) }),
  view: (s) =>
    scene(L_SMALL, {
      top: { pop: 'jedna', marks: popMarks('jedna') },
      bot: { sim: s.sim, bell: 1, tails: 0, title: botTitle('jedna', s.sim.n), truthText: `prawdziwa średnia: ${val('jedna', FRAME.mean)}` },
      caption: `${fmtInt(s.sim.means.length)} średnich, każda ${zZe(s.sim.n)} ${klatekGen(s.sim.n)} jednej losowej sesji. Cienka linia: dzwon „ze wzoru”.`,
    }),
  readouts(s): Readout[] {
    const sd = meanStats(s.sim).sd;
    const naive = roundTo(FRAME_ALL_SD, 2) / Math.sqrt(s.sim.n);
    return [
      { label: 'odchylenie średnich z symulacji (ms)', text: f2(sd), value: roundTo(sd, 2), tag: 'srednie', strong: true },
      { label: `wzór: ${f2(FRAME_ALL_SD)} / pierwiastek z ${fmtInt(s.sim.n)} (ms)`, text: f2(naive), value: roundTo(naive, 2), tag: 'dzwon', strong: true },
      { label: 'rachunek z poziomem sesji (ms)', text: f2(oneSessionSe(s.sim.n)), value: roundTo(oneSessionSe(s.sim.n), 2) },
    ];
  },
};

const V_LEVEL = roundTo(FRAME.spreadSq, 2);
const V_FRAME = FRAME_SD * FRAME_SD;
const seWith = (k: number): number => roundTo(Math.sqrt(V_LEVEL + V_FRAME / k), 2);

export const traps: Trap[] = [
  {
    id: 'trzydziesci',
    title: `Od ${fmtInt(N_RULE)} obserwacji zawsze jest dzwon`,
    claim: `„Mam ${sesji(N_RULE)}, więc z twierdzenia średnia ma rozkład normalny i mogę rysować ± ${fmtInt(K_SE)} błędy standardowe.”`,
    body: `Reguła „od ${fmtInt(N_RULE)}” pochodzi z danych bez długiego ogona. Twierdzenie mówi, że histogram średnich zmierza do dzwonu, ale nie mówi, jak szybko — a przy czasie sesji idzie wolno. Przy ${sesjach(N_RULE)} prawy ogon średnich jest za gruby, lewy za chudy. Skutek dla przedziału „średnia ± ${fmtInt(K_SE)} × odchylenie w próbie / pierwiastek z ${fmtInt(N_RULE)}”: w kotwicy ${zZe(ANCHOR_REPS)} ${fmtInt(ANCHOR_REPS)} prób prawda leżała nad przedziałem w ${fmtFixed(COVER30.above, 1)}% prób, a pod nim w ${fmtFixed(COVER30.below, 1)}%. Razem ${fmtFixed(COVER30.above, 1)} + ${fmtFixed(COVER30.below, 1)} = ${fmtFixed(COVER30.above + COVER30.below, 1)}% chybień zamiast ok. ${fmtPct(2 * BELL_TAIL)} — i prawie wszystkie zaniżają średnią. Mała próba z ogonem często nie złapała żadnej długiej sesji, więc ma i niską średnią, i małe odchylenie: przedział jest wtedy za nisko i za wąski naraz.`,
    watch: `Kliknij „Następne ${fmtInt(BATCH)} przedziałów” kilka razy. Policz grube kreski z lampką i sprawdź, po której stronie prawdy leżą.`,
    demo: trap1Demo,
    fix: { lessonId: '6.8', text: 'Przedział z bootstrapu; albo średnia z logarytmów (lekcja 3.20)' },
  },
  {
    id: 'dane-normalne',
    title: 'Duża próba robi dane normalnymi',
    claim: `„Mam ${sesji(DATA_BIG)}, więc z centralnego twierdzenia granicznego czasy sesji mają rozkład normalny.”`,
    body: `Twierdzenie mówi o rozkładzie **średniej** z wielu prób, a nie o rozkładzie pojedynczych sesji. Więcej danych tylko dokładniej pokazuje ich prawdziwy kształt: ${sesji(DATA_BIG)} rysuje ten sam długi ogon co ${sesji(DATA_SMALL)}, tylko gładszy. Dzwonem staje się histogram średnich — bo każda średnia zbiera wiele sesji i ich odchylenia częściowo się znoszą. Dane z ogonem zostają danymi z ogonem: progi typu „${fmtPct(1 - BELL_TAIL, 1)} sesji poniżej średnia + ${fmtFixed(Z, 2)} odchylenia” licz z percentyli, a nie z dzwonu.`,
    watch: `Porównaj górny histogram przy ${sesjach(DATA_SMALL)} i przy ${sesjach(DATA_BIG)} oraz skośność danych ze skośnością średnich w odczytach.`,
    demo: trap2Demo,
    fix: { lessonId: '3.12', text: 'Rozkład logarytmiczno-normalny: jak wygląda czas sesji' },
  },
  {
    id: 'wiecej-klatek',
    title: 'Więcej pomiarów naprawia wszystko',
    claim: `„Biorę ${klatek(FRAMES_BIG)} zamiast ${fmtInt(FRAMES)}, więc błąd średniej spadnie pierwiastek z ${fmtInt(FRAMES_BIG / FRAMES)} razy.”`,
    body: `Wzór „odchylenie / pierwiastek z n” zakłada niezależne obserwacje. Klatki jednej sesji dzielą jej poziom: sprzęt i szum sesji wchodzą do średniej raz, bez względu na liczbę klatek. Uśrednia się tylko szum klatek. Rachunek: przy ${klatkach(FRAMES)} pierwiastek z (${f2(V_LEVEL)} + ${fmtInt(V_FRAME)} / ${fmtInt(FRAMES)}) = ${f2(seWith(FRAMES))} ms, przy ${klatkach(FRAMES_BIG)} pierwiastek z (${f2(V_LEVEL)} + ${fmtInt(V_FRAME)} / ${fmtInt(FRAMES_BIG)}) = ${f2(seWith(FRAMES_BIG))} ms. Wzór obiecywał ${f2(FRAME_ALL_SD)} / ${fmtInt(Math.sqrt(FRAMES))} = ${f2(roundTo(FRAME_ALL_SD, 2) / Math.sqrt(FRAMES))} ms. Żeby błąd naprawdę malał, trzeba więcej sesji, a nie więcej klatek z tej samej.`,
    watch: `Przełącz ${klatek(FRAMES)} na ${klatek(FRAMES_BIG)}. Dzwon „ze wzoru” robi się jeszcze węższy, a histogram średnich prawie się nie zmienia.`,
    demo: trap3Demo,
    fix: { lessonId: '6.9', text: 'Bootstrap po sesjach dla danych zależnych' },
  },
];
