/**
 * Lekcja 8.F1 — pułapki: (1) „bardzo małe p = silny związek”, (2) „korelacja nieistotna = brak związku”,
 * (3) „istotna korelacja dowodzi przyczyny”.
 */
import { fmtFixed, fmtInt, fmtList, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Color, Demo, Readout, Trap } from '../../engine/types';
import { pearson } from '../../stats/describe';
import { tSf } from '../../stats/dist';
import { pearsonTest, type TestResult } from '../../stats/htest';
import { BIG_N, BIG_R, HW_FRAME, STREAM_TRAP, TUNNEL_X, TUNNEL_Y, bigBase, hardwareWorld, lessonData, type Data, type HwData } from './model';
import { niceDomain, scatter } from './scene';

const CAM = flatCamera(20, 13.5, [0, 0, 0]);
const BAND = { x0: -9.6, x1: 9.6, y0: -5.5, y1: 5.4 };
const pText = (p: number): string => (p < 0.001 ? fmtFixed(p, 4) : fmtP(p));
const tOf = (r: TestResult): number => r.steps.find((s) => s.key === 't')?.value as number;

// ───────────────────────────── pułapka 1: małe p przy ogromnej bazie ─────────────────────────────

const DATA12 = lessonData();
const RES12 = pearsonTest(DATA12.x, DATA12.y);
const BIG_T = BIG_R * Math.sqrt((BIG_N - 2) / (1 - BIG_R * BIG_R));
const BIG_P = 2 * tSf(BIG_T, BIG_N - 2);

interface BigState {
  big: boolean;
  data: Data;
  res: TestResult;
}

const bigDemo: Demo<BigState> = {
  params: [{ id: 'baza', label: `cała baza: ${fmtInt(BIG_N)} sesji`, kind: 'toggle', default: false }],
  init: (env) => {
    const big = env.params.baza === true;
    const data = big ? bigBase(env.rng(STREAM_TRAP)) : DATA12;
    return { big, data, res: big ? pearsonTest(data.x, data.y) : RES12 };
  },
  view: (s) => ({
    camera: CAM,
    actors: scatter({
      x: s.data.x, y: s.data.y, color: 'blue', id: 'p1', band: BAND, fit: true, means: false,
      xDomain: s.big ? niceDomain(s.data.x, 2, 12, true) : undefined, yDomain: s.big ? niceDomain(s.data.y, 2, 8) : undefined,
      size: s.big ? 0.1 : 0.3,
      label: { text: `${fmtInt(s.data.x.length)} sesji: r = ${fmtFixed(s.res.statistic, 3)}, p = ${pText(s.res.pValue)}, r² = ${fmtPct(s.res.statistic ** 2, 2)}`, color: 'accent', style: 'value' },
    }),
    caption: s.big ? 'Cała baza: chmura bez kształtu, prosta prawie płaska — a p bardzo małe.' : 'Dane z kroków: wyraźna chmura, ale tylko kilkanaście sesji.',
  }),
  readouts: (s): Readout[] => [
    { label: 'liczba sesji', text: fmtInt(s.data.x.length), value: s.data.x.length },
    { label: 'r', text: fmtFixed(s.res.statistic, 3), value: s.res.statistic, strong: true },
    { label: 't', text: fmtFixed(tOf(s.res), 2), value: tOf(s.res) },
    { label: 'wartość p', text: pText(s.res.pValue), strong: true },
    { label: 'r do kwadratu', text: fmtPct(s.res.statistic ** 2, 2), value: s.res.statistic ** 2 },
  ],
};

// ───────────────────────────── pułapka 2: garb w Tunelu ─────────────────────────────

const TUNNEL = pearsonTest(TUNNEL_X, TUNNEL_Y);

const tunnelDemo: Demo<{ fit: boolean }> = {
  params: [{ id: 'prosta', label: 'pokaż prostą, o którą pyta test', kind: 'toggle', default: false }],
  init: (env) => ({ fit: env.params.prosta === true }),
  view: (s) => ({
    camera: CAM,
    actors: scatter({
      x: TUNNEL_X, y: TUNNEL_Y, color: 'blue', id: 'p2', band: BAND, fit: s.fit, means: false, xDomain: [0, 100], yDomain: [14, 24], xTitle: 'pozycja w Tunelu (m)',
      label: { text: `${fmtInt(TUNNEL_X.length)} sesji: r = ${fmtFixed(TUNNEL.statistic, 3)}, p = ${fmtFixed(TUNNEL.pValue, 2)}`, color: 'accent', style: 'value' },
    }),
    caption: s.fit ? 'Prosta prawie pozioma: test Pearsona „nie widzi” garbu.' : 'Czas klatki rośnie do środka Tunelu i spada przy wyjściu.',
  }),
  readouts: () => [
    { label: 'r', text: fmtFixed(TUNNEL.statistic, 3), value: TUNNEL.statistic, strong: true },
    { label: 'wartość p', text: fmtFixed(TUNNEL.pValue, 2), value: TUNNEL.pValue },
  ],
};

// ───────────────────────────── pułapka 3: ukryta klasa sprzętu ─────────────────────────────

const HW_COLORS: Color[] = ['orange', 'neutral', 'blue'];
const HW_NAMES = ['słaby', 'średni', 'mocny'];

interface HwState {
  linked: boolean;
  show: boolean;
  data: HwData;
  r: number;
  within: number[];
}

const hwDemo: Demo<HwState> = {
  params: [
    { id: 'tryb', label: 'tryb z wieloma obiektami częściej na słabym sprzęcie', kind: 'toggle', default: true },
    { id: 'klasy', label: 'pokaż klasę sprzętu', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const linked = env.params.tryb === true;
    const data = hardwareWorld(env.rng(STREAM_TRAP), linked);
    const within = [0, 1, 2].map((c) => {
      const idx = data.hw.flatMap((h, i) => (h === c ? [i] : []));
      return pearson(idx.map((i) => data.x[i]), idx.map((i) => data.y[i]));
    });
    return { linked, show: env.params.klasy === true, data, r: pearson(data.x, data.y), within };
  },
  view: (s) => ({
    camera: CAM,
    actors: scatter({
      x: s.data.x, y: s.data.y, color: 'blue', colors: s.show ? s.data.hw.map((h) => HW_COLORS[h]) : undefined, id: 'p3', band: BAND, fit: true, means: false,
      xDomain: niceDomain(s.data.x, 2, 12, true), yDomain: niceDomain(s.data.y, 2, 8),
      label: { text: s.show ? `kolory: ${HW_NAMES.map((n, i) => `${n} — ${['pomarańczowy', 'szary', 'niebieski'][i]}`).join(', ')}` : `wszystkie sesje: r = ${fmtFixed(s.r, 2)}`, color: s.show ? 'ink' : 'accent', style: s.show ? 'muted' : 'value' },
    }),
    caption: s.linked ? 'Obiekty nie wpływają na klatkę — oba odczyty zależą od klasy sprzętu.' : 'Liczba obiektów nie zależy od sprzętu: korelacja znika.',
  }),
  readouts: (s): Readout[] => [
    { label: 'r (wszystkie sesje)', text: fmtFixed(s.r, 2), value: s.r, strong: true },
    ...s.within.map((r, i) => ({ label: `r wewnątrz klasy: ${HW_NAMES[i]}`, text: fmtFixed(r, 2), value: r })),
  ],
};

export const traps: Trap[] = [
  {
    id: 'male-p-silny',
    title: 'Małe p, więc związek silny',
    claim: `„p = ${pText(BIG_P)}, więc związek jest silny.”`,
    body: `Bardzo małe p mówi, jak pewni jesteśmy, że r ≠ 0, a nie jak duże jest r. Przy ${fmtInt(BIG_N)} sesjach korelacja r = ${fmtNum(BIG_R, 2)} daje t = ${fmtFixed(BIG_T, 2)} i p = ${pText(BIG_P)}, a r do kwadratu = ${fmtPct(BIG_R ** 2, 2)}: z liczbą obiektów „idzie w parze” tylko tyle rozrzutu czasu klatki. W danych z kroków jest odwrotnie: r = ${fmtFixed(RES12.statistic, 2)} (związek dużo silniejszy), a p = ${fmtP(RES12.pValue)} (mniej pewności, bo sesji jest mało).`,
    watch: 'Włącz „cała baza” i porównaj r, p i r do kwadratu z wersją na danych z kroków.',
    demo: bigDemo,
    fix: { lessonId: '7.5', text: 'wielkość efektu' },
  },
  {
    id: 'nieistotna-brak',
    title: 'Korelacja nieistotna, więc związku nie ma',
    claim: '„Korelacja nieistotna, więc pozycja w Tunelu nie ma związku z czasem klatki.”',
    body: `Test Pearsona pyta tylko o prostą. ${fmtInt(TUNNEL_X.length)} sesji QA wzdłuż Tunelu: czas klatki rośnie do środka i spada przy wyjściu, a r = ${fmtFixed(TUNNEL.statistic, 3)}, p = ${fmtFixed(TUNNEL.pValue, 2)}. Prosta najlepiej dopasowana do garbu jest prawie pozioma, więc test „nie widzi” wyraźnej zależności. Brak korelacji to brak prostej, nie brak związku.`,
    watch: 'Włącz „pokaż prostą, o którą pyta test” i porównaj ją z kształtem chmury.',
    demo: tunnelDemo,
    fix: { lessonId: '8.F3', text: 'test permutacyjny zależności z miarą dobraną do pytania' },
  },
  {
    id: 'istotna-przyczyna',
    title: 'Istotna korelacja dowodzi przyczyny',
    claim: '„Test potwierdził: obiekty spowalniają klatkę.”',
    body: `Test mówi tylko, że kolumny idą w parze. Wspólna przyczyna daje to samo: w tym świecie czas klatki zależy wyłącznie od klasy sprzętu (${fmtList(HW_FRAME.map((v, i) => `${HW_NAMES[i]} ${fmtInt(v)} ms`))}), a tryb gry z wieloma obiektami trafia częściej na słaby sprzęt. Obiekty nie mają żadnego wpływu na klatkę, a korelacja wychodzi wyraźna. Wewnątrz jednej klasy zostaje już tylko szum.`,
    watch: 'Włącz „pokaż klasę sprzętu”, potem wyłącz „tryb z wieloma obiektami częściej na słabym sprzęcie”.',
    demo: hwDemo,
    fix: { lessonId: '11.1', text: 'wspólna przyczyna i korelacja a przyczynowość' },
  },
];
