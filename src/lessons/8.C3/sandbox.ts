/**
 * Lekcja 8.C3 — piaskownica: kierunki zmian testerów z lekcji albo losowe (liczba testerów, szansa „płynniej”, odsetek „bez różnicy”,
 * wielkość grup znajomych) z odczytami testu znaków; albo dwunastu graczy w ms: trzy testy par obok siebie i suwak pogorszeń.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtP, fmtPct, fmtSigned } from '../../engine/format';
import { BANDS, flatCamera, nullActors } from '../../engine/testCard';
import type { ActorSpec, Demo, Env, LabelItem, Readout } from '../../engine/types';
import { signTest } from '../../stats/htest';
import {
  COPY, LEVEL, N_BETTER, N_PLAYERS, N_SAME, N_TESTERS, N_WORSE, STREAM_SANDBOX,
  bell, countDirections, drawTesters, msTests, scaleWorse, signP, wilson, type Directions, type MsTests,
} from './model';
import { ARROW, diffStrip, directionSegs, nullDistFor, pCompare, shareBar } from './scene';

const WIDE_TOP = { x0: BANDS.bottom.x0, x1: BANDS.bottom.x1, y0: BANDS.middle.y0, y1: BANDS.top.y1 };

interface SandboxState {
  mode: 'lekcja' | 'losowe' | 'ms';
  c: Directions;
  m: number;
  diffs: number[];
  ms: MsTests | null;
  group: number;
}

const msDiffs = (k: number): number[] => scaleWorse(k);

export const sandbox: Demo<SandboxState> = {
  intro: `Na starcie to te same odpowiedzi co w krokach: ${fmtCount(N_TESTERS, 'tester', 'testerzy', 'testerów')}, wynik ${fmtInt(N_BETTER)} / ${fmtInt(N_WORSE)} / ${fmtInt(N_SAME)}. „Losowi testerzy” zastępują ich losowaniem z ustawień: liczby testerów, szansy „płynniej”, odsetka „bez różnicy” i wielkości grup znajomych (grupa wspólnie wybiera zdanie, a tester z szansą ${fmtPct(COPY)} je powtarza). „${fmtInt(N_PLAYERS)} graczy w ms” pokazuje różnice ${fmtCountCase(N_PLAYERS, 'gracza', 'graczy')} z 8.C1 trzema testami par; suwak „pogorszenia” powiększa wszystkie pogorszenia. Ziarno zmienisz w polu „Ziarno” pod sceną.`,
  params: [
    { id: 'zrodlo', label: 'dane', kind: 'choice', default: 'lekcja', options: [{ value: 'lekcja', label: 'testerzy z lekcji' }, { value: 'losowe', label: 'losowi testerzy' }, { value: 'ms', label: `${fmtInt(N_PLAYERS)} graczy w ms` }] },
    { id: 'n', label: 'liczba testerów (losowi)', kind: 'slider', default: N_TESTERS, min: 10, max: 500, step: 1, format: (v) => fmtInt(v) },
    { id: 'szansa', label: 'prawdziwa szansa „płynniej” wśród zmienionych (losowi)', kind: 'slider', default: 0.7, min: 0.3, max: 0.9, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'bez', label: 'odsetek „bez różnicy” (losowi)', kind: 'slider', default: 10, min: 0, max: 60, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'grupa', label: 'wielkość grup znajomych (losowi)', kind: 'slider', default: 1, min: 1, max: 10, step: 1, format: (v) => fmtInt(v) },
    { id: 'pogorszenia', label: `pogorszenia (${fmtInt(N_PLAYERS)} graczy w ms): ile razy większe`, kind: 'slider', default: 1, min: 1, max: 20, step: 1, format: (v) => `× ${fmtInt(v)}` },
  ],
  init: (env: Env): SandboxState => {
    const p = env.params;
    const mode = p.zrodlo === 'losowe' ? 'losowe' : p.zrodlo === 'ms' ? 'ms' : 'lekcja';
    if (mode === 'ms') {
      const diffs = msDiffs(Number(p.pogorszenia));
      const c = countDirections(diffs);
      return { mode, c, m: c.better + c.worse, diffs, ms: msTests(diffs), group: 1 };
    }
    const group = Math.max(1, Math.round(Number(p.grupa)));
    const diffs =
      mode === 'lekcja'
        ? [...Array(N_BETTER).fill(-1), ...Array(N_WORSE).fill(1), ...Array(N_SAME).fill(0)]
        : drawTesters(env.rng(STREAM_SANDBOX), { n: Math.round(Number(p.n)), pBetter: Number(p.szansa), pSame: Number(p.bez) / 100, group });
    const c = countDirections(diffs);
    return { mode, c, m: c.better + c.worse, diffs, ms: null, group };
  },
  view: (s) => {
    if (s.mode === 'ms' && s.ms) {
      const rows = [{ name: 'znaków', p: s.ms.pSign }, { name: 'Wilcoxon', p: s.ms.pWilcoxon }, { name: 't dla par', p: s.ms.pT }];
      return {
        camera: flatCamera(23.4, 13, [0, 0, 0]),
        actors: [...diffStrip('ms', s.diffs, WIDE_TOP), ...pCompare(rows, BANDS.bottom, 'wartość p (skala log.): te same dane, trzy testy')],
        caption: 'Dwunastu graczy: każdy klocek to jeden gracz; pomarańczowa kreska to średnia zmiana.',
      };
    }
    const total = s.c.better + s.c.worse + s.c.same;
    const labels: LabelItem[] = [{ key: 'title', pos: [WIDE_TOP.x0, WIDE_TOP.y1 - 0.3, 0], text: `${fmtInt(total)} testerów${s.mode === 'losowe' && s.group > 1 ? `, grupy znajomych po ${fmtInt(s.group)}` : ''}`, style: 'title', anchor: 'left', keepLit: true }];
    const actors: ActorSpec[] = [
      ...shareBar('pias', WIDE_TOP, directionSegs(s.c), (WIDE_TOP.y0 + WIDE_TOP.y1) / 2 - 0.3),
      { kind: 'labels', id: 'pias-tytul', items: labels },
    ];
    if (s.m > 0) {
      const r = signTest(s.diffs, 0, 'two-sided', LEVEL);
      actors.push(...nullActors(nullDistFor(s.m), r, BANDS.bottom));
    } else actors.push({ kind: 'labels', id: 'pias-pusto', items: [{ key: 'none', pos: [BANDS.bottom.x0, BANDS.bottom.y1 - 1, 0], text: 'Wszyscy odpowiedzieli „bez różnicy”: nie ma czego testować.', style: 'normal', anchor: 'left' }] });
    return { camera: flatCamera(23.4, 13, [0, 0, 0]), actors, caption: `Pasek: ${ARROW.better} płynniej, ${ARROW.worse} gorzej, ${ARROW.same} bez różnicy. Pod spodem świat bez efektu dla liczby zmienionych.` };
  },
  readouts: (s) => {
    if (s.mode === 'ms' && s.ms) {
      const t = s.ms;
      const fmt = (p: number): string => (Number.isFinite(p) ? fmtFixed(p, 4) : '—');
      return [
        { label: 'przyspieszyło / zwolniło', text: `${fmtInt(t.better)} / ${fmtInt(t.worse)}`, value: t.worse },
        { label: 'średnia zmiana', text: `${fmtSigned(t.mean, 2)} ms`, value: t.mean, tag: 'srednia' },
        { label: 'wartość p testu znaków (kierunki)', text: fmt(t.pSign), value: t.pSign, strong: true },
        { label: 'wartość p testu Wilcoxona (rangi)', text: fmt(t.pWilcoxon), value: t.pWilcoxon },
        { label: 'wartość p testu t dla par (wartości)', text: fmt(t.pT), value: t.pT },
      ];
    }
    const out: Readout[] = [
      { label: 'płynniej', text: fmtInt(s.c.better), value: s.c.better, tag: 'plynniej' },
      { label: 'gorzej', text: fmtInt(s.c.worse), value: s.c.worse, tag: 'gorzej' },
      { label: 'bez różnicy', text: fmtInt(s.c.same), value: s.c.same, tag: 'remis' },
      { label: 'zmienionych', text: fmtInt(s.m), value: s.m },
    ];
    if (s.m === 0) return [...out, { label: 'wartość p dokładna', text: '—' }];
    const p = signP(s.c.worse, s.m);
    const b = bell(s.c.worse, s.m);
    const w = wilson(s.c.better, s.m);
    return [
      ...out,
      { label: 'oczekiwane „gorzej” bez efektu', text: fmtFixed(b.centre, 1), value: b.centre },
      { label: 'wartość p dokładna (rozkład dwumianowy)', text: fmtP(p), value: p, strong: true },
      { label: 'wartość p z dzwonu (z poprawką na ciągłość)', text: fmtP(b.p), value: b.p },
      { label: 'odsetek poprawionych wśród zmienionych', text: `${fmtPct(s.c.better / s.m)} (przedział ${fmtPct(w.lower)} … ${fmtPct(w.upper)})`, value: s.c.better / s.m },
    ];
  },
};
