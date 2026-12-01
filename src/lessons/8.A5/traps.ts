/**
 * Lekcja 8.A5 — pułapki: (1) wejścia z kilku sesji to nie niezależne próby, (2) test po każdych 5 wejściach,
 * (3) „p = 0,30, poprawka nie działa” przy 10 wejściach (moc).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, LabelItem, LineSeries, Trap } from '../../engine/types';
import { binomialPmf } from '../../stats/dist';
import {
  ALPHA, ENTRIES, PEEK_EVERY, PEEK_LOOKS, PEEK_MAX, PER_SESSION, REFERENCE, STREAM_TRAP_CLUSTER, STREAM_TRAP_PEEK,
  clusterAlarmExact, clusteredCrops, firstAlarm, peekWorld, pValueOf, regionRuns, rejectChance, rejectRegion, sampleSessionEntries,
} from './model';
import { barsFrame, binomialBars } from './scene';

const CAM = flatCamera(22, 12, [0, 0, 0]);
const WORLDS = 1000;
const CHUNK = 50;
const refPct = fmtPct(REFERENCE);
const runsText = (n: number): string => regionRuns(rejectRegion(n, REFERENCE, 'minlike')).map(([a, b]) => (a === b ? fmtInt(a) : `${fmtInt(a)}–${fmtInt(b)}`)).join(' i ');
const STREAM_SHOW = 8;

// ───────────────────────────── pułapka 1: wejścia z kilku sesji ─────────────────────────────

const BARS_BAND = { x0: -8.3, x1: 8.3, y0: -6, y1: 2.2 };
const ROW_Y = 3.6;

interface ClusterState {
  per: number;
  entries: number[];
  crops: number;
  worlds: { done: number; alarms: number; counts: number[] } | null;
}

function entriesRow(entries: readonly number[], per: number): ActorSpec[] {
  const n = entries.length;
  const gaps = per > 1 && per < n ? Math.floor((n - 1) / per) : 0;
  const pitch = 19 / (n + gaps * 0.8);
  const items: BlockItem[] = entries.map((v, i) => {
    const g = per > 1 && per < n ? Math.floor(i / per) : 0;
    return { key: `e${i}`, pos: [-9.5 + pitch * (i + 0.5 + g * 0.8), ROW_Y, 0], size: pitch * 0.7, color: v === 1 ? 'orange' : 'blue', tags: [v === 1 ? 'przyciecie' : 'gladko'] };
  });
  return [{ kind: 'blocks', id: 'p1-wejscia', shape: 'sphere', items }];
}

const clusterDemo: Demo<ClusterState> = {
  intro: `Świat bez efektu: średnia szansa przycięcia to nadal ${refPct}, ale każda sesja ma własną szansę (słaby sprzęt przycina częściej). Zawsze ${fmtCount(ENTRIES, 'wejście', 'wejścia', 'wejść')}; suwak mówi, ile z nich pochodzi z jednej sesji. Puść ${fmtInt(WORLDS)} światów i porównaj odsetek alarmów z obietnicą testu.`,
  params: [{ id: 'sesja', label: 'wejść na sesję', kind: 'slider', default: PER_SESSION[0], values: PER_SESSION, format: (v) => fmtInt(v) }],
  init: (env) => {
    const per = Number(env.params.sesja);
    const entries = sampleSessionEntries(ENTRIES, per, REFERENCE, env.rng(STREAM_SHOW));
    return { per, entries, crops: entries.reduce((a, b) => a + b, 0), worlds: null };
  },
  view: (s) => {
    const o = { n: ENTRIES, p0: REFERENCE, k: s.crops, side: 'minlike' as const, band: BARS_BAND, full: true, lit: (x: number) => rejectRegion(ENTRIES, REFERENCE, 'minlike')[x] };
    const actors: ActorSpec[] = [...entriesRow(s.entries, s.per), ...binomialBars(o)];
    const labels: LabelItem[] = [
      { key: 'sesje', pos: [-9.5, ROW_Y + 1.0, 0], text: `${fmtCount(ENTRIES / s.per, 'sesja', 'sesje', 'sesji')} po ${fmtCount(s.per, 'wejściu', 'wejścia', 'wejść')}; ten świat: ${fmtCount(s.crops, 'przycięcie', 'przycięcia', 'przycięć')}`, style: 'value', anchor: 'left' },
    ];
    if (s.worlds) {
      const f = barsFrame(o);
      const done = Math.max(1, s.worlds.done);
      const items: BlockItem[] = s.worlds.counts.map((c, x) => {
        const hh = Math.max(f.h(c / done), 0.001);
        return { key: `h${x}`, pos: [f.x(x), f.axisY + hh / 2, 0.06], size: [0.3, hh, 0.04], color: 'neutral', opacity: c > 0 ? 0.9 : 0, tags: ['swiaty'] };
      });
      actors.push({ kind: 'blocks', id: 'p1-hist', shape: 'box', items });
      labels.push({ key: 'alarmy', pos: [-9.5, ROW_Y + 1.8, 0], text: `${fmtInt(s.worlds.done)} światów: alarm w ${fmtPct(s.worlds.alarms / done, 1)} (obietnica testu: najwyżej ${fmtPct(ALPHA)})`, style: 'value', anchor: 'left' });
    }
    actors.push({ kind: 'labels', id: 'p1-podpisy', items: labels });
    return { camera: CAM, actors, caption: 'Słupki: rozkład dwumianowy, zapalony obszar odrzucenia; szare klocki: jak często wypadała dana liczba przycięć w światach.' };
  },
  readouts: (s) => {
    const exact = clusterAlarmExact(s.per);
    const out = [
      { label: 'wejść na sesję', text: fmtInt(s.per), value: s.per },
      { label: 'przycięcia w tym świecie', text: fmtInt(s.crops), value: s.crops },
      { label: 'wartość p w tym świecie', text: fmtP(pValueOf(s.crops, ENTRIES, REFERENCE, 'minlike')) },
      { label: 'alarmy dokładnie (z rachunku)', text: fmtPct(exact, 1), value: exact },
    ];
    if (s.worlds) out.push({ label: 'alarmy w światach', text: fmtPct(s.worlds.alarms / Math.max(1, s.worlds.done), 1), value: s.worlds.alarms / Math.max(1, s.worlds.done) });
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP_CLUSTER);
        const reg = rejectRegion(ENTRIES, REFERENCE, 'minlike');
        let acc = { done: 0, alarms: 0, counts: new Array<number>(ENTRIES + 1).fill(0) };
        for (let i = 0; i < WORLDS; i++) {
          const c = clusteredCrops(ENTRIES, s.per, REFERENCE, rng);
          const counts = [...acc.counts];
          counts[c]++;
          acc = { done: acc.done + 1, alarms: acc.alarms + (reg[c] ? 1 : 0), counts };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: acc };
        }
        return { ...s, worlds: acc };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: podglądanie ─────────────────────────────

const P_MIN = 0.001;
const PEEK_H = 7;
const PEEK_Y0 = -3.5;
const PX0 = -8;
const PX1 = 9.4;
const peekX = (m: number): number => PX0 + 0.4 + ((m - PEEK_EVERY) / (PEEK_MAX - PEEK_EVERY)) * (PX1 - PX0 - 0.8);
const peekY = (p: number): number => PEEK_Y0 + ((Math.log10(Math.max(P_MIN, p)) - Math.log10(P_MIN)) / -Math.log10(P_MIN)) * PEEK_H;
const FINAL_ALPHA = rejectChance(PEEK_MAX, REFERENCE, REFERENCE, 'minlike');

interface PeekState {
  ps: number[];
  worlds: { done: number; any: number; final: number } | null;
}

const peekDemo: Demo<PeekState> = {
  intro: `Świat bez efektu: szansa nadal ${refPct}. Testerzy liczą test po każdych ${fmtCount(PEEK_EVERY, 'wejściu', 'wejściach', 'wejściach')}, do ${fmtInt(PEEK_MAX)}, i przerywają przy pierwszym p ≤ ${fmtFixed(ALPHA, 2)}. Zmień ziarno, żeby zobaczyć inny świat; puść ${fmtInt(WORLDS)} światów, żeby policzyć alarmy.`,
  params: [],
  init: (env) => ({ ps: peekWorld(env.rng(STREAM_SHOW)), worlds: null }),
  view: (s) => {
    const stop = firstAlarm(s.ps);
    const items: BlockItem[] = s.ps.map((p, i) => ({ key: `pk${i}`, pos: [peekX(PEEK_LOOKS[i]), peekY(p), 0.05], size: 0.32, color: p <= ALPHA ? 'accent' : 'blue', tags: [p <= ALPHA ? 'alarm' : 'spojrzenie'], info: `po ${fmtInt(PEEK_LOOKS[i])} wejściach: p = ${fmtP(p)}` }));
    const series: LineSeries[] = [
      { key: 'droga', points: s.ps.map((p, i) => [peekX(PEEK_LOOKS[i]), peekY(p), 0.02]), color: 'blue', width: 2 },
      { key: 'prog', points: [[PX0, peekY(ALPHA), 0.03], [PX1, peekY(ALPHA), 0.03]], color: 'ink', width: 2, dashed: true },
    ];
    const ticks = [0.001, 0.01, 0.1, 1].map((p) => ({ t: (peekY(p) - PEEK_Y0) / PEEK_H, label: fmtNum(p, 3) }));
    const labels: LabelItem[] = [
      { key: 'prog', pos: [PX1, peekY(ALPHA) + 0.4, 0], text: `p = ${fmtFixed(ALPHA, 2)}`, style: 'muted', anchor: 'right' },
      { key: 'stop', pos: [PX0, PEEK_Y0 + PEEK_H + 1.0, 0], text: stop >= 0 ? `ten świat: alarm po ${fmtInt(PEEK_LOOKS[stop])} wejściach, choć efektu nie ma` : `ten świat: żadne spojrzenie nie dało alarmu`, style: 'value', anchor: 'left' },
    ];
    if (s.worlds) {
      const d = Math.max(1, s.worlds.done);
      labels.push({ key: 'alarmy', pos: [PX0, PEEK_Y0 - 2.4, 0], text: `${fmtInt(s.worlds.done)} światów: z zatrzymaniem ${fmtPct(s.worlds.any / d, 1)}, tylko po ${fmtInt(PEEK_MAX)} wejściach ${fmtPct(s.worlds.final / d, 1)}`, style: 'value', anchor: 'left' });
    }
    return {
      camera: CAM,
      actors: [
        { kind: 'axis', id: 'p2-os-x', from: [PX0, PEEK_Y0, 0], to: [PX1, PEEK_Y0, 0], ticks: PEEK_LOOKS.filter((_, i) => i % 2 === 1).map((m) => ({ t: (peekX(m) - PX0) / (PX1 - PX0), label: fmtInt(m) })), title: 'liczba wejść przy spojrzeniu' },
        { kind: 'axis', id: 'p2-os-y', from: [PX0, PEEK_Y0, 0], to: [PX0, PEEK_Y0 + PEEK_H, 0], ticks, tickDir: [-1, 0, 0] },
        { kind: 'lines', id: 'p2-linie', series },
        { kind: 'blocks', id: 'p2-punkty', shape: 'sphere', items },
        { kind: 'labels', id: 'p2-podpisy', items: labels },
      ],
      caption: 'Wartość p po każdym spojrzeniu (oś pionowa logarytmiczna); przerywana linia to próg alarmu.',
    };
  },
  readouts: (s) => {
    const out = [{ label: `alarm, gdyby test policzyć raz, po ${fmtInt(PEEK_MAX)} wejściach (dokładnie)`, text: fmtPct(FINAL_ALPHA, 1), value: FINAL_ALPHA }];
    if (s.worlds) {
      const d = Math.max(1, s.worlds.done);
      out.push({ label: 'alarmy z zatrzymaniem (światy)', text: fmtPct(s.worlds.any / d, 1), value: s.worlds.any / d });
      out.push({ label: `alarmy tylko po ${fmtInt(PEEK_MAX)} wejściach (światy)`, text: fmtPct(s.worlds.final / d, 1), value: s.worlds.final / d });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP_PEEK);
        let acc = { done: 0, any: 0, final: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const ps = peekWorld(rng);
          acc = { done: acc.done + 1, any: acc.any + (firstAlarm(ps) >= 0 ? 1 : 0), final: acc.final + (ps[ps.length - 1] <= ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: acc };
        }
        return { ...s, worlds: acc };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 3: brak dowodu przy 10 wejściach ─────────────────────────────

export const POWER_N = [10, 25, 50];
export const POWER_TRUE = 0.1;
const CLAIM_K = 1;
const CLAIM_P = pValueOf(CLAIM_K, POWER_N[0], REFERENCE, 'minlike');
const powerOf = (n: number): number => rejectChance(n, REFERENCE, POWER_TRUE, 'minlike');

const powerDemo: Demo<{ n: number }> = {
  intro: `Prawdziwa szansa po poprawce to ${fmtPct(POWER_TRUE)} — poprawka działa. Zmieniaj liczbę wejść i patrz, jak często test to zauważa.`,
  params: [{ id: 'n', label: 'liczba wejść', kind: 'slider', default: POWER_N[0], values: POWER_N, format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Number(env.params.n) }),
  view: (s) => {
    const band = { x0: -8.3, x1: 8.3, y0: -5, y1: 3.5 };
    const k = Math.round(s.n * POWER_TRUE);
    const reg = rejectRegion(s.n, REFERENCE, 'minlike');
    const o = { n: s.n, p0: REFERENCE, k, side: 'minlike' as const, band, full: true, lit: (x: number) => reg[x], showP: false };
    const f = barsFrame(o);
    const items: BlockItem[] = Array.from({ length: s.n + 1 }, (_, x) => {
      const p = binomialAt(x, s.n);
      const hh = Math.max(f.h(p), 0.001);
      return { key: `t${x}`, pos: [f.x(x) + 0.12, f.axisY + hh / 2, 0.06], size: [0.14, hh, 0.04], color: 'orange', opacity: 0.8, tags: ['prawda'] };
    });
    const labels: LabelItem[] = [
      { key: 'moc', pos: [band.x1, band.y1 + 1.2, 0], text: `moc przy ${fmtCount(s.n, 'wejściu', 'wejściach', 'wejściach')}: ${fmtPct(powerOf(s.n))}`, style: 'value', anchor: 'right' },
    ];
    return {
      camera: CAM,
      actors: [...binomialBars(o), { kind: 'blocks', id: 'p3-prawda', shape: 'box', items }, { kind: 'labels', id: 'p3-podpisy', items: labels }],
      caption: `Niebieskie słupki: świat bez efektu (${refPct}), zapalony obszar odrzucenia. Pomarańczowe kreski: prawdziwy świat (${fmtPct(POWER_TRUE)}). Moc = część pomarańczowych w obszarze odrzucenia.`,
    };
  },
  readouts: (s) => [
    { label: 'obszar odrzucenia', text: regionRuns(rejectRegion(s.n, REFERENCE, 'minlike')).map(([a, b]) => (a === b ? fmtInt(a) : `${fmtInt(a)}–${fmtInt(b)}`)).join(' i ') },
    { label: `moc (prawdziwa szansa ${fmtPct(POWER_TRUE)})`, text: fmtPct(powerOf(s.n)), value: powerOf(s.n), strong: true },
  ],
};

const binomialAt = (x: number, n: number): number => binomialPmf(x, n, POWER_TRUE);

export const traps: Trap[] = [
  {
    id: '8.A5-t1',
    title: 'Wejścia z kilku sesji',
    claim: `„${fmtCount(ENTRIES, 'wejście', 'wejścia', 'wejść')} to ${fmtInt(ENTRIES)} niezależnych prób, skąd by nie pochodziły.”`,
    body: `Kusi, bo w tabeli to ${fmtInt(ENTRIES)} wierszy. Ale gdy szansa przycięcia zależy od sesji (słaby sprzęt przycina częściej), wejścia jednej sesji są do siebie podobne: albo prawie wszystkie gładkie, albo wiele przyciętych. Liczba przycięć skacze wtedy bardziej, niż obiecuje [[rozkład dwumianowy]], więc wyniki z obszaru odrzucenia (${runsText(ENTRIES)}) zdarzają się częściej. Rachunek dla świata bez efektu (średnia szansa ${refPct}, ale szansa pojedynczej sesji waha się od prawie zera do prawie pewności): ${PER_SESSION.map((m) => `${fmtCount(m, 'wejście', 'wejścia', 'wejść')} na sesję — alarm w ${fmtPct(clusterAlarmExact(m), 1)} światów`).join('; ')}. To [[nadmierna zmienność]] (overdispersion) i [[efekt schematu]] (design effect) w działaniu.`,
    watch: `Ustaw ${fmtInt(PER_SESSION[1])} wejść na sesję i puść ${fmtInt(WORLDS)} światów: szare klocki rozlewają się szerzej niż słupki. Potem porównaj z ${fmtInt(PER_SESSION[0])} i ${fmtInt(PER_SESSION[2])}.`,
    demo: clusterDemo,
    fix: { lessonId: '5.8', text: 'Efekt schematu: wiele pomiarów z jednej grupy.' },
  },
  {
    id: '8.A5-t2',
    title: 'Sprawdzam po każdych kilku wejściach',
    claim: `„Sprawdzam test po każdych ${fmtCount(PEEK_EVERY, 'wejściu', 'wejściach', 'wejściach')} i przerywam, gdy wyjdzie istotnie — oszczędzam czas testerów.”`,
    body: `Każde spojrzenie to nowa szansa na fałszywy alarm, a liczba wejść przestaje być ustalona z góry — rozkład dwumianowy opisuje tylko test liczony raz, po zaplanowanej liczbie wejść. Policzony raz, po ${fmtInt(PEEK_MAX)} wejściach, test alarmuje w świecie bez efektu w ${fmtPct(FINAL_ALPHA, 1)} przypadków. Z zatrzymaniem przy pierwszym p ≤ ${fmtFixed(ALPHA, 2)} (${fmtInt(PEEK_LOOKS.length)} spojrzeń) alarmów jest kilka razy więcej: pokaz liczy je na ${fmtInt(WORLDS)} światach. To [[podglądanie wyników]] (peeking).`,
    watch: `Puść ${fmtInt(WORLDS)} światów i porównaj odsetek alarmów z zatrzymaniem z odsetkiem dla testu policzonego raz.`,
    demo: peekDemo,
    fix: { lessonId: '7.10', text: 'Podglądanie wyników i zatrzymanie na żądanie.' },
  },
  {
    id: '8.A5-t3',
    title: 'Nieistotne, więc poprawka nie działa',
    claim: `„${fmtCount(CLAIM_K, 'przycięcie', 'przycięcia', 'przycięć')} na ${fmtInt(POWER_N[0])} wejść, p = ${fmtFixed(CLAIM_P, 2)} — poprawka nie działa.”`,
    body: `Kusi, bo wynik jest „nieistotny”. Ale brak dowodu to nie dowód braku. Nawet gdy poprawka naprawdę obniżyła szansę do ${fmtPct(POWER_TRUE)}, test na ${fmtInt(POWER_N[0])} wejściach wykrywa to tylko w ${fmtPct(powerOf(POWER_N[0]))} przypadków ([[moc testu]], power): ${POWER_N.map((n) => `${fmtInt(n)} wejść — ${fmtPct(powerOf(n))}`).join(', ')}. Przy ${fmtInt(POWER_N[0])} wejściach brak alarmu niewiele mówi; zanim zaczniesz testy, policz, ile wejść potrzeba.`,
    watch: `Przesuń liczbę wejść z ${fmtInt(POWER_N[0])} na ${fmtInt(POWER_N[1])} i ${fmtInt(POWER_N[2])}: pomarańczowe kreski coraz bardziej wchodzą w obszar odrzucenia.`,
    demo: powerDemo,
    fix: { lessonId: '7.3', text: 'Moc testu i liczba obserwacji.' },
  },
];
