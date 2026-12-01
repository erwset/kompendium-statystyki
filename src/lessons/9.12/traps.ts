/**
 * Pułapki 9.12: (1) garbek z zygzaka szumu przy wąskim oknie, (2) lokalna średnia na brzegu Tunelu.
 * Te same próbki co w krokach (STREAM_DATA); „nowe próbki” = przycisk „Nowe ziarno” pod sceną.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, DemoAction, Readout, Trap } from '../../engine/types';
import {
  BUMP, EDGE_OFFLINE, GRID, N, OFFLINE_RUNS, REPEATS, SPAN_EDGE, SPAN_NARROW, STREAM_DATA, STREAM_REPEAT, TRUTH_EDGE, WIGGLE_OFFLINE, X_ASK, X_MAX, ZONE_HI, ZONE_LO,
  drawTunnel, loessCurve, truthAt, windowCount, type Tunnel,
} from './model';
import { plotScene } from './scene';

const f1 = (v: number): string => fmtFixed(v, 1);

// ───────────── pułapka 1: garbek przy 40 m ─────────────

interface Narrow { data: Tunnel }
/** Odchylenie krzywej od prawdy poza strefą garbu: średnie i największe (z miejscem). */
function wiggle(curve: ArrayLike<number>): { mean: number; max: number; at: number } {
  let sum = 0, cnt = 0, max = -1, at = 0;
  for (const g of GRID) {
    if (g >= ZONE_LO && g <= ZONE_HI) continue;
    const dev = Math.abs(curve[g] - truthAt(g));
    sum += dev; cnt++;
    if (dev > max) { max = dev; at = g; }
  }
  return { mean: sum / cnt, max, at };
}

const t1Demo: Demo<Narrow> = {
  params: [{ id: 'prawda', label: 'pokaż prawdę (tylko w symulacji)', kind: 'toggle', default: false }],
  init: (env) => ({ data: drawTunnel(env.rng(STREAM_DATA)) }),
  view: (d, env) => plotScene({ data: d.data, loess: { values: loessCurve(d.data, SPAN_NARROW) }, truth: env.params.prawda === true ? BUMP : null,
    caption: `Pomarańczowa krzywa: lokalna regresja o szerokości ${fmtFixed(SPAN_NARROW, 2)}.${env.params.prawda === true ? ' Przerywana kreska: prawda (tylko w symulacji).' : ''}` }),
  readouts: (d): Readout[] => {
    const c = loessCurve(d.data, SPAN_NARROW), w = wiggle(c);
    return [
      { label: `krzywa przy ${X_ASK} m`, text: `${f1(c[130])} ms`, value: c[130], tag: 'krzywa', strong: true },
      { label: `największe odchylenie od prawdy poza strefą ${fmtInt(ZONE_LO)}–${fmtInt(ZONE_HI)} m (tylko w symulacji)`, text: `${f1(w.max)} ms przy ${fmtInt(w.at)} m`, value: w.max, tag: 'krzywa' },
      { label: `średnie odchylenie od prawdy poza strefą ${fmtInt(ZONE_LO)}–${fmtInt(ZONE_HI)} m (tylko w symulacji)`, text: `${f1(w.mean)} ms`, value: w.mean, tag: 'krzywa' },
    ];
  },
  intro: `Szerokość wygładzania jest ustawiona na ${fmtFixed(SPAN_NARROW, 2)}. Naciśnij kilka razy „Nowe ziarno” pod sceną (to nowe próbki z Tunelu) i patrz, czy małe garbki zostają na miejscu. Potem włącz „pokaż prawdę”.`,
};

// ───────────── pułapka 2: brzeg Tunelu ─────────────

interface Repeat { runs: number; degree0: Float64Array; degree1: Float64Array }
interface Edge { data: Tunnel; repeat: Repeat | null }
const CHUNK = 2;

const repeatAction: DemoAction<Edge> = {
  id: 'powtorz', label: `Powtórz ${fmtInt(REPEATS)} razy (nowe próbki)`,
  progress: (s) => (s.repeat ? s.repeat.runs / REPEATS : 0),
  *run(s, env) {
    const r = env.rng(STREAM_REPEAT), sum0 = new Float64Array(GRID.length), sum1 = new Float64Array(GRID.length);
    const snapshot = (runs: number): Edge => ({ ...s, repeat: { runs, degree0: sum0.map((v) => v / runs), degree1: sum1.map((v) => v / runs) } });
    for (let i = 0; i < REPEATS; i++) {
      const data = drawTunnel(r.fork()), c0 = loessCurve(data, SPAN_EDGE, 0), c1 = loessCurve(data, SPAN_EDGE, 1);
      for (let g = 0; g < GRID.length; g++) { sum0[g] += c0[g]; sum1[g] += c1[g]; }
      if ((i + 1) % CHUNK === 0 && i + 1 < REPEATS) yield snapshot(i + 1);
    }
    return snapshot(REPEATS);
  },
};

const t2Demo: Demo<Edge> = {
  params: [],
  init: (env) => ({ data: drawTunnel(env.rng(STREAM_DATA)), repeat: null }),
  view: (s) => {
    const rep = s.repeat, v0 = rep ? rep.degree0 : loessCurve(s.data, SPAN_EDGE, 0), v1 = rep ? rep.degree1 : loessCurve(s.data, SPAN_EDGE, 1);
    return plotScene({ data: s.data, loess: { values: v1 }, loess2: { values: v0, color: 'orangeSoft' }, truth: BUMP,
      caption: `${rep ? `Średnie krzywe z ${fmtInt(rep.runs)} nowych losowań` : 'Krzywe z jednych próbek'}: pomarańczowa to lokalna prosta, blada pomarańczowa to lokalna średnia; przerywana kreska to prawda (tylko w symulacji).` });
  },
  readouts: (s): Readout[] => {
    const c0 = loessCurve(s.data, SPAN_EDGE, 0), c1 = loessCurve(s.data, SPAN_EDGE, 1), rep = s.repeat;
    const out: Readout[] = [
      { label: `lokalna średnia przy ${fmtInt(X_MAX)} m (te próbki)`, text: `${f1(c0[X_MAX])} ms`, value: c0[X_MAX], tag: 'krzywa' },
      { label: `lokalna prosta przy ${fmtInt(X_MAX)} m (te próbki)`, text: `${f1(c1[X_MAX])} ms`, value: c1[X_MAX], tag: 'krzywa' },
    ];
    if (rep) out.push(
      { label: `lokalna średnia przy ${fmtInt(X_MAX)} m, średnio z ${fmtInt(rep.runs)} losowań`, text: `${fmtFixed(rep.degree0[X_MAX], 1)} ms`, value: rep.degree0[X_MAX], tag: 'krzywa', strong: true },
      { label: `lokalna prosta przy ${fmtInt(X_MAX)} m, średnio z ${fmtInt(rep.runs)} losowań`, text: `${fmtFixed(rep.degree1[X_MAX], 1)} ms`, value: rep.degree1[X_MAX], tag: 'krzywa', strong: true });
    out.push({ label: `prawda przy ${fmtInt(X_MAX)} m (tylko w symulacji)`, text: `${f1(TRUTH_EDGE)} ms`, value: TRUTH_EDGE });
    return out;
  },
  actions: [repeatAction],
  intro: `Szerokość ${fmtFixed(SPAN_EDGE, 2)}. Jedne próbki nie rozstrzygną, kto jest bliżej prawdy przy ${fmtInt(X_MAX)} m, bo obie krzywe się chwieją. Naciśnij „Powtórz ${fmtInt(REPEATS)} razy” i porównaj średnie.`,
};

export const traps: Trap[] = [
  {
    id: '9.12-t1', title: 'Dodatkowe garbki',
    claim: `„Krzywa ma garbki nie tylko przy ${X_ASK} m, więc tam też trzeba szukać problemu.”`,
    body: `Kusi, bo krzywa wygląda jak pomiar. Ale przy wąskim oknie (${fmtFixed(SPAN_NARROW, 2)} × ${fmtInt(N)} = ${fmtInt(windowCount(SPAN_NARROW, N))} próbek) krzywa podąża za szumem. W ${fmtInt(OFFLINE_RUNS.span)} losowaniach poza garbem mijała prawdę średnio o ${fmtNum(WIGGLE_OFFLINE.narrow.mean, 1)} ms, a w najgorszym miejscu każdego losowania średnio o ${fmtNum(WIGGLE_OFFLINE.narrow.max, 1)} ms, i te garbki lądowały w losowych miejscach, za każdym razem innych. Duży garb przy ${X_ASK} m przeżywa, bo jest w danych, a nie w szumie. Kształt potwierdzamy na nowych danych albo walidacją (lekcja 9.13; o fałszywych odkryciach z wyboru najładniejszej krzywej po fakcie jest lekcja 7.9, ogród ścieżek), a nie najbardziej szczegółową krzywą.`,
    watch: `Naciśnij „Nowe ziarno” kilka razy: duży garb przy ${X_ASK} m zostaje, a małe garbki skaczą po całym Tunelu. Włącz „pokaż prawdę”: prawdziwa krzywa nie ma żadnego z nich.`,
    demo: t1Demo,
    fix: { lessonId: '9.13', text: 'Przeuczenie i walidacja krzyżowa' },
  },
  {
    id: '9.12-t2', title: 'Średnia krocząca wystarczy',
    claim: '„Średnia krocząca z lekcji 1.16 wystarczy, po co lokalna prosta.”',
    body: `Kusi, bo to prostsze. Ale przy końcu Tunelu okno ma sąsiadów tylko z jednej strony, a tło rośnie. Lokalna średnia (stopień 0, jak [[średnia krocząca]]) bierze próbki z lewej, niższe od tego, co dzieje się na samym końcu, więc zostaje w tyle. Lokalna prosta zna nachylenie i odrabia tę stratę. Przy szerokości ${fmtFixed(SPAN_EDGE, 2)} i ${fmtInt(X_MAX)} m w ${fmtCountCase(OFFLINE_RUNS.edge, 'losowaniu', 'losowaniach')} lokalna średnia dawała średnio ${fmtNum(EDGE_OFFLINE.degree0, 1)} ms, lokalna prosta ${fmtNum(EDGE_OFFLINE.degree1, 1)} ms, a prawda to ${f1(TRUTH_EDGE)} ms.`,
    watch: `Jedne próbki nie rozstrzygają sporu, bo obie krzywe chwieją się od próbek do próbek: lokalna średnia o ok. ${fmtNum(EDGE_OFFLINE.sd0, 1)} ms, lokalna prosta o ok. ${fmtNum(EDGE_OFFLINE.sd1, 1)} ms. Naciśnij „Powtórz ${fmtInt(REPEATS)} razy”: średnia lokalnej średniej zostaje poniżej prawdy przy końcu Tunelu, średnia lokalnej prostej jest bliżej.`,
    demo: t2Demo,
    fix: { lessonId: '10.3', text: 'Wygładzanie i opóźnienie' },
  },
];
