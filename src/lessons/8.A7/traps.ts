/**
 * Lekcja 8.A7 — pułapki: (1) „20 błędów to 20 niezależnych zdarzeń” przy graczach o różnym tempie,
 * (2) zły czas obserwacji: godziny od uruchomienia klienta zamiast godzin gry.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtP, fmtPct } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, LabelItem, LineSeries, Trap } from '../../engine/types';
import {
  ALPHA, CLIENT_HOURS, CV_VALUES, ERRORS, EXPECTED, HOURS, HOURS_EACH, NORM, PLAYERS, STREAM_TRAP_SHOW, STREAM_TRAP_WORLDS,
  alarmChance, dispersion, dispersionFormula, hoursOf, lessonData, playerCounts, playerTimes, pValueOf, rateInterval, regionRuns, rejectRegion, rejected,
  LEVEL,
} from './model';
import { P3, barsFrame, playersBand, poissonBars } from './scene';

const CAM = flatCamera(22, 12, [0, 0.8, 0]);
const CAM1 = flatCamera(24, 12, [0, 1.6, 0]);
const WORLDS = 1000;
const CHUNK = 50;
const errs = (n: number): string => fmtCount(n, 'błąd', 'błędy', 'błędów');
const normText = `${fmtNum(NORM, 1)} na godzinę`;

// ───────────────────────────── pułapka 1: gracze o różnym tempie ─────────────────────────────

const TOP_BAND = { x0: -10.5, x1: 10.5, y0: 3.6, y1: 9 };
const BARS_BAND = { x0: -7.3, x1: 7.3, y0: -5, y1: 2.2 };
const BAR_TO = 40;
const WINDOW: [number, number] = [0, BAR_TO];
const EXACT = (cv: number): number => alarmChance(EXPECTED, EXPECTED, 'two', PLAYERS, cv);
const runsText = (): string => regionRuns(rejectRegion(EXPECTED, 'two')).map(([a, b]) => (b === null ? `${fmtInt(a)} i więcej` : a === b ? fmtInt(a) : `${fmtInt(a)}–${fmtInt(b)}`)).join(' oraz ');

interface SpreadState {
  cv: number;
  times: number[][];
  total: number;
  worlds: { done: number; alarms: number; counts: number[]; over: number; disp: number; dispN: number } | null;
}

const barsOptions = (total: number) => ({
  mu: EXPECTED,
  k: total,
  side: 'two' as const,
  band: BARS_BAND,
  window: WINDOW,
  lit: (x: number) => rejectRegion(EXPECTED, 'two')[x] === true,
  showP: false,
  axisTitle: `liczba błędów w ${fmtInt(HOURS)} h`,
});

const spreadDemo: Demo<SpreadState> = {
  intro: `Świat bez zmiany: średnie tempo błędów to nadal ${normText}, ale każdy gracz ma własne (słaby sprzęt, styl gry). „Zróżnicowanie graczy” to rozrzut ich temp względem średniego: 0 — wszyscy tacy sami, 1 — typowy gracz odbiega od średniej o całą średnią. Puść ${fmtInt(WORLDS)} światów i porównaj odsetek alarmów z obietnicą testu.`,
  params: [{ id: 'cv', label: 'zróżnicowanie graczy', kind: 'slider', default: CV_VALUES[0], values: CV_VALUES, format: (v) => fmtNum(v, 2) }],
  init: (env) => {
    const cv = Number(env.params.cv);
    const times = playerTimes(NORM, HOURS_EACH, PLAYERS, cv, env.rng(STREAM_TRAP_SHOW));
    return { cv, times, total: times.reduce((a, t) => a + t.length, 0), worlds: null };
  },
  view: (s) => {
    const o = barsOptions(s.total);
    const actors: ActorSpec[] = [
      ...playersBand({ times: s.times }, 1, 1, TOP_BAND, `ten świat: ${errs(s.total)} (oczekiwane ${fmtInt(EXPECTED)})`),
      ...poissonBars(o),
    ];
    const labels: LabelItem[] = [];
    if (s.worlds) {
      const f = barsFrame(o);
      const done = Math.max(1, s.worlds.done);
      const items: BlockItem[] = s.worlds.counts.map((c, x) => {
        const hh = Math.max(f.h(c / done), 0.001);
        return { key: `h${x}`, pos: [f.x(x), f.axisY + hh / 2, 0.06], size: [0.3, hh, 0.04], color: 'neutral', opacity: c > 0 ? 0.9 : 0, tags: ['swiaty'] };
      });
      actors.push({ kind: 'blocks', id: 'p1-hist', shape: 'box', items });
      labels.push({ key: 'alarmy', pos: [TOP_BAND.x0, 9, 0], text: `${fmtInt(s.worlds.done)} światów: alarm w ${fmtPct(s.worlds.alarms / done, 1)} (obietnica testu: najwyżej ${fmtPct(ALPHA)})`, style: 'value', anchor: 'left' });
      if (s.worlds.over > 0) labels.push({ key: 'poza', pos: [BARS_BAND.x1, f.axisY + 0.9, 0], text: `za osią (ponad ${fmtInt(BAR_TO)} błędów): ${fmtInt(s.worlds.over)}`, style: 'normal', anchor: 'right' });
    }
    actors.push({ kind: 'labels', id: 'p1-podpisy', items: labels });
    return { camera: CAM1, actors, caption: 'Górą: jeden świat (paski graczy). Słupki: rozkład Poissona z zapalonym obszarem odrzucenia; szare klocki: jak często wypadała dana liczba błędów w światach.' };
  },
  readouts: (s) => {
    const d = dispersion(s.times.map((t) => t.length));
    const out = [
      { label: 'zróżnicowanie graczy', text: fmtNum(s.cv, 2), value: s.cv },
      { label: 'błędy w tym świecie', text: fmtInt(s.total), value: s.total },
      { label: 'wartość p w tym świecie', text: fmtP(pValueOf(s.total, EXPECTED, 'two')) },
      { label: 'wskaźnik rozproszenia w tym świecie', text: Number.isFinite(d) ? fmtFixed(d, 2) : 'brak (zero błędów)', ...(Number.isFinite(d) ? { value: d } : {}) },
      { label: `wskaźnik rozproszenia w populacji graczy (rachunek: 1 + ${fmtNum(NORM * HOURS_EACH, 1)} × zróżnicowanie²)`, text: fmtFixed(dispersionFormula(NORM * HOURS_EACH, s.cv), 2), value: dispersionFormula(NORM * HOURS_EACH, s.cv) },
      { label: 'alarmy dokładnie (z rachunku)', text: fmtPct(EXACT(s.cv), 1), value: EXACT(s.cv), strong: true },
    ];
    if (s.worlds) {
      const done = Math.max(1, s.worlds.done);
      out.push({ label: 'alarmy w światach', text: fmtPct(s.worlds.alarms / done, 1), value: s.worlds.alarms / done, strong: true });
      if (s.worlds.dispN > 0) out.push({ label: 'średni wskaźnik rozproszenia w światach', text: fmtFixed(s.worlds.disp / s.worlds.dispN, 2), value: s.worlds.disp / s.worlds.dispN });
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_TRAP_WORLDS);
        const reg = rejectRegion(EXPECTED, 'two');
        let acc = { done: 0, alarms: 0, counts: new Array<number>(BAR_TO + 1).fill(0), over: 0, disp: 0, dispN: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const counts = playerCounts(NORM, HOURS_EACH, PLAYERS, s.cv, rng);
          const total = counts.reduce((a, b) => a + b, 0);
          const d = dispersion(counts);
          const hist = [...acc.counts];
          if (total <= BAR_TO) hist[total]++;
          acc = { done: acc.done + 1, alarms: acc.alarms + (rejected(reg, total) ? 1 : 0), counts: hist, over: acc.over + (total > BAR_TO ? 1 : 0), disp: acc.disp + (Number.isFinite(d) ? d : 0), dispN: acc.dispN + (Number.isFinite(d) ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, worlds: acc };
        }
        return { ...s, worlds: acc };
      },
      progress: (s) => (s.worlds ? s.worlds.done / WORLDS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 2: zły czas obserwacji ─────────────────────────────

const K = ERRORS;
const NON_GAME = CLIENT_HOURS - HOURS;
const TIME_SCALE = 0.3;
const TB_X0 = -9;
const T2_BAND = { x0: -8.3, x1: 8.3, y0: -5.5, y1: 2.4 };
const hoursFor = (client: boolean): number => (client ? CLIENT_HOURS : hoursOf(lessonData()));

interface TimeState {
  client: boolean;
}

const timeDemo: Demo<TimeState> = {
  intro: `Te same ${errs(K)}. Przełącznik zmienia tylko czas obserwacji: godziny samej gry albo godziny od uruchomienia klienta (z menu i ładowaniem).`,
  params: [{ id: 'klient', label: `czas od uruchomienia klienta (${fmtInt(CLIENT_HOURS)} h) zamiast czasu gry (${fmtInt(HOURS)} h)`, kind: 'toggle', default: false }],
  init: (env) => ({ client: env.params.klient === true }),
  view: (s) => {
    const hours = hoursFor(s.client);
    const mu = NORM * hours;
    const o = { mu, k: K, side: 'two' as const, band: T2_BAND, window: [0, 35] as [number, number], axisTitle: `liczba błędów w ${fmtInt(hours)} h` };
    const f = barsFrame(o);
    const game = TIME_SCALE * HOURS;
    const bars: BlockItem[] = [
      { key: 'gra', pos: [TB_X0 + game / 2, 4.3, 0], size: [game, 0.6, 0.1], color: 'blue', tags: ['gra'], info: `${fmtInt(HOURS)} h gry` },
      { key: 'menu', pos: [TB_X0 + game + (TIME_SCALE * NON_GAME) / 2, 4.3, 0], size: [TIME_SCALE * NON_GAME, 0.6, 0.1], color: 'neutral', opacity: s.client ? 1 : 0, tags: ['menu'], info: `${fmtInt(NON_GAME)} h menu i ładowania` },
    ];
    const norm: LineSeries[] = [{ key: 'oczekiwane', points: [[f.x(mu), f.axisY, 0.05], [f.x(mu), f.top, 0.05]], color: 'ink', width: 2, dashed: true, tags: ['norma'] }];
    const labels: LabelItem[] = [
      { key: 'czas', pos: [TB_X0, 5.5, 0], text: `czas obserwacji: ${fmtInt(hours)} h ${s.client ? '(od uruchomienia klienta)' : '(sama gra)'}`, style: 'value', anchor: 'left' },
      { key: 'oczekiwane', pos: [TB_X0, 6.4, 0], text: `oczekiwane = ${fmtNum(NORM, 1)} × ${fmtInt(hours)} = ${fmtNum(mu, 1)} błędów`, style: 'value', color: 'ink', anchor: 'left' },
      { key: 'menu', pos: [TB_X0 + game + (TIME_SCALE * NON_GAME) / 2, 3.45, 0], text: `menu i ładowanie: ${fmtInt(NON_GAME)} h`, style: 'normal', color: 'muted', anchor: 'center', opacity: s.client ? 1 : 0, tags: ['menu'] },
    ];
    return {
      camera: CAM,
      actors: [
        { kind: 'blocks', id: 'p2-czas', shape: 'box', items: bars },
        ...poissonBars(o),
        { kind: 'lines', id: 'p2-oczekiwane', series: norm },
        { kind: 'labels', id: 'p2-podpisy', items: labels },
      ],
      caption: 'Górą: skąd bierze się czas obserwacji. Słupki: rozkład Poissona z tym czasem (przerywana linia: oczekiwane); zapalone słupki to wyniki co najmniej tak skrajne jak wynik z danych.',
    };
  },
  readouts: (s) => {
    const hours = hoursFor(s.client);
    const mu = NORM * hours;
    const ci = rateInterval(K, hours);
    const covers = ci.lower <= NORM && NORM <= ci.upper;
    return [
      { label: 'czas obserwacji', text: `${fmtInt(hours)} h`, value: hours },
      { label: 'oczekiwane przy normie', text: fmtNum(mu, 1), value: mu },
      { label: 'tempo', text: `${fmtNum(K / hours, 3)} na godzinę`, value: K / hours },
      { label: 'wartość p dwustronna', text: fmtP(pValueOf(K, mu, 'two')), value: pValueOf(K, mu, 'two'), strong: true },
      { label: `przedział dokładny ${fmtInt(LEVEL * 100)}% dla tempa`, text: `${P3(ci.lower)} … ${P3(ci.upper)} — ${covers ? 'obejmuje normę' : 'nie obejmuje normy'}` },
    ];
  },
};

const mu40 = NORM * HOURS;
const mu60 = NORM * CLIENT_HOURS;

export const traps: Trap[] = [
  {
    id: '8.A7-t1',
    title: 'Błędy to nie niezależne zdarzenia',
    claim: `„${errs(K)} to ${fmtInt(K)} niezależnych zdarzeń, skąd by nie pochodziły.”`,
    body: `Kusi, bo każdy błąd to osobny wiersz w logu. Ale gracze różnią się tempem (sprzęt, styl gry), więc błędy skupiają się u kilku z nich, a liczba błędów jest bardziej rozrzucona, niż obiecuje [[rozkład poissona|rozkład Poissona]]. Test tego nie wie. To [[nadmierna zmienność]] (overdispersion); jej śladem jest [[wskaźnik rozproszenia]] liczby błędów na gracza wyraźnie powyżej 1. Rachunek dla świata bez zmiany (średnie tempo ${normText}, ale tempa graczy różne): zróżnicowanie ${[CV_VALUES[0], CV_VALUES[3], CV_VALUES[5]].map((cv) => `${fmtNum(cv, 2)} — alarm w ${fmtPct(EXACT(cv), 1)} światów`).join('; ')}. Test, który obiecuje ${fmtPct(ALPHA)} fałszywych alarmów, alarmuje wtedy znacznie częściej. Obszar odrzucenia (${runsText()} błędów) jest wtedy za łatwo osiągalny.`,
    watch: `Ustaw zróżnicowanie graczy ${fmtNum(CV_VALUES[3], 2)} i puść ${fmtInt(WORLDS)} światów: szare klocki rozlewają się szerzej niż słupki, a wskaźnik rozproszenia rośnie. Potem porównaj z ${fmtNum(CV_VALUES[0], 2)} i ${fmtNum(CV_VALUES[5], 2)}.`,
    demo: spreadDemo,
    fix: { lessonId: '6.13', text: 'Niepewność z błędami graczy: bootstrap po graczach.' },
  },
  {
    id: '8.A7-t2',
    title: 'Czas od uruchomienia klienta',
    claim: '„Czas obserwacji? Policzę od uruchomienia klienta, bo ten czas jest w logach.”',
    body: `Kusi, bo czas od uruchomienia klienta jest w każdym logu, a czas samej gry trzeba wyliczać. Ale w menu i podczas ładowania błąd gry nie może wystąpić: ten czas zawyża czas obserwacji, a razem z nim oczekiwane (${fmtNum(mu60, 0)} zamiast ${fmtNum(mu40, 0)}). Te same ${errs(K)} wyglądają wtedy jak zwykły rozrzut: wartość p dwustronna = ${fmtP(pValueOf(K, mu60, 'two'))} zamiast ${fmtP(pValueOf(K, mu40, 'two'))}, a tempo spada z ${fmtNum(K / HOURS, 3)} do ${fmtNum(K / CLIENT_HOURS, 3)} na godzinę. Zawyżony czas ukrywa prawdziwy wzrost; zaniżony wymyśliłby wzrost, którego nie ma.`,
    watch: `Włącz przełącznik: słupki przesuwają się w prawo razem z oczekiwanymi, a wynik ${fmtInt(K)} wchodzi blisko środka rozkładu.`,
    demo: timeDemo,
    fix: { lessonId: '1.12', text: 'Czas obserwacji w mianowniku tempa.' },
  },
];
