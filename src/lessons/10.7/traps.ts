// Lekcja 10.7 — pułapki: schodki na równym trendzie; kara dobrana pod wynik.
import { fmtCount, fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Readout, Trap, Vec3 } from '../../engine/types';
import { simpleRegression } from '../../stats/models';
import {
  CONF, DAYS, FLAT_CFG, N_ALL, PENALTY_DEFAULT, SANDBOX_DEFAULT, SIM_COUNT, STREAM_SIM, STREAM_TRAP, TREND_CFG, changeInterval, countChanges,
  defaultPenalty, makeSeries, round2, segment, segmentDays, trendStudy, type SegResult,
} from './model';
import { LAYOUT_FLAT, X0, X1, chartScene, fmtDays, treeOverlay } from './scene';

const cm = (n: number): string => fmtCount(n, 'zmiana', 'zmiany', 'zmian');
const changesText = (ch: readonly number[]): string => (ch.length ? `przed ${ch.length === 1 ? 'dniem' : 'dniami'} ${fmtList(ch.map((c) => fmtInt(c)))}` : 'brak');

// ── pułapka 1: równy spadek pocięty na schodki ──
interface TrendState { trend: boolean; xs: number[]; seg: SegResult; intervals: Array<{ lo: number; hi: number }>; sim: { done: number; one: number; two: number } | null }
const STEP_CFG = { ...SANDBOX_DEFAULT };
const Y_TREND: [number, number] = [16.5, 21.5];
const trendDemo: Demo<TrendState> = {
  params: [{ id: 'trend', label: 'Trend zamiast skoków', kind: 'toggle', default: true }],
  init(env) {
    const trend = env.params.trend !== false;
    const { xs } = makeSeries(trend ? TREND_CFG : STEP_CFG, env.rng(STREAM_TRAP));
    const seg = segment(xs, defaultPenalty(xs));
    return { trend, xs, seg, intervals: seg.changes.map((_, i) => changeInterval(xs, seg.changes, i)), sim: null };
  },
  view(s) {
    const fit = simpleRegression(s.xs.map((_, t) => t), s.xs);
    const sc = chartScene({ xs: s.xs, axisDays: N_ALL, changes: s.seg.changes, meanLabels: s.seg.changes.length <= 4, flat: true, yDomain: Y_TREND, caption: 'Kreski poziome: odcinki z podziału binarnego. Ukośna linia: prosta dopasowana do wszystkich dni.' });
    const dx = (X1 - X0 - 0.6) / (N_ALL - 1), top = LAYOUT_FLAT.top;
    const my = (v: number): number => top.y0 + ((Math.min(Y_TREND[1], Math.max(Y_TREND[0], v)) - Y_TREND[0]) / (Y_TREND[1] - Y_TREND[0])) * (top.y1 - top.y0);
    const pts: Vec3[] = [0, N_ALL - 1].map((t) => [X0 + 0.3 + t * dx, my(fit.intercept + fit.slope * t), 0.08]);
    sc.actors.push({ kind: 'lines', id: 'prosta', series: [{ key: 'p', points: pts, color: 'neutral', width: 2, tags: ['prosta'] }] });
    return sc;
  },
  readouts(s) {
    const out: Readout[] = [
      { label: 'dane', text: s.trend ? 'równy spadek, bez skoku' : 'dwa skoki' },
      { label: 'znalezione zmiany', text: changesText(s.seg.changes), strong: true },
      ...s.intervals.map((r, i): Readout => ({ label: `przedział ${fmtPct(CONF)}, zmiana ${i + 1}`, text: fmtDays(r.lo, r.hi) })),
    ];
    if (s.sim) out.push(
      { label: `co najmniej 1 zmiana (z ${fmtInt(s.sim.done)})`, text: fmtPct(s.sim.one / s.sim.done, 1), value: s.sim.one / s.sim.done },
      { label: `co najmniej 2 zmiany (z ${fmtInt(s.sim.done)})`, text: fmtPct(s.sim.two / s.sim.done, 1), value: s.sim.two / s.sim.done, strong: true },
    );
    return out;
  },
  actions: [{
    id: 'tysiac', label: `${fmtInt(SIM_COUNT)} szeregów`,
    *run(s, env) {
      const rng = env.rng(STREAM_SIM);
      let done = 0, one = 0, two = 0;
      while (done < SIM_COUNT) {
        const r = countChanges(s.trend ? TREND_CFG : STEP_CFG, rng, 100, null);
        done += 100; one += r.atLeast1; two += r.atLeast2;
        const next = { ...s, sim: { done, one, two } };
        if (done < SIM_COUNT) yield next; else return next;
      }
      return s;
    },
    progress: (s) => (s.sim ? s.sim.done / SIM_COUNT : 0),
  }],
};

// ── pułapka 2: kara dobrana pod wynik ──
interface PenaltyState { penalty: number; seg: SegResult; sim: { done: number; one: number } | null }
const LOW_PENALTY = 0.2, ASK_PENALTY = 0.6;
const penaltyDemo: Demo<PenaltyState> = {
  params: [{ id: 'kara', label: 'kara', kind: 'slider', default: round2(PENALTY_DEFAULT), min: 0.1, max: 10, step: 0.01, scale: 'log', format: (v) => fmtNum(v, 2) }],
  init(env) {
    const penalty = Number(env.params.kara ?? round2(PENALTY_DEFAULT));
    return { penalty, seg: segmentDays(penalty), sim: null };
  },
  view: (s) => chartScene({ xs: DAYS, axisDays: N_ALL, changes: s.seg.changes, meanLabels: s.seg.changes.length <= 4, tree: treeOverlay(s.seg), flat: true, caption: `Te same ${fmtInt(N_ALL)} dni co w lekcji. Kara ${fmtNum(s.penalty, 2)}: ${cm(s.seg.changes.length)}.` }),
  readouts(s) {
    const out: Readout[] = [{ label: 'znalezione zmiany', text: changesText(s.seg.changes), strong: true }];
    if (s.sim) out.push({ label: `szeregi BEZ zmian z co najmniej 1 „zmianą” (z ${fmtInt(s.sim.done)}, kara ${fmtNum(s.penalty, 2)})`, text: fmtPct(s.sim.one / s.sim.done, 1), value: s.sim.one / s.sim.done, strong: true });
    return out;
  },
  actions: [{
    id: 'bez-zmian', label: `${fmtInt(SIM_COUNT)} szeregów bez zmian`,
    *run(s, env) {
      const rng = env.rng(STREAM_SIM);
      let done = 0, one = 0;
      while (done < SIM_COUNT) {
        const r = countChanges(FLAT_CFG, rng, 100, s.penalty);
        done += 100; one += r.atLeast1;
        const next = { ...s, sim: { done, one } };
        if (done < SIM_COUNT) yield next; else return next;
      }
      return s;
    },
    progress: (s) => (s.sim ? s.sim.done / SIM_COUNT : 0),
  }],
};

const total = TREND_CFG.slope * N_ALL;

export const traps: Trap[] = [
  {
    id: 'schodki-na-trendzie', title: 'Schodki na równym spadku',
    claim: '„Algorytm znalazł dwie zmiany, więc były dwa wdrożenia.”',
    get body() {
      const T = trendStudy();
      return `Kusi, bo zmiany są „wykryte”. Ale podział binarny opisuje każdy szereg schodkami. Równy, powolny spadek, na przykład ${fmtNum(TREND_CFG.slope)} ms dziennie przez ${fmtInt(N_ALL)} dni (razem ${fmtNum(total, 1)} ms, jak przy łagodnym wycieku pamięci), też zostanie pocięty na schodki. W ${fmtInt(SIM_COUNT)} takich szeregach bez żadnego skoku algorytm znalazł co najmniej jedną zmianę w ${fmtPct(T.trend1)}, a dwie i więcej w ok. ${fmtInt(Math.round(T.trend2 * 10))} na 10 szeregów (w jednej symulacji ${fmtPct(T.trend2)}; akcja poniżej losuje od nowa). Dla porównania: bez spadku i bez skoku co najmniej jedna „zmiana” wychodzi w ${fmtPct(T.flat1, 1)} szeregów.

Przed szukaniem punktów zmiany obejrzyj, co zostaje po odcinkach, i sprawdź trend (8.G4). Punkt zmiany ma sens, gdy istnieje mechanizm skokowy: wdrożenie, awaria, zmiana konfiguracji.`;
    },
    watch: 'Przełączaj „Trend zamiast skoków” i zmieniaj ziarno. Przy trendzie schodki i ich przedziały dat wędrują z każdym ziarnem, a prosta pasuje do kropek równie dobrze jak schodki. Akcja liczy, jak często wychodzą co najmniej dwie zmiany.',
    demo: trendDemo,
    fix: { lessonId: '8.G4', text: 'Test Manna–Kendalla' },
  },
  {
    id: 'kara-pod-wynik', title: 'Kara dobrana pod znany dzień',
    claim: '„Ustawię karę tak, żeby wyszła zmiana w dniu wdrożenia.”',
    body: `Kusi, bo „wiemy”, kiedy było wdrożenie. Ale przy małej karze algorytm znajduje zmiany prawie wszędzie: na tych samych ${fmtInt(N_ALL)} dniach kara ${fmtNum(LOW_PENALTY)} daje ${cm(segmentDays(LOW_PENALTY).changes.length)}. „Trafienie” w dzień wdrożenia nic wtedy nie dowodzi, a dobieranie kary po obejrzeniu wyniku to ogród ścieżek (zob. 7.9).

Karę ustal z góry: domyślną ze wzoru albo z symulacji szeregów bez zmian. Gdy data wdrożenia jest znana, nie szukaj jej: porównaj poziom przed i po znanej dacie (zob. lekcje 11.7 i 8.G7).`,
    watch: `Przesuń karę w dół: zmiany pojawiają się w dniach, w których nic się nie działo. Ustaw karę ${fmtNum(ASK_PENALTY)} i uruchom „${fmtInt(SIM_COUNT)} szeregów bez zmian”: zobaczysz, w jakiej części szeregów z samym szumem algorytm znajduje co najmniej jedną „zmianę”.`,
    demo: penaltyDemo,
    fix: { lessonId: '11.7', text: 'Przerwany szereg czasowy' },
  },
];
