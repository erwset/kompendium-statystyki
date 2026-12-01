/**
 * Lekcja 8.I2 — pułapki:
 *   1. różnica kohort ≠ skutek buildu (build bez wpływu, kohorta 1.5 z okresu świąt — więcej przypadkowych graczy),
 *   2. nieistotny log-rank ≠ brak różnicy (dane kroków powielone: krzywe te same, p spada).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct, krotnie } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, Env, LabelItem, Trap } from '../../engine/types';
import {
  ALPHA, BUILD_A, BUILD_B, COPIES, DAY, HOLIDAY, N_COHORT, STREAM_TRAP, S_A, S_B, TRAP_WORLDS, WINDOW_A, WINDOW_B,
  copies, drawGroup, holidayRates, kmAt, lrPair, observeGroup, oeRatios, twoSidedP, type Survival,
} from './model';
import { kmPanel } from './scene';

const CAM = flatCamera(14, 9, [0, 0.3, 0]);
const BAND = { x0: -6.2, x1: 6.4, y0: -3.6, y1: 3.2 };
const STREAM_TRAP_WORLD = STREAM_TRAP + 10;

// ───────────────────────────── pułapka 1: święta ─────────────────────────────

const rateMemo = new Map<number, { plain: number; holiday: number }>();
export function trapRates(env: Env): { plain: number; holiday: number } {
  let r = rateMemo.get(env.seed);
  if (!r) {
    r = holidayRates(env.rng(STREAM_TRAP));
    rateMemo.set(env.seed, r);
  }
  return r;
}
interface HolidayState {
  a: Survival;
  b: Survival;
  on: boolean;
  rate: number;
}
export const holidayDemo: Demo<HolidayState> = {
  params: [{ id: 'swieta', label: `Kohorta ${BUILD_A} z okresu świąt`, kind: 'toggle', default: false }],
  init: (env) => {
    const on = Number(env.params.swieta) === 1;
    const rng = env.rng(STREAM_TRAP_WORLD);
    const ra = drawGroup(rng, N_COHORT);
    const rb = drawGroup(rng, N_COHORT);
    const rates = trapRates(env);
    return { a: observeGroup(ra, WINDOW_A, { mult: on ? HOLIDAY : 1, cross: null }), b: observeGroup(rb, WINDOW_B), on, rate: on ? rates.holiday : rates.plain };
  },
  view: (s) => {
    const panel = kmPanel('p1-km', [{ key: 'kmA', s: s.a, color: 'blue' }, { key: 'kmB', s: s.b, color: 'orange' }], BAND, WINDOW_A, { mark: DAY });
    const labels: LabelItem[] = [
      { key: 'al', pos: [BAND.x0 + 1.5, BAND.y1 + 0.6, 0], text: `log-rank alarmuje w ${fmtPct(s.rate, 1)} z ${fmtInt(TRAP_WORLDS)} światów`, style: 'value', color: 'accent', anchor: 'left' },
    ];
    return { camera: CAM, actors: [...panel.actors, { kind: 'labels', id: 'p1-podpisy', items: labels }], caption: `Build nic nie zmienia. Niebieska — ${BUILD_A}, pomarańczowa — ${BUILD_B}.` };
  },
  readouts: (s) => {
    const z = lrPair(s.a, s.b).z;
    return [
      { label: 'z w tym świecie', text: fmtFixed(z, 2), value: z },
      { label: 'wartość p w tym świecie', text: fmtP(twoSidedP(z)), value: twoSidedP(z) },
      { label: `przetrwanie w dniu ${fmtInt(DAY)}`, text: `${fmtPct(kmAt(s.a, DAY))} i ${fmtPct(kmAt(s.b, DAY))}` },
      { label: `alarmy (p < ${fmtFixed(ALPHA, 2)})`, text: fmtPct(s.rate, 1), value: s.rate, strong: true },
    ];
  },
  intro: `Build nie ma żadnego wpływu. Włącz „Kohorta ${BUILD_A} z okresu świąt”: ryzyko odejścia w tej kohorcie rośnie ${krotnie(HOLIDAY)}, bo dołączyło więcej przypadkowych graczy.`,
};

// ───────────────────────────── pułapka 2: mała próba ─────────────────────────────

interface CopyState {
  k: number;
  a: Survival;
  b: Survival;
}
/** „p = 0,099” albo „p < 0,001” (bez podwójnego znaku). */
export const pText = (p: number): string => (fmtP(p).startsWith('<') ? `p ${fmtP(p)}` : `p = ${fmtP(p)}`);

export const copiesDemo: Demo<CopyState> = {
  params: [{ id: 'k', label: 'Graczy na grupę', kind: 'slider', default: COPIES[0], values: COPIES, format: (v) => fmtInt(v * S_A.times.length) }],
  init: (env) => {
    const k = Number(env.params.k);
    return { k, a: copies(S_A, k), b: copies(S_B, k) };
  },
  view: (s) => {
    const panel = kmPanel('p2-km', [{ key: 'kmA', s: s.a, color: 'blue' }, { key: 'kmB', s: s.b, color: 'orange' }], BAND, 15, { axisTitle: 'dni od pierwszej sesji' });
    const p = twoSidedP(lrPair(s.a, s.b).z);
    const labels: LabelItem[] = [
      { key: 'p', pos: [BAND.x0 + 1.5, BAND.y1 + 0.6, 0], text: `${fmtInt(s.a.times.length)} + ${fmtInt(s.b.times.length)} graczy: ${pText(p)}`, style: 'value', color: 'accent', anchor: 'left' },
    ];
    return { camera: CAM, actors: [...panel.actors, { kind: 'labels', id: 'p2-podpisy', items: labels }], caption: 'Te same krzywe przy każdej liczbie graczy — zmienia się tylko pewność.' };
  },
  readouts: (s) => {
    const lr = lrPair(s.a, s.b);
    const oe = oeRatios(s.a, s.b);
    return [
      { label: 'stosunki O/E', text: `${fmtFixed(oe.ratioA, 2)} i ${fmtFixed(oe.ratioB, 2)}` },
      { label: 'iloraz stosunków O/E', text: fmtFixed(oe.ratioA / oe.ratioB, 2), value: oe.ratioA / oe.ratioB },
      { label: 'z', text: fmtFixed(lr.z, 2), value: lr.z },
      { label: 'wartość p', text: fmtP(twoSidedP(lr.z)), value: twoSidedP(lr.z), strong: true },
    ];
  },
  intro: 'Każdego gracza z danych kroków powielamy: jego „bliźniacy” mają ten sam przebieg. Przesuwaj liczbę graczy i patrz na iloraz stosunków O/E oraz p.',
};

const SMALL_OE = oeRatios(S_A, S_B);
const SMALL_P = twoSidedP(lrPair(S_A, S_B).z);

export const traps: Trap[] = [
  {
    id: 'kohorty-to-nie-build',
    title: 'Różnica kohort to nie skutek buildu',
    claim: `„Kohorta ${BUILD_B} zostaje dłużej — samouczek działa.”`,
    body: `Log-rank porównuje kohorty, a nie buildy. Kohorty z różnych tygodni różnią się składem: gdy ${BUILD_A} dołączała w święta, przyszło więcej przypadkowych graczy, którzy szybko odchodzą. Wtedy krzywe się rozchodzą, choć build nic nie zmienił. To porównanie przed/po w czasie — ma własne zagrożenia, opisane w części 11.`,
    watch: 'Włącz przełącznik świąt i porównaj odsetek alarmów: bez świąt trzyma się blisko poziomu istotności, ze świętami alarm pada w około połowie światów.',
    demo: holidayDemo,
    fix: { lessonId: '11.4', text: 'Porównania przed/po i ich zagrożenia' },
  },
  {
    id: 'nieistotne-to-nie-brak',
    title: 'Nieistotny wynik to nie brak różnicy',
    claim: `„${fmtInt(S_A.times.length)} na ${fmtInt(S_B.times.length)}, p = ${fmtFixed(SMALL_P, 2)} — samouczek nic nie daje.”`,
    body: `W danych z kroków stosunek O/E wynosi ${fmtFixed(SMALL_OE.ratioA, 2)} w ${BUILD_A} i ${fmtFixed(SMALL_OE.ratioB, 2)} w ${BUILD_B}: iloraz ${fmtFixed(SMALL_OE.ratioA / SMALL_OE.ratioB, 2)}, a ${pText(SMALL_P)}. Przy ${fmtInt(S_A.times.length + S_B.times.length)} graczach test ma za małą moc, żeby taką różnicę wykryć. Brak dowodu nie jest dowodem braku.`,
    watch: 'Przesuwaj liczbę graczy od najmniejszej do największej: krzywe i iloraz stosunków O/E zostają, p spada.',
    demo: copiesDemo,
    fix: { lessonId: '7.12', text: 'Brak dowodu to nie dowód braku' },
  },
];
