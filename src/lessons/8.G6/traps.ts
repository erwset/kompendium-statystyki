/**
 * Lekcja 8.G6 — pułapki: (1) wskazany dzień bez zmiany, (2) incydent z powrotem.
 * Szeregi z ziarna (świat Stacji, ten sam szum przy obu położeniach przełącznika); akcje liczą 1 000 szeregów porcjami.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Env, Readout, Trap } from '../../engine/types';
import { median } from '../../stats/describe';
import { ACTION_CHUNK, ACTION_WORLDS, ALPHA, DIGITS_P, WORLD, dateRange, emptySummary, mergeSummary, numbersOf, runWorlds, worldSeries, type WorldSettings, type WorldsSummary } from './model';
import { demoScene } from './scene';

const WORLDS = ACTION_WORLDS;
const CHUNK = ACTION_CHUNK;
const STREAM_TRAP1 = 21;
const STREAM_TRAP2 = 22;
/** Pułapka 2: dni 15–24 wolniejsze o 1 ms, potem powrót. */
export const INCIDENT_FIRST = 15;
export const INCIDENT_LAST = 24;
export const INCIDENT_SIZE = 1;
/** Rozrzut wskazanego dnia: od tego kwantyla do (1 − kwantyl). */
const SPREAD_Q = 0.1;

interface TrapState {
  s: WorldSettings;
  xs: number[];
  worlds: WorldsSummary | null;
}

const rate = (k: number, w: WorldsSummary): number => k / Math.max(1, w.worlds);

function trapDemo(o: { stream: number; toggle: { id: string; label: string; help: string; default: boolean }; settings(on: boolean): WorldSettings; intro: string; caption(on: boolean): string; truth(on: boolean): number | null; extra(w: WorldsSummary): Readout[] }): Demo<TrapState> {
  return {
    intro: o.intro,
    params: [{ id: o.toggle.id, label: o.toggle.label, kind: 'toggle', default: o.toggle.default, help: o.toggle.help }],
    init: (env: Env) => {
      const s = o.settings(env.params[o.toggle.id] === true);
      return { s, xs: worldSeries(s, env.rng(o.stream)), worlds: null };
    },
    view: (st, env) => {
      const on = env.params[o.toggle.id] === true;
      return demoScene(st.xs, { area: SCENE_AREA.pulapki, counts: st.worlds?.counts ?? null, truth: o.truth(on), caption: o.caption(on) });
    },
    readouts: (st) => {
      const nb = numbersOf(st.xs);
      const out: Readout[] = [
        { label: 'dzień wskazany przez Pettitta', text: fmtInt(nb.pettDay), value: nb.pettDay, strong: true },
        { label: 'p Pettitta', text: fmtFixed(nb.pPett, DIGITS_P), value: nb.pPett, strong: true },
        { label: 'p CUSUM (rozkład graniczny)', text: fmtFixed(nb.pKolm, DIGITS_P), value: nb.pKolm },
      ];
      if (st.worlds) {
        const w = st.worlds;
        out.push({ label: `${fmtInt(w.worlds)} szeregów: alarm Pettitta (p < ${fmtNum(ALPHA)})`, text: fmtPct(rate(w.alarmsPett, w), 1), value: rate(w.alarmsPett, w) });
        out.push({ label: 'alarm CUSUM', text: fmtPct(rate(w.alarmsCusum, w), 1), value: rate(w.alarmsCusum, w) });
        out.push(...o.extra(w));
      }
      return out;
    },
    actions: [
      {
        id: 'szeregi',
        label: `${fmtInt(WORLDS)} szeregów`,
        run: function* (st, env) {
          const rng = env.rng(o.stream + 100);
          let sum = emptySummary(st.s.n);
          while (sum.worlds < WORLDS) {
            sum = mergeSummary(sum, runWorlds(st.s, rng, CHUNK));
            if (sum.worlds < WORLDS) yield { ...st, worlds: sum };
          }
          return { ...st, worlds: sum };
        },
        progress: (st) => (st.worlds ? st.worlds.worlds / WORLDS : 0),
      },
    ],
  };
}

const noChange = trapDemo({
  stream: STREAM_TRAP1,
  toggle: { id: 'bez', label: 'szereg bez zmiany', help: 'Ten sam szum dni, ale bez skoku poziomu.', default: true },
  settings: (on) => ({ ...WORLD, step: on ? 0 : WORLD.step }),
  intro: `Szereg ${fmtInt(WORLD.n)} dni z tym samym szumem co świat lekcji; przełącznik zabiera skok. Akcja „${fmtInt(WORLDS)} szeregów” liczy, jak często test alarmuje przy bieżącym ustawieniu.`,
  caption: (on) => (on ? 'Szereg bez żadnej zmiany — a suma skumulowana i tak ma wierzchołek.' : 'Ten sam szum ze skokiem poziomu.'),
  truth: (on) => (on ? null : WORLD.lastBefore),
  extra: (w) => [{ label: 'mediana p Pettitta', text: fmtFixed(median(w.pValues), 2), value: median(w.pValues) }],
});

const incident = trapDemo({
  stream: STREAM_TRAP2,
  toggle: { id: 'powrot', label: 'incydent z powrotem', help: `Dni ${fmtInt(INCIDENT_FIRST)}–${fmtInt(INCIDENT_LAST)} wolniejsze, potem powrót; wyłączony — skok na stałe od tego samego dnia.`, default: true },
  settings: (on) => ({ ...WORLD, lastBefore: INCIDENT_FIRST - 1, step: INCIDENT_SIZE, secondAfter: on ? INCIDENT_LAST : null, secondStep: on ? -INCIDENT_SIZE : 0 }),
  intro: `Dni ${fmtInt(INCIDENT_FIRST)}–${fmtInt(INCIDENT_LAST)} są wolniejsze o ${fmtNum(INCIDENT_SIZE)} ms, potem poziom wraca. Akcja „${fmtInt(WORLDS)} szeregów” pokazuje, jak często test alarmuje i gdzie wskazuje dzień; wyłącz przełącznik, żeby porównać ze skokiem na stałe.`,
  caption: (on) => (on ? 'Gorszy okres w środku: daszek w górę i zaraz w dół.' : 'Ten sam początek zmiany, ale bez powrotu.'),
  truth: () => INCIDENT_FIRST - 1,
  extra: (w) => {
    const r = dateRange(w.counts, 1 - 2 * SPREAD_Q);
    return [{ label: `wskazany dzień: od ${fmtPct(SPREAD_Q)} do ${fmtPct(1 - SPREAD_Q)} szeregów`, text: `${fmtInt(r.lo)}–${fmtInt(r.hi)}` }];
  },
});

export const traps: Trap[] = [
  {
    id: 'dzien-bez-zmiany',
    title: 'Wskazany dzień to jeszcze nie zmiana',
    claim: '„Algorytm wskazał konkretny dzień — tego dnia coś się stało.”',
    body: `Suma skumulowana ma wierzchołek zawsze, bo wychodzi z zera i do niego wraca, a Pettitt zawsze wybiera podział z największym |U|. Oba testy wskażą jakiś dzień w każdym szeregu, także bez żadnej zmiany. O tym, czy zmiana była, mówi dopiero wartość p: w szeregach bez zmiany zwykle jest duża, a alarm (p < ${fmtNum(ALPHA)}) pada rzadko. Dzień bez p nic nie znaczy.`,
    watch: `Przy włączonym „szeregu bez zmiany” wierzchołek i wskazany dzień są, ale p jest zwykle duże. Uruchom „${fmtInt(WORLDS)} szeregów”: alarmów jest mniej niż ${fmtPct(ALPHA)}, a mediana p daleko od progu. Wyłącz przełącznik — ten sam szum ze skokiem daje małe p.`,
    demo: noChange,
    fix: { lessonId: '7.2', text: 'wartość p — czym jest, a czym nie' },
  },
  {
    id: 'incydent-z-powrotem',
    title: 'Gorszy tydzień w środku to nie punkt zmiany',
    claim: '„Gorszy tydzień w środku — test wskaże jego początek.”',
    body: 'Test szuka jednego przeskoku poziomu na stałe. Okres gorszy z powrotem daje daszek w dwie strony: suma rośnie w czasie incydentu i zaraz spada, a reszta szeregu ciągnie średnią. Przewagi częściowo się znoszą, więc test często nie alarmuje, a wskazany dzień ląduje raz na początku, raz na końcu incydentu. Do takich zdarzeń służy wykrywanie anomalii i metody wielu punktów zmiany.',
    watch: `Uruchom „${fmtInt(WORLDS)} szeregów” przy włączonym „incydencie z powrotem”: alarm pada w mniej niż połowie szeregów, a wskazany dzień rozrzuca się od okolic początku do końca incydentu. Wyłącz przełącznik (skok na stałe od tego samego dnia) i powtórz — alarmów jest dużo więcej, a dzień trafia blisko prawdziwego.`,
    demo: incident,
    fix: { lessonId: '10.7', text: 'wykrywanie punktu zmiany (wiele zmian)' },
  },
];
