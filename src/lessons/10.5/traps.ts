import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, Env, Readout, Trap, Vec3 } from '../../engine/types';
import { mean } from '../../stats/describe';
import { WEEKLY_PATTERN } from '../../world';
import {
  BAND_FORECASTS, DEFAULT_WORLD, DEPLOY_DAY, ETS_F, GEN, HISTORY, HORIZON, MEAN_F, POST, SHORT_WINDOW, SHORT_WINDOW_SHIFT, SNAIVE_F,
  STREAM_ACTION, WORLDS, addWorlds, emptyWorlds, summaryOf, type WorldsResult,
} from './model';
import { CAM_SMALL as CAM, REGION_SMALL as REGION_FULL, WEEKDAY_SHORT, Y_RANGE, chartActors, chartMap, fmt2, fmtDiff } from './scene';

const N = DEPLOY_DAY, H = HORIZON;

// ───────────────────────── pułapka 1: dzień w pasie ─────────────────────────

type M1 = 'snaive' | 'ets';
interface T1 { m: M1; show: boolean; worlds: WorldsResult | null }
const diffs = (m: M1): number[] => POST.map((v, i) => v - BAND_FORECASTS[m].mean[i]);
const HALF_W2 = SNAIVE_F.upper[7] - SNAIVE_F.mean[7];

const trap1Demo: Demo<T1> = {
  params: [
    { id: 'metoda', label: 'Pas prognozy', kind: 'choice', default: 'snaive', options: [{ value: 'snaive', label: 'naiwna sezonowa' }, { value: 'ets', label: 'wygładzanie z rytmem' }] },
    { id: 'roznice', label: 'Pokaż różnice obserwacja − prognoza', kind: 'toggle', default: false },
  ],
  init: (env: Env) => ({ m: env.params.metoda === 'ets' ? 'ets' : 'snaive', show: env.params.roznice === true, worlds: null }),
  view: (d) => {
    const f = BAND_FORECASTS[d.m];
    const actors = chartActors({
      history: HISTORY, horizon: H, forecast: f, post: POST, outside: summaryOf(d.m, false).outside, yRange: Y_RANGE, region: REGION_FULL,
      legend: { forecast: d.m === 'ets' ? 'wygładzanie z rytmem' : 'prognoza naiwna sezonowa', band: 'pas 95%' },
    });
    if (d.show) {
      const { xOf, yOf } = chartMap(N, H, Y_RANGE, REGION_FULL);
      actors.push(
        { kind: 'lines', id: 'roznice', series: POST.map((v, i) => ({ key: `r${i}`, points: [[xOf(N + i), yOf(f.mean[i]), 0.16], [xOf(N + i), yOf(v), 0.16]] as Vec3[], color: 'orange' as const, width: 2, tags: ['po'] })) },
        { kind: 'labels', id: 'srednia-roznica', items: [{ key: 'r', pos: [xOf(N + H - 1), yOf(16.9), 0.2], text: `średnia różnica ${fmtDiff(mean(diffs(d.m)))} ms`, style: 'value', color: 'orange', anchor: 'right' }] },
      );
    }
    return { camera: CAM, actors, caption: d.show ? 'Pomarańczowe kreski: od prognozy do obserwacji.' : 'Pomarańczowe kropki: dni po wdrożeniu; z obwódką: poza pasem.' };
  },
  readouts: (d) => {
    const ds = diffs(d.m), out: Readout[] = [
      { label: 'dni poniżej prognozy', text: `${fmtInt(ds.filter((x) => x < 0).length)} z ${fmtInt(H)}`, value: ds.filter((x) => x < 0).length, tag: 'po' },
      { label: 'dni poza pasem', text: `${fmtInt(summaryOf(d.m, false).below + summaryOf(d.m, false).above)} z ${fmtInt(H)}`, value: summaryOf(d.m, false).below + summaryOf(d.m, false).above, tag: 'poza' },
      { label: 'średnia różnica', text: `${fmtDiff(mean(ds))} ms`, value: mean(ds), tag: 'po', strong: true },
    ];
    if (d.worlds) out.push({ label: 'światy bez wdrożenia: wszystkie różnice po jednej stronie', text: `${fmtPct(d.worlds.sameSide / d.worlds.worlds, 1)} z ${fmtInt(d.worlds.worlds)}`, value: d.worlds.sameSide / d.worlds.worlds, strong: true });
    return out;
  },
  actions: [{
    id: 'swiaty-znak', label: `${fmtInt(WORLDS)} światów bez wdrożenia`,
    *run(d, env) {
      const rng = env.rng(STREAM_ACTION), cfg = { ...DEFAULT_WORLD, method: d.m };
      let w = emptyWorlds(H);
      while (w.worlds < WORLDS) {
        w = addWorlds(w, rng, cfg, 100);
        if (w.worlds < WORLDS) yield { ...d, worlds: w };
      }
      return { ...d, worlds: w };
    },
    progress: (d) => (d.worlds ? d.worlds.worlds / WORLDS : 0),
  }],
};

const SN1 = summaryOf('snaive', false);
const trap1: Trap = {
  id: 'dzien-w-pasie',
  title: 'Dzień w pasie to nie brak efektu',
  claim: `„Wtorek po wdrożeniu (${fmtFixed(POST[1], 1)} ms) jest w pasie, więc build nic nie zmienił.”`,
  body: `Kusi, bo pas wygląda jak „normalny zakres”. Ale pas jest zrobiony na **pojedynczy dzień** i musi pomieścić cały dzienny szum. Efekt buildu w generatorze to ${fmtFixed(Math.abs(GEN.effect), 1)} ms, a połowa szerokości pasa naiwnego sezonowego w drugim tygodniu to ${fmt2(HALF_W2)} ms — dzień z efektem łatwo zostaje w pasie (tu w pasie jest ${fmtInt(H - SN1.below - SN1.above)} z ${fmtInt(H)} dni).

O efekcie mówi kierunek wszystkich dni naraz: wszystkie różnice obserwacja − prognoza są ujemne, średnio ${fmtDiff(SN1.meanDiff)} ms. W świecie bez zmiany wszystkie ${fmtInt(H)} różnic po jednej stronie zdarzają się rzadko, choć częściej niż przy dniach niezależnych (${fmtPct(2 * 0.5 ** H, 2)}): dni dzielą jedną prognozę, więc błąd prognozy przesuwa je razem. Akcja w pokazie policzy, jak często.

Wniosek: pas służy do sprawdzania pojedynczego dnia (anomalia, lekcja 10.6); do oceny efektu — średnia różnica z przedziałem (lekcja 11.7).`,
  watch: 'Włącz „Pokaż różnice obserwacja − prognoza”: każda kreska idzie w dół. Potem uruchom akcję i zobacz, w ilu światach bez wdrożenia wszystkie różnice mają ten sam znak. Porównaj oba pasy.',
  demo: trap1Demo,
  fix: { lessonId: '11.7', text: 'efekt z przedziałem w przerwanym szeregu' },
};

// ───────────────────────── pułapka 2: prognoza bez rytmu ─────────────────────────

type M2 = 'mean' | 'ets';
interface T2 { m: M2; short: boolean }
const windowOf = (short: boolean): number[] => (short ? [...SHORT_WINDOW] : POST.map((_, i) => i));
const fcOf = (m: M2): ArrayLike<number> => (m === 'ets' ? ETS_F.mean : MEAN_F.mean);
const diffIn = (m: M2, short: boolean): number => mean(windowOf(short).map((i) => POST[i] - fcOf(m)[i]));
const shiftIn = (short: boolean): number => mean(windowOf(short).map((i) => ETS_F.mean[i])) - MEAN_F.mean[0];

const trap2Demo: Demo<T2> = {
  params: [
    { id: 'prognoza', label: 'Prognoza', kind: 'choice', default: 'mean', options: [{ value: 'mean', label: 'średnią (bez rytmu)' }, { value: 'ets', label: 'wygładzanie z rytmem' }] },
    { id: 'krotkie', label: 'Analiza po 4 dniach (czw–nd)', kind: 'toggle', default: false },
  ],
  init: (env: Env) => ({ m: env.params.prognoza === 'ets' ? 'ets' : 'mean', short: env.params.krotkie === true }),
  view: (d) => {
    const win = windowOf(d.short), mask = POST.map((_, i) => win.includes(i));
    const actors: ActorSpec[] = chartActors({
      history: HISTORY, horizon: H, forecast: { mean: fcOf(d.m) }, post: POST, postMask: mask, yRange: Y_RANGE, region: REGION_FULL,
      legend: { forecast: d.m === 'ets' ? 'wygładzanie z rytmem' : 'prognoza średnią' },
    });
    if (d.short) {
      const { dx, xOf } = chartMap(N, H, Y_RANGE, REGION_FULL);
      const a = xOf(N + win[0]) - dx / 2, b = xOf(N + win[win.length - 1]) + dx / 2;
      actors.push({ kind: 'plane', id: 'okno', center: [(a + b) / 2, (REGION_FULL[0] + REGION_FULL[1]) / 2, -0.04], size: [b - a, REGION_FULL[1] - REGION_FULL[0]], normal: 'z', color: 'orangeSoft', opacity: 0.25, tags: ['po'] });
    }
    return { camera: CAM, actors, caption: d.short ? 'Okno po: tylko czwartek–niedziela pierwszego tygodnia.' : 'Okno po: pełne dwa tygodnie.' };
  },
  readouts: (d) => [
    { label: 'średnia różnica w oknie', text: `${fmtDiff(diffIn(d.m, d.short))} ms`, value: diffIn(d.m, d.short), tag: 'po', strong: true },
    { label: 'prognoza z rytmem − prognoza średnią (średnio w oknie)', text: `${fmtDiff(shiftIn(d.short))} ms`, value: shiftIn(d.short) },
  ],
};

const winDays = fmtFixed(SHORT_WINDOW.length, 0);
const winPattern = SHORT_WINDOW.map((i) => WEEKLY_PATTERN[(N + i) % 7]);
const trap2: Trap = {
  id: 'prognoza-bez-rytmu',
  title: 'Prognoza bez rytmu przy niepełnym tygodniu',
  claim: '„Prognoza z modelu bez rytmu wystarczy — i tak patrzę na średnią różnicę.”',
  body: `Kusi, bo średnia z pełnego tygodnia znosi rytm. Ale gdy okno „po” nie ma pełnych tygodni (np. wdrożenie w czwartek, analiza w niedzielę), prognoza bez rytmu porównuje weekend z przeciętnym dniem.

Rytm świata Stacji w dniach ${SHORT_WINDOW.map((i) => WEEKDAY_SHORT[(N + i) % 7]).join(', ')}: ${winPattern.map((v) => fmtDiff(v)).join('; ')} ms; średnio (${winPattern.map((v) => fmtFixed(v, 1)).join(' + ')}) / ${winDays} = ${fmtFixed(SHORT_WINDOW_SHIFT, 2)} ms. O tyle prognoza średnią jest za nisko w tym oknie, więc efekt wychodzi pozornie mniejszy. W danych lekcji (okno dni ${fmtInt(N + SHORT_WINDOW[0])}–${fmtInt(N + SHORT_WINDOW[SHORT_WINDOW.length - 1])}): prognoza średnią daje ${fmtDiff(diffIn('mean', true))} ms, prognoza z rytmem ${fmtDiff(diffIn('ets', true))} ms. Prognoza z rytmem leży w tym oknie średnio o ${fmt2(Math.abs(shiftIn(true)))} ms ${shiftIn(true) >= 0 ? 'wyżej' : 'niżej'} niż prognoza średnią. Przy pełnych dwóch tygodniach obie prognozy dają podobnie: ${fmtDiff(diffIn('mean', false))} i ${fmtDiff(diffIn('ets', false))} ms.

Wniosek: prognoza musi znać rytm albo okno musi mieć pełne tygodnie (lekcja 10.8).`,
  watch: 'Przy prognozie średnią włącz „Analiza po 4 dniach (czw–nd)” i patrz na średnią różnicę. Potem przełącz na wygładzanie z rytmem.',
  demo: trap2Demo,
  fix: { lessonId: '10.8', text: 'pełne tygodnie w oknie porównania' },
};

export const traps: Trap[] = [trap1, trap2];
