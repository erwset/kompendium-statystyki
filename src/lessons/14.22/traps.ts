import { fmtInt, fmtSigned } from '../../engine/format';
import type { ActorSpec, Color, Demo, Trap, Vec3 } from '../../engine/types';
import { DEFAULT_SERVER_LOAD } from '../../world/players';
import {
  A_HALF_OF_SUM, A_SERVER_HALF, A_SUM_OF_HALVES, HIST_DAYS, HIST_WEEKS, HORIZON, LAST_FEW, POLY_DEG, RHYTHM, SAT, SERVERS, STREAM_TRAP, WEEK,
  analyze, coverageRun, rhythmFit, rnd, serverPart, trendFit, weeklySums, worldOf, type Analysis, type Coverage, type RhythmKind, type TrendKind,
} from './model';
import { CAM_SMALL, SMALL_X, SMALL_Y, fmtHalf, fmtSessions, panel, weeklyActors } from './scene';

// ───────────── pułapka 1: suma pasów a pas sumy ─────────────

const RUNS = 100, BATCH = 10;
interface SumState { a: Analysis; halves: { suma: number; pierwiastek: number }; cov: Coverage | null }
const sumDemo: Demo<SumState> = {
  params: [{ id: 'pas', label: 'Pas Stacji na tydzień 20', kind: 'choice', default: 'suma', options: [{ value: 'suma', label: 'suma pasów serwerów' }, { value: 'pierwiastek', label: 'pas sumy (pierwiastek)' }] }],
  init: (env) => {
    const w = worldOf(env), base = analyze(w.total.slice(0, HIST_DAYS), 0, 1);
    const srv = serverPart(w.servers.map((s) => s.slice(0, HIST_DAYS)), base);
    const fc = srv.fc.reduce((x, y) => x + y, 0);
    return { a: { ...base, fc: [fc], half: [srv.sumOfHalves] }, halves: { suma: srv.sumOfHalves, pierwiastek: srv.halfOfSum }, cov: null };
  },
  view: (s, env) => {
    const half = s.halves[env.params.pas === 'pierwiastek' ? 'pierwiastek' : 'suma'];
    const a = { ...s.a, half: [half] };
    const fit = [...s.a.weekly, s.a.fc[0] + s.halves.suma, s.a.fc[0] - s.halves.suma];
    return { camera: CAM_SMALL, actors: weeklyActors({ a, trend: true, whiskers: 1, fit, x: SMALL_X, y: SMALL_Y }), caption: 'Prognoza Stacji na tydzień 20 = suma prognoz serwerów; wąsy to wybrany pas.' };
  },
  readouts: (s) => [
    { label: 'suma pasów serwerów', text: fmtHalf(s.halves.suma), value: s.halves.suma, tag: 'suma-pasow' },
    { label: 'pas sumy', text: fmtHalf(s.halves.pierwiastek), value: s.halves.pierwiastek, tag: 'pas-sumy', strong: true },
    ...(s.cov ? [
      { label: 'pas sumy objął prawdę', text: `${fmtInt(s.cov.inSum)} z ${fmtInt(s.cov.runs)} światów` },
      { label: 'suma pasów objęła prawdę', text: `${fmtInt(s.cov.inSumOfHalves)} z ${fmtInt(s.cov.runs)} światów` },
    ] : []),
  ],
  actions: [{
    id: 'sto', label: `Odsłoń przyszłość ${RUNS} razy`,
    *run(s, env) {
      const r = env.rng(STREAM_TRAP);
      let cov: Coverage | undefined;
      for (let k = 0; k < RUNS / BATCH; k++) { cov = coverageRun(r, BATCH, cov); yield { ...s, cov }; }
      return { ...s, cov: cov! };
    },
    progress: (s) => (s.cov ? s.cov.runs / RUNS : 0),
  }],
};

// ───────────── pułapka 2: więcej parametrów ─────────────

interface TrendState { weekly: number[]; truth: number[]; fits: Record<TrendKind, ReturnType<typeof trendFit>> }
const KINDS: TrendKind[] = ['prosta', 'wielomian', 'ostatnie'];
const KIND_LABEL: Record<TrendKind, string> = { prosta: 'prosta', wielomian: `wielomian ${POLY_DEG}. stopnia`, ostatnie: `prosta z ostatnich ${LAST_FEW} tygodni` };
const trendDemo: Demo<TrendState> = {
  params: [
    { id: 'trend', label: 'Trend', kind: 'choice', default: 'prosta', options: KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] })) },
    { id: 'odslon', label: 'Odsłoń przyszłość', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const w = worldOf(env), all = weeklySums(w.total.slice(0, HIST_DAYS + HORIZON * WEEK)), weekly = all.slice(0, HIST_WEEKS);
    return { weekly, truth: all.slice(HIST_WEEKS), fits: Object.fromEntries(KINDS.map((k) => [k, trendFit(weekly, k)])) as TrendState['fits'] };
  },
  view: (s, env) => {
    const kind = (env.params.trend as TrendKind) ?? 'prosta', f = s.fits[kind], n = s.weekly.length;
    const fWeeks = Array.from({ length: HORIZON }, (_, i) => n + i), last = n + HORIZON - 1;
    const p = panel({ id: 'tr', x: SMALL_X, y: SMALL_Y, dom: [0, last], values: [...s.weekly, ...s.truth, ...KINDS.flatMap((k) => s.fits[k].forecast)], xTicks: [0, 4, 8, 12, 16, 20].map((v) => ({ v, label: fmtInt(v) })), xTitle: 'tydzień', yTitle: 'suma sesji w tygodniu' });
    const pt = (w: number, v: number): Vec3 => [p.xOf(w), p.yOf(v), 0.1];
    const fitWeeks = f.fitted.map((_, i) => f.from + i);
    const actors: ActorSpec[] = [...p.actors,
      { kind: 'blocks', id: 'tr-sumy', shape: 'sphere', items: s.weekly.map((v, i) => ({ key: `s${i}`, pos: pt(i, v), size: 0.16, color: 'blue' as Color, tags: ['suma'], info: `tydzień ${i}: ${fmtSessions(v)} sesji` })) },
      { kind: 'lines', id: 'tr-dopasowanie', series: [{ key: 'f', points: fitWeeks.map((w, i) => pt(w, f.fitted[i])), color: 'accent', width: 2.5, tags: ['trend'] }] },
      { kind: 'lines', id: 'tr-prognoza', series: [{ key: 'p', points: [pt(n - 1, f.fitted[f.fitted.length - 1]), ...fWeeks.map((w, i) => pt(w, f.forecast[i]))], color: 'orange', width: 2.5, dashed: true, tags: ['prognoza'] }] },
    ];
    if (env.params.odslon === true) actors.push({ kind: 'blocks', id: 'tr-prawda', shape: 'sphere', items: s.truth.map((v, i) => ({ key: `t${i}`, pos: pt(fWeeks[i], v), size: 0.2, color: 'blue' as Color, tags: ['przyszlosc'], info: `tydzień ${fWeeks[i]}: naprawdę ${fmtSessions(v)} sesji` })) });
    actors.push({ kind: 'labels', id: 'tr-legenda', items: [
      { key: 'a', pos: [SMALL_X[0] + 0.15, SMALL_Y[1] - 0.15, 0.2], text: `— ${KIND_LABEL[kind]}`, style: 'value', color: 'accent', anchor: 'left' },
      { key: 'b', pos: [SMALL_X[0] + 0.15, SMALL_Y[1] - 0.65, 0.2], text: '- - prognoza', style: 'value', color: 'orange', anchor: 'left' },
    ] });
    return { camera: CAM_SMALL, actors, caption: 'Niebieskie kropki to sumy tygodni; linia ciągła to dopasowanie, przerywana to prognoza.' };
  },
  readouts: (s, env) => {
    const kind = (env.params.trend as TrendKind) ?? 'prosta', f = s.fits[kind], k = HORIZON - 1;
    return [
      { label: 'błąd na historii (typowa reszta, dzielona przez liczbę tygodni)', text: `${fmtSessions(f.rmse)} sesji`, value: f.rmse },
      { label: `prognoza tygodnia ${HIST_WEEKS + k}`, text: `${fmtSessions(f.forecast[k])} sesji`, value: f.forecast[k], tag: 'prognoza' },
      ...(env.params.odslon === true ? [{ label: `prognoza − prawda, tydzień ${HIST_WEEKS + k}`, text: `${fmtSigned(rnd(f.forecast[k] - s.truth[k]), 0)} sesji`, strong: true }] : []),
    ];
  },
};

// ───────────── pułapka 3: rytm jako stała różnica ─────────────

interface RhythmState { daily: number[]; fits: Record<RhythmKind, ReturnType<typeof rhythmFit>>; truthSat: number }
const RH_LABEL: Record<RhythmKind, string> = { roznica: 'trend + stała różnica dnia', mnoznik: 'trend × mnożnik dnia' };
const rhythmDemo: Demo<RhythmState> = {
  params: [{ id: 'rytm', label: 'Rytm w modelu', kind: 'choice', default: 'roznica', options: (['roznica', 'mnoznik'] as RhythmKind[]).map((k) => ({ value: k, label: RH_LABEL[k] })) }],
  init: (env) => {
    const w = worldOf(env), daily = w.total.slice(0, HIST_DAYS);
    return { daily, fits: { roznica: rhythmFit(daily, 'roznica'), mnoznik: rhythmFit(daily, 'mnoznik') }, truthSat: w.expected[HIST_DAYS + SAT] };
  },
  view: (s, env) => {
    const kind = (env.params.rytm as RhythmKind) ?? 'roznica', res = s.fits[kind].residuals;
    const all = [...s.fits.roznica.residuals, ...s.fits.mnoznik.residuals];
    const p = panel({ id: 'rz', x: SMALL_X, y: SMALL_Y, dom: [0, HIST_DAYS - 1], values: all, xTicks: [0, 28, 56, 84, 112].map((v) => ({ v, label: fmtInt(v) })), xTitle: 'dzień', yTitle: 'dane − model (sesje)' });
    const weekend = (d: number): boolean => d % WEEK >= SAT;
    return {
      camera: CAM_SMALL,
      actors: [...p.actors,
        { kind: 'lines', id: 'rz-zero', series: [{ key: 'z', points: [[p.xOf(0), p.yOf(0), 0.05], [p.xOf(HIST_DAYS - 1), p.yOf(0), 0.05]], color: 'muted', width: 1.5 }] },
        { kind: 'blocks', id: 'rz-reszty', shape: 'sphere', items: res.map((v, d) => ({ key: `r${d}`, pos: [p.xOf(d), p.yOf(v), 0.1] as Vec3, size: weekend(d) ? 0.13 : 0.09, color: (weekend(d) ? 'orange' : 'blue') as Color, tags: [weekend(d) ? 'weekend' : 'roboczy'], info: `dzień ${d}: reszta ${fmtSigned(rnd(v), 0)}` })) },
        { kind: 'labels', id: 'rz-legenda', items: [
          { key: 'a', pos: [SMALL_X[0] + 0.15, SMALL_Y[1] - 0.15, 0.2], text: '● sobota i niedziela', style: 'value', color: 'orange', anchor: 'left' },
          { key: 'b', pos: [SMALL_X[0] + 0.15, SMALL_Y[1] - 0.65, 0.2], text: '● dni robocze', style: 'value', color: 'blue', anchor: 'left' },
        ] },
      ],
      caption: `Reszty modelu „${RH_LABEL[kind]}”.`,
    };
  },
  readouts: (s, env) => {
    const kind = (env.params.rytm as RhythmKind) ?? 'roznica', d = s.daily, last = HIST_DAYS - WEEK;
    return [
      { label: 'sobota − poniedziałek, tydzień 0', text: `${fmtSessions(d[SAT] - d[0])} sesji` },
      { label: `sobota − poniedziałek, tydzień ${HIST_WEEKS - 1}`, text: `${fmtSessions(d[last + SAT] - d[last])} sesji` },
      { label: `prognoza soboty tygodnia ${HIST_WEEKS}`, text: `${fmtSessions(s.fits[kind].forecast[SAT])} sesji`, value: s.fits[kind].forecast[SAT], tag: 'prognoza', strong: true },
      { label: 'prawdziwa średnia tej soboty', text: `${fmtSessions(s.truthSat)} sesji`, value: s.truthSat },
    ];
  },
};

// Kotwice bez losowania (wartości oczekiwane przy sumie mnożników serwerów = liczba serwerów).
const C = DEFAULT_SERVER_LOAD, expDay = (d: number): number => SERVERS * (C.baseSessions + C.trendPerDay * d) * RHYTHM[d % WEEK];
const GAP0 = rnd(expDay(SAT) - expDay(0)), GAP20 = rnd(expDay(HIST_DAYS + SAT) - expDay(HIST_DAYS));

export const traps: Trap[] = [
  {
    id: 'suma-pasow', title: 'Pasy dodawane wprost',
    claim: '„Pas na miesiąc to suma pasów tygodni, a pas Stacji to suma pasów serwerów.”',
    body: `Kusi, bo prognozy się sumują. Ale przypadkowe odchylenia części w tym samym okresie idą w różne strony i częściowo się znoszą. Pasy niezależnych części dodaje się jak błędy: pierwiastek z sumy kwadratów. Przy ${SERVERS} serwerach po ${fmtHalf(A_SERVER_HALF)} daje to ${fmtHalf(A_HALF_OF_SUM)}, a nie ${fmtHalf(A_SUM_OF_HALVES)}. Wyjątkiem jest część wspólna, której nic nie znosi: błąd nachylenia prostej jest ten sam we wszystkich tygodniach, dlatego pas miesiąca jest szerszy niż sam pierwiastek z liczby tygodni razy pas tygodnia, ale wciąż węższy niż suma pasów.`,
    watch: `Przełącz pas i naciśnij „Odsłoń przyszłość ${RUNS} razy”: w każdym świecie losujemy nową historię i prawdziwy tydzień 20. Pas sumy obiecuje objąć prawdę w 95 na 100 światów; suma pasów obejmuje ją prawie zawsze, czyli jest za szeroka.`,
    demo: sumDemo,
    fix: { lessonId: '6.6', text: 'Błąd sumy i różnicy' },
  },
  {
    id: 'wiecej-parametrow', title: 'Lepsze dopasowanie to lepsza prognoza',
    claim: '„Model z większą liczbą parametrów lepiej pasuje do historii, więc lepiej prognozuje.”',
    body: `Kusi, bo błąd na [[dane uczące|danych uczących]] spada. Ale dopasowanie do historii to nie prognoza. Wielomian ${POLY_DEG}. stopnia dopasowuje się także do szumu i za końcem danych zakrzywia się w stronę, której nic w historii nie uzasadnia. Prosta z ostatnich ${LAST_FEW} tygodni prawie idealnie trafia w swoje trzy punkty, ale jej nachylenie zależy od dwóch losowych sum. To [[przeuczenie]] z lekcji 9.13.`,
    watch: 'Przełączaj trend i porównuj „błąd na historii” z prognozą tygodnia 23. Potem włącz „Odsłoń przyszłość” i zobacz, która prognoza była bliżej. Zmień ziarno kilka razy: wynik pojedynczego świata bywa szczęśliwy, ale wielomian i krótka prosta częściej rozjeżdżają się z prawdą. Dla prostej przez całą historię „błąd na historii” jest trochę mniejszy niż odchylenie reszt z kroku 4, bo tu dzielimy przez liczbę tygodni, a nie przez (liczba tygodni − 2).',
    demo: trendDemo,
    fix: { lessonId: '14.23', text: 'Ocena prognoz na historii' },
  },
  {
    id: 'stala-roznica', title: 'Rytm jako stała różnica',
    claim: '„Rytm jest stały: sobota to zawsze tyle samo sesji więcej niż poniedziałek.”',
    body: `Kusi, bo tak wygląda tabela z ostatniego miesiąca. Ale tu rytm jest mnożnikowy, więc przy rosnącym ruchu różnica sobota − poniedziałek też rośnie. W świecie Stacji (średnio, bez szumu) wynosi ${fmtInt(GAP0)} sesji w tygodniu 0 i ${fmtInt(GAP20)} w tygodniu ${HIST_WEEKS}. Model „trend + stała różnica” bierze różnicę uśrednioną po historii, więc zaniża weekendy przyszłości. To różnica między rozkładem addytywnym a [[rozkład multiplikatywny|multiplikatywnym]] z lekcji 10.1.`,
    watch: 'Przy „stałej różnicy” reszty weekendów zaczynają poniżej zera i kończą powyżej, a reszty dni roboczych odwrotnie: układają się w wachlarz. Przełącz na mnożnik: reszty leżą równo wokół zera, a prognoza soboty zbliża się do prawdziwej średniej.',
    demo: rhythmDemo,
    fix: { lessonId: '10.1', text: 'Składniki szeregu' },
  },
];
