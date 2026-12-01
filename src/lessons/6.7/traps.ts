/**
 * Lekcja 6.7 — pułapki.
 *   1. „p99 to po prostu kolejny percentyl” — akcja „1 000 prób”: histogramy oszacowań mediany, p95 i p99 z prób
 *      po 200 sesji na wspólnej osi i licznik „przedział dla p99 ma górną granicę: 0”.
 *   2. „Klatki to też pomiary” — przełącznik „200 sesji / 20 sesji × 100 klatek”, akcja „100 nowych prób”:
 *      przy klatkach przedziały są wąskie i obejmują prawdę ok. 36 razy na 100.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, LineSeries, Readout, SceneSpec, Trap } from '../../engine/types';
import { percentileSorted } from '../../stats/describe';
import { sampleIndices } from '../../stats/generators';
import { EST_SD, FRAMES, FRAME_TRUTH_P95, N, POP_N, P_MAIN, P_MED, P_TOP, STREAM_FRAMES, STREAM_TRAP1, coversTruth, frameTrial, population, ranksOf, roundTo, trialOf, truthOf, type Trial } from './model';
import { L_SMALL, f2, measureName, ms, ofCount, scene, sesjach, sesji, sesjiGen, type Layout } from './scene';

// ───────────────────────────── pułapka 1 ─────────────────────────────

export const T1_TRIALS = 1000;
const T1_PCTS = [P_MED, P_MAIN, P_TOP] as const;
const T1_AXIS: [number, number] = [17, 31];
const T1_BIN = 0.1;
const T1_CHUNK = 100;

interface T1Data {
  est: Record<number, Float64Array>;
  truth: Record<number, number>;
}

const t1Cache = new Map<number, T1Data>();
function t1Data(env: Env): T1Data {
  const hit = t1Cache.get(env.seed);
  if (hit) return hit;
  const pop = population(env);
  const root = env.rng(STREAM_TRAP1);
  const est: Record<number, Float64Array> = {};
  for (const p of T1_PCTS) est[p] = new Float64Array(T1_TRIALS);
  const buf = new Float64Array(N);
  for (let k = 0; k < T1_TRIALS; k++) {
    const idx = sampleIndices(POP_N, N, root.fork());
    for (let i = 0; i < N; i++) buf[i] = pop.values[idx[i]];
    buf.sort();
    for (const p of T1_PCTS) est[p][k] = percentileSorted(buf, p);
  }
  const truth: Record<number, number> = {};
  for (const p of T1_PCTS) truth[p] = truthOf(pop, p);
  const out = { est, truth };
  if (t1Cache.size > 4) t1Cache.delete(t1Cache.keys().next().value as number);
  t1Cache.set(env.seed, out);
  return out;
}

interface T1State {
  data: T1Data;
  done: number;
}

/** Odchylenie (przez liczbę − 1) pierwszych k oszacowań. */
function sdOf(xs: Float64Array, k: number): number {
  let m = 0;
  for (let i = 0; i < k; i++) m += xs[i];
  m /= k;
  let q = 0;
  for (let i = 0; i < k; i++) q += (xs[i] - m) ** 2;
  return Math.sqrt(q / (k - 1));
}

/** Ile z k prób daje przedział p99 z górną granicą (przy 200 sesjach numer górnej granicy nie istnieje w żadnej). */
const p99Upper = (k: number): number => (Number.isNaN(ranksOf(N, P_TOP).hi) ? 0 : k);

function t1View(s: T1State): SceneSpec {
  const L = L_SMALL;
  const x = linearScale(T1_AXIS, [-9.4, 9.4]);
  const bars: BlockItem[] = [];
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [];
  const rowH = 3.6;
  const bases = [-5.6, -1.3, 3.0];
  const w = (x(T1_AXIS[0] + T1_BIN) - x(T1_AXIS[0])) * 0.85;
  T1_PCTS.forEach((p, r) => {
    const counts = new Map<number, number>();
    for (let i = 0; i < s.done; i++) {
      const b = Math.round(s.data.est[p][i] / T1_BIN);
      counts.set(b, (counts.get(b) ?? 0) + 1);
    }
    const top = Math.max(1, ...counts.values());
    for (const [b, c] of counts) {
      const h = (c / top) * (rowH - 0.6);
      bars.push({ key: `${p}-${b}`, pos: [x(b * T1_BIN), bases[r] + h / 2, 0], size: [w, h, 0.04], color: 'orange', opacity: 0.9, tags: [`r${p}`], info: `${measureName(p)} ok. ${fmtFixed(b * T1_BIN, 1)} ms: ${fmtCount(c, 'próba', 'próby', 'prób')}` });
    }
    const tx = x(s.data.truth[p]);
    lines.push({ key: `prawda${p}`, points: [[tx, bases[r], 0.1], [tx, bases[r] + rowH - 0.3, 0.1]], color: 'ink', width: 2, dashed: true, tags: ['prawda'] });
    lines.push({ key: `podstawa${p}`, points: [[-9.4, bases[r], 0.05], [9.4, bases[r], 0.05]], color: 'grid', width: 1 });
    const sdText = s.done >= 2 ? `, odchylenie ${ms(sdOf(s.data.est[p], s.done), 2)}` : '';
    labels.push({ key: `nazwa${p}`, pos: [-9.4, bases[r] + rowH - 0.35, 0.2], text: `${measureName(p)} z próby${sdText}`, anchor: 'left', style: 'title', tags: [`r${p}`], keepLit: true });
  });
  if (s.done > 0) labels.push({ key: 'licznik', pos: [-9.4, bases[2] + rowH + 0.55, 0.2], text: `przedział p99 z górną granicą: ${ofCount(p99Upper(s.done), s.done)}`, anchor: 'left', style: 'value', color: 'orange', keepLit: true });
  const actors: ActorSpec[] = [
    { kind: 'axis', id: 'os', from: [-9.4, -6.3, 0], to: [9.4, -6.3, 0], ticks: axisTicks(T1_AXIS, 8, (v) => fmtNum(v, 1)), title: `oszacowanie z próby ${sesjiGen(N)} (ms)` },
    { kind: 'blocks', id: 'slupki', shape: 'box', items: bars },
    { kind: 'lines', id: 'linie', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: L.cam, actors, caption: s.done === 0 ? `Kliknij „${fmtInt(T1_TRIALS)} prób”. Przerywane kreski: prawdziwa mediana, p95 i p99 Areny.` : `${fmtCount(s.done, 'próba', 'próby', 'prób')} po ${sesji(N)}: gdzie wypadają oszacowania. Przerywane kreski: prawda.` };
}

const trap1Demo: Demo<T1State> = {
  params: [],
  init: (env) => ({ data: t1Data(env), done: 0 }),
  view: (s) => t1View(s),
  readouts(s): Readout[] {
    const out: Readout[] = [{ label: 'próby', text: fmtInt(s.done), value: s.done }];
    for (const p of T1_PCTS) {
      if (s.done >= 2) {
        const v = sdOf(s.data.est[p], s.done);
        out.push({ label: `odchylenie oszacowań: ${measureName(p)} (ms)`, text: f2(v), value: roundTo(v, 2), strong: p === P_TOP });
      } else out.push({ label: `odchylenie oszacowań: ${measureName(p)}`, text: 'brak prób' });
    }
    out.push({ label: 'przedział p99 ma górną granicę', text: s.done > 0 ? ofCount(p99Upper(s.done), s.done) : 'brak prób', strong: true });
    return out;
  },
  actions: [
    {
      id: 'proby',
      label: `${fmtInt(T1_TRIALS)} prób`,
      *run(s) {
        let cur = { ...s, done: 0 };
        while (cur.done < T1_TRIALS) {
          cur = { ...cur, done: Math.min(T1_TRIALS, cur.done + T1_CHUNK) };
          if (cur.done < T1_TRIALS) yield cur;
        }
        return cur;
      },
      progress: (s) => s.done / T1_TRIALS,
    },
  ],
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

export type FrameMode = 'sesje' | 'klatki';
export const T2_TRIALS = 100;
/** Liczby kontrolne (symulacja offline 2 000 prób, numpy): pokrycie i średnia szerokość przedziału p95. */
export const FRAME_CHECK: Record<FrameMode, { coverage: number; width: number }> = { sesje: { coverage: 0.97, width: 3.9 }, klatki: { coverage: 0.36, width: 1.05 } };
const T2_AXIS: [number, number] = [25, 34];

interface T2State {
  mode: FrameMode;
  batch: number;
  trials: Trial[];
}

const t2Root = (env: Env, mode: FrameMode, batch: number) => env.rng(STREAM_FRAMES + (mode === 'klatki' ? 10 : 0) + 20 * batch);
function t2Trials(env: Env, mode: FrameMode, batch: number): Trial[] {
  const root = t2Root(env, mode, batch);
  return Array.from({ length: T2_TRIALS }, () => trialOf(frameTrial(mode, root.fork()), P_MAIN));
}

const L_T2: Layout = { ...L_SMALL, base: -6.3, bh: 12.3 };
const measurements = (mode: FrameMode): number => (mode === 'klatki' ? FRAMES.sessions * FRAMES.perSession : FRAMES.single);
const modeText = (mode: FrameMode): string => (mode === 'klatki' ? `${sesji(FRAMES.sessions)} × ${fmtInt(FRAMES.perSession)} klatek` : `${sesji(FRAMES.single)}, z każdej 1 klatka`);

function t2Stats(s: T2State): { hits: number; width: number } {
  let hits = 0;
  let w = 0;
  for (const t of s.trials) {
    if (coversTruth(t, FRAME_TRUTH_P95)) hits++;
    w += t.hi - t.lo;
  }
  return { hits, width: w / s.trials.length };
}

const trap2Demo: Demo<T2State> = {
  params: [
    {
      id: 'tryb',
      label: 'Dane',
      kind: 'choice',
      default: 'klatki',
      options: [
        { value: 'sesje', label: modeText('sesje') },
        { value: 'klatki', label: modeText('klatki') },
      ],
    },
  ],
  init(env) {
    const mode: FrameMode = env.params.tryb === 'sesje' ? 'sesje' : 'klatki';
    return { mode, batch: 0, trials: t2Trials(env, mode, 0) };
  },
  view(s) {
    const st = t2Stats(s);
    return scene(L_T2, {
      stack: { rows: s.trials, domain: T2_AXIS, truth: FRAME_TRUTH_P95, truthText: `prawdziwe p95 klatki ${f2(FRAME_TRUTH_P95)} ms`, axisTitle: 'czas pojedynczej klatki (ms)', counter: `obejmuje prawdę: ${ofCount(st.hits, s.trials.length)}` },
      caption: `${fmtInt(T2_TRIALS)} przedziałów dla p95 pojedynczej klatki; w każdej próbie ${modeText(s.mode)}. Grube odcinki z lampką chybiają.`,
    });
  },
  readouts(s): Readout[] {
    const st = t2Stats(s);
    const r = ranksOf(measurements(s.mode), P_MAIN);
    return [
      { label: 'pomiary w próbie', text: fmtInt(measurements(s.mode)), value: measurements(s.mode) },
      { label: 'numery granic w szeregu', text: `${fmtInt(r.lo)} i ${fmtInt(r.hi)}` },
      { label: 'średnia szerokość przedziału (ms)', text: f2(st.width), value: roundTo(st.width, 2), tag: 'przedzial' },
      { label: 'przedziały obejmujące prawdę', text: ofCount(st.hits, s.trials.length), tag: 'trafienia', strong: true },
    ];
  },
  actions: [
    {
      id: 'nowe',
      label: `${fmtInt(T2_TRIALS)} nowych prób`,
      *run(s, env) {
        const root = t2Root(env, s.mode, s.batch + 1);
        const trials: Trial[] = [];
        while (trials.length < T2_TRIALS) {
          trials.push(trialOf(frameTrial(s.mode, root.fork()), P_MAIN));
          if (trials.length % 10 === 0 && trials.length < T2_TRIALS) yield { ...s, batch: s.batch + 1, trials: trials.slice() };
        }
        return { ...s, batch: s.batch + 1, trials };
      },
    },
  ],
};

// ───────────────────────────── teksty ─────────────────────────────

const R2 = { s: ranksOf(FRAMES.single, P_MAIN), k: ranksOf(FRAMES.sessions * FRAMES.perSession, P_MAIN) };
const above99 = Math.round(N * (1 - P_TOP / 100));

export const traps: Trap[] = [
  {
    id: 'p99',
    title: 'p99 to po prostu kolejny percentyl',
    claim: `„Mam p50, p95 i p99 z tych samych ${sesjiGen(N)} — wszystkie trzy są równie solidne.”`,
    body: `Kusi, bo każdą z trzech liczb liczy się tym samym przepisem z lekcji 1.2. Ale nad p99 stoją średnio ${fmtCount(above99, 'sesja', 'sesje', 'sesji')} z ${fmtInt(N)}: wynik zależy od tego, które ${fmtInt(above99)} najwolniejsze sesje akurat wpadły do próby. Oszacowania z wielu prób rozjeżdżają się coraz bardziej, im dalej w ogonie: odchylenie ok. ${ms(EST_SD[P_MED], 2)} dla mediany, ${ms(EST_SD[P_MAIN], 2)} dla p95 i ${ms(EST_SD[P_TOP], 2)} dla p99 (symulacja wielu tysięcy prób z rozkładu Areny; pokaz poniżej, na jednej populacji, daje podobne liczby). Do tego przedział z pozycji dla p99 przy ${sesjach(N)} w ogóle nie ma górnej granicy — w żadnej próbie.`,
    watch: `Kliknij „${fmtInt(T1_TRIALS)} prób” i porównaj szerokość trzech histogramów oraz licznik przedziałów p99 z górną granicą.`,
    demo: trap1Demo,
    fix: { lessonId: '5.20', text: 'Ile próbek potrzeba — kalkulator także dla percentyla' },
  },
  {
    id: 'klatki',
    title: 'Klatki to też pomiary',
    claim: `„Wezmę ${fmtInt(FRAMES.sessions * FRAMES.perSession)} klatek z ${sesjiGen(FRAMES.sessions)} — przedział dla p95 będzie wąski.”`,
    body: `Kusi, bo ${fmtInt(FRAMES.sessions * FRAMES.perSession)} pomiarów to ${krotnie((FRAMES.sessions * FRAMES.perSession) / FRAMES.single)} więcej niż ${fmtInt(FRAMES.single)}, a numery granic (${fmtInt(R2.k.lo)} i ${fmtInt(R2.k.hi)}) leżą blisko siebie. Ale klatki jednej sesji są do siebie podobne: sprzęt i obciążenie sesji przesuwają wszystkie jej klatki naraz. Rachunek dwumianowy zakłada, że każdy pomiar trafia pod prawdę niezależnie od innych — tu tak nie jest, bo o wyniku decyduje głównie ${fmtInt(FRAMES.sessions)} poziomów sesji. Przy klatkach przedziały mają ok. ${ms(FRAME_CHECK.klatki.width, 2)} szerokości i obejmują prawdę tylko ok. ${fmtInt(Math.round(FRAME_CHECK.klatki.coverage * 100))} razy na ${fmtInt(T2_TRIALS)}. Przy ${sesjach(FRAMES.single)} (po jednej klatce) przedziały są szersze, ok. ${ms(FRAME_CHECK.sesje.width, 2)}, i obejmują prawdę ok. ${fmtInt(Math.round(FRAME_CHECK.sesje.coverage * 100))} razy na ${fmtInt(T2_TRIALS)}, jak obiecuje metoda.`,
    watch: `Przełączaj „Dane” i klikaj „${fmtInt(T2_TRIALS)} nowych prób”. Patrz na licznik trafień i długość odcinków.`,
    demo: trap2Demo,
    fix: { lessonId: '6.9', text: 'Bootstrap po sesjach — przedział dla danych zależnych' },
  },
];
