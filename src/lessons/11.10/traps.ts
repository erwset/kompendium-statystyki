import { fmtCount, fmtFixed, fmtInt, fmtList, fmtSigned } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import { ARENA, ARENA_T0, ARENA_TREND, ARENA_TRUTH, CACHE_FX, CACHE_ONLY, EFFECT, EV_NONE, S, T0, W_MAX, W_MIN, W_QUICK, W_REPORT, WEEK, Y, addEvents, derhythm, jumpWith, meanFit, rdFit, rnd, type Events } from './model';
import { F_TRAP, LOOK0, STEP_DOMAIN, chartScene, domainOf, type ChartData } from './scene';

const f2 = (x: number): string => fmtFixed(x, 2), f3 = (x: number): string => fmtFixed(x, 3);
const WEEKDAY_SHORT = ['pn', 'wt', 'śr', 'cz', 'pt', 'sob', 'nd'] as const;
const WEEKDAY_FULL = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'] as const;
const fullNames = (from: number, to: number): string => fmtList(Array.from({ length: to - from }, (_, i) => WEEKDAY_FULL[(from + i) % 7]));
const dayNames = (from: number, to: number): string => Array.from({ length: to - from }, (_, i) => WEEKDAY_SHORT[(from + i) % 7]).join(', ');

// ── pułapka 1: „im bliżej progu, tym czyściej” ──
interface CacheState { ev: Events; w: number; y: number[] }
const DEV_DAYS = [0, 1, 2, 3].map((k) => T0 + k);
const deviations = (y: readonly number[]): number[] => { const pre = rdFit(y, W_REPORT).pre; return DEV_DAYS.map((t) => y[t] - (pre.at + pre.slope * (t - T0))); };
const J3 = { base: S(W_QUICK).jump, cache: jumpWith(CACHE_ONLY, W_QUICK) }, J28 = { base: S(W_REPORT).jump, cache: jumpWith(CACHE_ONLY, W_REPORT) };
const DEV_OFF = deviations(Y), DEV_ON = deviations(addEvents(Y, CACHE_ONLY));
const devText = (d: number[]): string => d.map((v, i) => `dzień ${DEV_DAYS[i]}: ${fmtSigned(v, 2)}`).join(', ');
const cacheDemo: Demo<CacheState> = {
  params: [
    { id: 'cache', label: 'przebudowa pamięci podręcznej', kind: 'toggle', default: false },
    { id: 'okno', label: 'szerokość okna', kind: 'slider', default: W_QUICK, min: W_MIN, max: W_MAX, step: 1, format: (v) => `${fmtInt(v)} dni` },
  ],
  init: (env) => {
    const ev: Events = env.params.cache === true ? CACHE_ONLY : EV_NONE;
    return { ev, w: Math.max(W_MIN, Math.min(W_MAX, Math.round(Number(env.params.okno ?? W_QUICK)))), y: addEvents(Y, ev) };
  },
  view: (s) => {
    const d: ChartData = { y: s.y, t0: T0, domain: STEP_DOMAIN, axis: 'czas ładowania [s]', unit: 's', digits: 2, threshold: 'nowa kompresja', panel: null, sim: null, weekends: false };
    return chartScene(F_TRAP, d, { ...LOOK0, w: s.w, win: 1, lines: 1, jump: 1, dim: 1 }, {
      caption: s.ev.cache ? `Dni ${T0} i ${T0 + 1} są wyższe o przebudowę pamięci podręcznej. Proste liczone w oknie ${fmtInt(s.w)} dni.` : `Szereg bez przebudowy pamięci. Proste liczone w oknie ${fmtInt(s.w)} dni.`,
    });
  },
  readouts: (s) => {
    const out: Readout[] = [
      // te same liczby co w krokach i w treści pułapki (skok z pokazanych wartości prostych)
      { label: `skok z okna ${W_QUICK} dni`, text: `${fmtSigned(jumpWith(s.ev, W_QUICK), 2)} s`, value: jumpWith(s.ev, W_QUICK), strong: true },
      { label: `skok z okna ${W_REPORT} dni`, text: `${fmtSigned(jumpWith(s.ev, W_REPORT), 2)} s`, value: jumpWith(s.ev, W_REPORT), strong: true },
      { label: 'prawda: efekt kompresji', text: `${fmtSigned(EFFECT, 2)} s` },
      { label: `odchylenia dni ${T0}–${T0 + 3} od prostej „przed” (okno ${W_REPORT} dni) [s]`, text: deviations(s.y).map((v) => fmtSigned(v, 2)).join('; ') },
    ];
    return out;
  },
};

// ── pułapka 2: „wąskie okno — rytm tygodnia nie ma znaczenia” ──
interface RhythmState { w: number; flat: boolean; y: number[] }
const ARENA_FLAT = derhythm(ARENA);
const R = (y: readonly number[], w: number): ReturnType<typeof meanFit> => meanFit(y, w, ARENA_T0);
const R3 = R(ARENA, 3), R3F = R(ARENA_FLAT, 3), R7 = R(ARENA, 7);
const rhythmDemo: Demo<RhythmState> = {
  params: [
    { id: 'okno', label: 'okno', kind: 'choice', default: String(W_QUICK), options: [{ value: String(W_QUICK), label: `${W_QUICK} dni` }, { value: String(WEEK), label: `${WEEK} dni (pełny tydzień)` }] },
    { id: 'rytm', label: 'odejmij rytm tygodnia', kind: 'toggle', default: false },
  ],
  init: (env) => { const flat = env.params.rytm === true; return { w: env.params.okno === String(WEEK) ? WEEK : W_QUICK, flat, y: flat ? ARENA_FLAT : [...ARENA] }; },
  view: (s) => {
    const d: ChartData = { y: s.y, t0: ARENA_T0, domain: domainOf(ARENA, ARENA_FLAT), axis: 'czas klatki [ms]', unit: 'ms', digits: 2, threshold: 'build 1.6', panel: null, sim: null, weekends: true };
    return chartScene(F_TRAP, d, { ...LOOK0, w: s.w, win: 1, means: 1, dim: 1 }, {
      caption: `Czas klatki Areny z lekcji 11.2, próg w dniu ${ARENA_T0}. Szare pasy to weekendy; okno ${s.w} dni po obu stronach progu${s.flat ? ', po odjęciu rytmu tygodnia' : ''}.`,
    });
  },
  readouts: (s) => {
    const m = R(s.y, s.w);
    return [
      { label: `średnia po − średnia przed, okno ${s.w} dni`, text: `${f3(m.post)} − ${f3(m.pre)} = ${f2(m.diff)} ms`, value: m.diff, strong: true },
      { label: 'prawda: efekt buildu', text: `${fmtSigned(ARENA_TRUTH, 2)} ms (tylko w symulacji)` },
      { label: 'dni przed progiem', text: dayNames(ARENA_T0 - s.w, ARENA_T0) },
      { label: 'dni po progu', text: dayNames(ARENA_T0, ARENA_T0 + s.w) },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'im-blizej', title: 'Im bliżej progu, tym czyściej',
    claim: '„Im bliżej progu, tym czyściej: tuż przy nim trend nie zdąży nic zrobić.”',
    body: `Kusi, bo trend rzeczywiście zdąży zrobić tuż przy progu najmniej. Ale tuż po zmianie bywa stan przejściowy: przebudowa pamięci podręcznej, rozgrzewanie serwerów, [[efekt nowości]]. To [[zjawisko przejściowe]], które mija samo, a wąskie okno nie odróżni go od efektu. W pokazie przebudowa dokłada ${f2(CACHE_FX[0])} s w dniu ${T0} i ${f2(CACHE_FX[1])} s w dniu ${T0 + 1}: skok z okna ${W_QUICK} dni zmienia się z ${f2(J3.base)} na ${f2(J3.cache)} s, a z okna ${W_REPORT} dni z ${f2(J28.base)} na ${f2(J28.cache)} s (prawda: ${f2(EFFECT)} s). Zjawisko trwa ${fmtCount(CACHE_FX.length, 'dzień', 'dni', 'dni')}, więc w wąskim oknie ma największą wagę. Wniosek: sprawdź, czy efekt jest stały w kolejnych dniach, albo pomiń pierwsze dni po progu, decydując o tym z góry.`,
    watch: `Włącz „przebudowa pamięci podręcznej”: skok z okna ${W_QUICK} dni przesuwa się o ok. ${f2(CACHE_FX[0])} s, a z okna ${W_REPORT} dni o ok. ${f2(rnd(J28.cache - J28.base, 2))} s. Pod odczytami są odchylenia dni po progu od prostej „przed”: bez przebudowy ${devText(DEV_OFF)}, z przebudową ${devText(DEV_ON)}. Przebudowa podnosi dzień ${T0} o ${f2(CACHE_FX[0])} s (z ${fmtSigned(DEV_OFF[0], 2)} na ${fmtSigned(DEV_ON[0], 2)}) i dzień ${T0 + 1} o ${f2(CACHE_FX[1])} s (z ${fmtSigned(DEV_OFF[1], 2)} na ${fmtSigned(DEV_ON[1], 2)}); dni ${T0 + 2}–${T0 + 3} się nie zmieniają. Uwaga: nawet bez przebudowy dzień ${T0} leży bliżej prostej „przed” niż dni ${T0 + 1}–${T0 + 3}, bo szum ma pamięć. Kształt kilku pierwszych dni to więc tylko poszlaka; o pominięciu pierwszych dni decyduj z góry.`,
    demo: cacheDemo,
    fix: { lessonId: '11.4', text: 'Efekt nowości i inne zagrożenia porównania przed/po' },
  },
  {
    id: 'rytm-tygodnia', title: 'Wąskie okno — rytm tygodnia nie ma znaczenia',
    claim: `„Przy wąskim oknie rytm tygodnia nie ma znaczenia, ${W_QUICK} dni to za mało na tydzień.”`,
    body: `Kusi, bo ${W_QUICK} dni rzeczywiście nie wypełniają tygodnia. Ale właśnie dlatego rytm wchodzi do wyniku w całości: przy [[rytm tygodniowy|rytmie tygodniowym]] ${W_QUICK} dni przed poniedziałkowym progiem to ${fullNames(ARENA_T0 - W_QUICK, ARENA_T0)}, a ${W_QUICK} dni po nim to ${fullNames(ARENA_T0, ARENA_T0 + W_QUICK)}. Okno porównuje weekend z dniami roboczymi. W szeregu Areny z lekcji 11.2 (próg w dniu ${ARENA_T0}) wychodzi ${f3(R3.post)} − ${f3(R3.pre)} = ${f2(R3.diff)} ms przy prawdzie ${f2(ARENA_TRUTH)} ms. Po odjęciu rytmu różnica to ${f2(R3F.diff)} ms, a przy oknie pełnego tygodnia ${f2(R7.diff)} ms; reszta odchylenia od prawdy to trend tego szeregu (${f2(ARENA_TREND)} ms dziennie × szerokość okna: ${f2(ARENA_TREND * W_QUICK)} ms przy ${W_QUICK} dniach, ${f2(ARENA_TREND * WEEK)} ms przy ${WEEK}) i szum dni. Wniosek: najpierw odejmij rytm albo bierz okna z pełnych tygodni.`,
    watch: `Zostaw okno ${W_QUICK} dni i włącz „odejmij rytm tygodnia”: wynik przesuwa się z ${f2(R3.diff)} do ${f2(R3F.diff)} ms. Potem wybierz okno ${WEEK} dni: dni tygodnia w obu oknach są te same, więc rytm się znosi i wynik to ${f2(R7.diff)} ms.`,
    demo: rhythmDemo,
    fix: { lessonId: '10.8', text: 'Okno porównania i pełne tygodnie' },
  },
];
