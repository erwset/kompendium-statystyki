/**
 * Lekcja 12.5 — pułapki: zagęszczanie rzadkiego zapisu interpolacją; krętość całej sesji jako jedna liczba.
 */
import { fmtFixed, fmtInt, fmtNum, krotnie } from '../../engine/format';
import { logAxisTicks, logScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, SceneSpec, Trap, Vec3 } from '../../engine/types';
import { median, percentile } from '../../stats/describe';
import { Rng } from '../../stats/rng';
import { generateTrajectory, sampleEveryInterval, trackTortuosity, type Track } from '../../world';
import { ANCHOR_WHOLE, DIGITS, DURATION, MANY, STEP_A, STEP_B, STREAM_TRAJ, WINDOW, measures, recordOf, resampled, showcaseSpan, trajectoryFor } from './model';
import { recordActors } from './scene';

const sec = (h: number): string => `${fmtNum(h)} s`;
const W = 667, H = 450;

// ───────────────────────────── pułapka 1: zagęszczanie ─────────────────────────────

export const SPAN = 20;
interface DenseState { A: Track; B: Track; truth: Track; t0: number; dense: boolean }
const cut = (r: Track, t0: number): Track => {
  const idx: number[] = [];
  r.times.forEach((t, i) => { if (t >= t0 - 1e-9 && t <= t0 + SPAN + 1e-9) idx.push(i); });
  return { times: Float64Array.from(idx.map((i) => r.times[i])), positions: idx.map((i) => r.positions[i]), zones: idx.map((i) => r.zones[i]), duration: r.duration, scheme: r.scheme };
};
const densify: Demo<DenseState> = {
  params: [{ id: 'gestszy', label: `Przepróbkuj do gęstszego kroku (${sec(STEP_A)})`, kind: 'toggle', default: true, help: `Wyłączone: oba zapisy przepróbkowane do rzadszego kroku ${sec(STEP_B)}.` }],
  init: (env) => {
    const traj = trajectoryFor(env.seed), A0 = recordOf(traj, STEP_A), B0 = recordOf(traj, STEP_B), dense = env.params.gestszy !== false;
    return { A: dense ? A0 : resampled(A0, STEP_B), B: dense ? resampled(B0, STEP_A) : B0, truth: recordOf(traj, 0.05), t0: showcaseSpan(traj, SPAN), dense };
  },
  view: (s) => {
    const T = cut(s.truth, s.t0), A = cut(s.A, s.t0), B = cut(s.B, s.t0);
    const xs = T.positions.map((p) => p[0]), zs = T.positions.map((p) => p[2]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const vh = Math.max(Math.max(...zs) - Math.min(...zs), (Math.max(...xs) - Math.min(...xs)) * (H / W)) + 2;
    const camera: CameraSpec = { mode: 'ortho', position: [cx, 30, cz], target: [cx, 0, cz], viewHeight: vh, viewWidth: (vh * W) / H };
    const actors: ActorSpec[] = [
      { kind: 'lines', id: 'prawda', series: [{ key: 'p', points: T.positions, color: 'ink', width: 1, opacity: 0.7, tags: ['prawda'] }] },
      ...recordActors({ track: A, color: 'blue', id: 'a' }),
      ...recordActors({ track: B, color: 'orange', id: 'b' }),
    ];
    const what = s.dense ? `zapis z buildu 1.6 zagęszczony do ${sec(STEP_A)}: nowe pomarańczowe kulki leżą na odcinkach prostych` : `zapis z buildu 1.5 przerzedzony do ${sec(STEP_B)}: kulki obu buildów leżą w tych samych miejscach`;
    return { camera, actors, caption: `Widok z góry, ${sec(SPAN)} tej sesji. Cienka linia: trasa z generatora; ${what}.` };
  },
  readouts: (s) => {
    const a = measures(s.A), b = measures(s.B);
    return [
      { label: 'droga całej sesji: build 1.5 · build 1.6', text: `${fmtFixed(a.L, DIGITS.L)} m · ${fmtFixed(b.L, DIGITS.L)} m`, tag: 'zapis' },
      { label: 'różnica dróg', text: `${fmtFixed(Math.round(a.L * 10) / 10 - Math.round(b.L * 10) / 10, DIGITS.L)} m`, strong: true, tag: 'wynik' },
      { label: 'krętość: build 1.5 · build 1.6', text: `${fmtFixed(a.T, DIGITS.T)} · ${fmtFixed(b.T, DIGITS.T)}`, tag: 'zapis' },
      { label: 'czas postoju: build 1.5 · build 1.6', text: `${fmtFixed(a.S, DIGITS.S)} s · ${fmtFixed(b.S, DIGITS.S)} s`, tag: 'zapis' },
    ];
  },
};

// ───────────────────────────── pułapka 2: krętość całej sesji ─────────────────────────────

export const TRAP_N = 60;
let wholeCache: { whole: number[][]; win: number[][] } | null = null;
/** Krętość całej sesji i średnia z okien 10 s dla sesji 1…TRAP_N, zapisy co 0,2 s i co 1 s (liczone raz). */
export function wholeSessions(): { whole: number[][]; win: number[][] } {
  if (!wholeCache) {
    const whole: number[][] = [[], []], win: number[][] = [[], []];
    for (let seed = 1; seed <= TRAP_N; seed++) {
      const traj = generateTrajectory({ duration: DURATION, dt: 4 }, new Rng(seed, STREAM_TRAJ));
      [STEP_A, STEP_B].forEach((h, k) => {
        const r = sampleEveryInterval(traj, { interval: h });
        whole[k].push(trackTortuosity(r));
        win[k].push(trackTortuosity(r, WINDOW));
      });
    }
    wholeCache = { whole, win };
  }
  return wholeCache;
}

const LX0 = -7.5, LX1 = 10, AXIS_Y = -4.2, ROW_WHOLE = 2.2, ROW_WIN = -1.6;
const DOMAIN: [number, number] = [1, 1000];
interface WholeState { k: number; whole: number[]; win: number[] }
const wholeDemo: Demo<WholeState> = {
  params: [{ id: 'po', label: `Zapis z buildu 1.6 (co ${sec(STEP_B)})`, kind: 'toggle', default: false, help: `Wyłączone: zapis z buildu 1.5 (co ${sec(STEP_A)}).` }],
  init: (env) => {
    const d = wholeSessions(), k = env.params.po === true ? 1 : 0;
    return { k, whole: d.whole[k], win: d.win[k] };
  },
  view: (s): SceneSpec => {
    const x = logScale(DOMAIN, [LX0, LX1]);
    const color = s.k === 1 ? 'orange' : 'blue';
    const dots = (vs: number[], y: number, key: string): BlockItem[] => vs.map((v, i) => ({
      key: `${key}${i}`, pos: [x(Math.min(DOMAIN[1], Math.max(DOMAIN[0], v))), y + ((i % 5) - 2) * 0.3, 0] as Vec3, size: 0.28, color, opacity: 0.8,
      tags: [s.k === 1 ? 'po' : 'przed'], info: `sesja ${i + 1}: ${fmtFixed(v, DIGITS.T)}`,
    }));
    const medLine = (vs: number[], y: number, key: string) => ({ key, points: [[x(median(vs)), y - 0.9, 0.1], [x(median(vs)), y + 0.9, 0.1]] as Vec3[], color: 'accent' as const, width: 3, tags: ['wynik'] });
    const labels: LabelItem[] = [
      { key: 'cala', pos: [LX0 - 0.4, ROW_WHOLE + 1.3, 0], text: 'cała sesja', anchor: 'left', style: 'title' },
      { key: 'okna', pos: [LX0 - 0.4, ROW_WIN + 1.3, 0], text: `średnia z okien ${sec(WINDOW)}`, anchor: 'left', style: 'title' },
    ];
    return {
      camera: { mode: 'ortho', position: [0, 0, 30], target: [0.8, -0.4, 0], viewHeight: 14.8, viewWidth: 22 },
      actors: [
        { kind: 'axis', id: 'os-x', from: [LX0, AXIS_Y, 0], to: [LX1, AXIS_Y, 0], ticks: logAxisTicks(DOMAIN, 4, (v) => fmtInt(v)), title: 'krętość (skala logarytmiczna)' },
        { kind: 'blocks', id: 'sesje', shape: 'sphere', items: [...dots(s.whole, ROW_WHOLE, 'c'), ...dots(s.win, ROW_WIN, 'o')] },
        { kind: 'lines', id: 'mediany', series: [medLine(s.whole, ROW_WHOLE, 'mc'), medLine(s.win, ROW_WIN, 'mo')] },
        { kind: 'labels', id: 'wiersze', items: labels },
      ],
      caption: `Każda kulka to jedna z ${fmtInt(TRAP_N)} sesji; pionowa kreska: mediana.`,
    };
  },
  readouts: (s) => {
    const row = (vs: number[]): string => `${fmtFixed(percentile(vs, 5), 1)} · ${fmtFixed(median(vs), 1)} · ${fmtFixed(percentile(vs, 95), 1)}`;
    const spread = (vs: number[]): string => krotnie(percentile(vs, 95) / percentile(vs, 5), 1);
    return [
      { label: 'cała sesja: 5. percentyl · mediana · 95. percentyl', text: row(s.whole), tag: s.k ? 'po' : 'przed' },
      { label: 'cała sesja: 95. / 5. percentyl', text: spread(s.whole), strong: true },
      { label: `okna ${sec(WINDOW)}: 5. percentyl · mediana · 95. percentyl`, text: row(s.win), tag: s.k ? 'po' : 'przed' },
      { label: `okna ${sec(WINDOW)}: 95. / 5. percentyl`, text: spread(s.win), strong: true },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'zageszczanie', title: 'Zagęszczę rzadki zapis',
    claim: `„Zagęszczę zapis co ${sec(STEP_B)} do ${sec(STEP_A)} interpolacją i porównam z buildem 1.5.”`,
    body: `Kusi, bo interpolacja „odtwarza” brakujące punkty. Ale nowe punkty leżą na odcinkach prostych między starymi próbkami, a punkty na odcinku prostym nie dodają drogi: droga z zapisu buildu 1.6 zostaje taka sama, czas postoju też (każdy odcinek ${sec(STEP_B)} dzieli się na krótsze o tej samej prędkości). Krętość zmienia się tylko dlatego, że inaczej wypadają granice okien, a nie dlatego, że wróciły ścięte zakręty. Prawdziwy kształt trasy między próbkami leży poza danymi. Reguła: wspólny krok ≥ najrzadszy krok zapisu, czyli to gęstszy zapis trzeba przerzedzić.`,
    watch: `Przy włączonym przełączniku różnica dróg między buildami zostaje taka sama jak w surowych zapisach. Wyłącz go: oba zapisy idą do kroku ${sec(STEP_B)} i różnica spada do zera.`,
    demo: densify,
    fix: { lessonId: '5.14', text: 'granice interpolacji' },
  },
  {
    id: 'cala-sesja', title: 'Krętość całej sesji',
    claim: `„Krętość całej sesji wynosi typowo ok. ${fmtNum(ANCHOR_WHOLE.median, 0)} — porównam ją między buildami.”`,
    body: `Kusi, bo to jedna liczba na sesję. Ale mianownik, przemieszczenie od startu do końca, bywa bliski zera: gracz często kończy sesję blisko miejsca startu, np. wraca do Holu. Wtedy krętość wystrzeliwuje bez żadnej różnicy w chodzeniu. W ${fmtInt(MANY)} sesjach generatora środkowe 90% krętości całej sesji leży od ok. ${fmtNum(ANCHOR_WHOLE.p5, 0)} do ok. ${fmtNum(ANCHOR_WHOLE.p95, 0)}, mediana ${fmtNum(ANCHOR_WHOLE.median, 0)}. Taki rozrzut zagłusza każdą zmianę zapisu i zachowania. Krętość licz w krótkich oknach i uśredniaj; jeśli musisz porównać całe sesje, użyj mediany i logarytmu ilorazu (lekcja 3.20).`,
    watch: `Porównaj rozrzut dwóch wierszy: odczyt „95. / 5. percentyl” dla całej sesji i dla okien ${sec(WINDOW)}. Przełącz na zapis z buildu 1.6: kulki całej sesji przesuwają się mało w porównaniu z ich rozrzutem.`,
    demo: wholeDemo,
    fix: { lessonId: '1.3', text: 'miary odporne na wartości skrajne' },
  },
];
