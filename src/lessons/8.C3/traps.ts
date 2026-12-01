/**
 * Lekcja 8.C3 — pułapki: (1) „większość się poprawiła, więc średnio jest lepiej”, (2) „bez różnicy dopiszę do «gorzej»”.
 */
import { fmtCount, fmtFixed, fmtInt, fmtP, fmtSigned } from '../../engine/format';
import { flatCamera } from '../../engine/testCard';
import type { Demo, LabelItem, Readout, Trap } from '../../engine/types';
import {
  ALPHA, N_BETTER, N_WORSE, PLAYER_DIFFS, TIE_VALUES, TRAP_SMALL_GAIN, TRAP_WORSE_DEFAULT, TRAP_WORSE_VALUES,
  countDirections, msTests, signP, trapDiffs, type MsTests,
} from './model';
import { ARROW, diffStrip, shareBar } from './scene';

const N_PLAYERS = PLAYER_DIFFS.length;
const ms = (x: number, d = 1): string => `${fmtFixed(x, d)} ms`;

// ───────────────────────────── pułapka 1: kierunki to nie średnia ─────────────────────────────

interface MeanState {
  w: number;
  diffs: number[];
  t: MsTests;
}

const T1_BAND = { x0: -10, x1: 10, y0: -6, y1: 7 };
const T1_DEFAULT = msTests(trapDiffs(TRAP_WORSE_DEFAULT));
const T1_SMALL = countDirections(trapDiffs(TRAP_WORSE_DEFAULT));
/** Pogorszenie, przy którym suma zmian wynosi zero (kierunki bez zmian, średnia zmiana zmienia znak). */
const T1_ZERO = (T1_SMALL.better * -TRAP_SMALL_GAIN) / T1_SMALL.worse;
const T1_SUM = T1_SMALL.better * TRAP_SMALL_GAIN + T1_SMALL.worse * TRAP_WORSE_DEFAULT;

const meanDemo: Demo<MeanState> = {
  intro: `${fmtCount(T1_SMALL.better, 'gracz', 'graczy', 'graczy')} przyspiesza o ${ms(-TRAP_SMALL_GAIN)}, ${fmtCount(T1_SMALL.worse, 'gracz', 'graczy', 'graczy')} zwalnia o tyle, ile ustawisz suwakiem „wielkość pogorszeń”. Kierunki się nie zmieniają, zmienia się średnia.`,
  params: [{ id: 'w', label: 'wielkość pogorszeń (ms)', kind: 'slider', default: TRAP_WORSE_DEFAULT, values: TRAP_WORSE_VALUES, format: (v) => fmtFixed(v, 1) }],
  init: (env) => {
    const w = Number(env.params.w);
    const diffs = trapDiffs(w);
    return { w, diffs, t: msTests(diffs) };
  },
  view: (s) => ({
    camera: flatCamera(22, 12, [0, 0, 0]),
    actors: diffStrip('p1', s.diffs, T1_BAND),
    caption: 'Każdy klocek to jeden gracz: na lewo od zera przyspieszenia, na prawo pogorszenia; pomarańczowa kreska to średnia zmiana.',
  }),
  readouts: (s): Readout[] => [
    { label: 'przyspieszyło / zwolniło', text: `${fmtInt(s.t.better)} / ${fmtInt(s.t.worse)}`, value: s.t.worse },
    { label: 'średnia zmiana', text: `${fmtSigned(s.t.mean, 2)} ms`, value: s.t.mean, tag: 'srednia', strong: true },
    { label: 'wartość p testu znaków (kierunki)', text: fmtFixed(s.t.pSign, 4), value: s.t.pSign },
    { label: 'wartość p testu t dla par (średnia)', text: fmtFixed(s.t.pT, 4), value: s.t.pT },
    { label: 'wartość p testu Wilcoxona (rangi)', text: fmtFixed(s.t.pWilcoxon, 4), value: s.t.pWilcoxon },
    { label: 'średnia zmiana: kierunek', text: s.t.mean > 0 ? 'gorzej (czas wzrósł)' : s.t.mean < 0 ? 'lepiej (czas spadł)' : 'bez zmiany' },
  ],
};

// ───────────────────────────── pułapka 2: remisy ─────────────────────────────

interface TieState {
  asWorse: boolean;
  same: number;
  better: number;
  against: number;
  p: number;
}

const T2_BAND = { x0: -10.2, x1: 10.2, y0: -3, y1: 5 };
const T2_NOW = 4;
const against = (asWorse: boolean, same: number): number => N_WORSE + (asWorse ? same : 0);
const pOf = (asWorse: boolean, same: number): number => signP(N_BETTER, N_BETTER + against(asWorse, same));
const verdictOf = (better: number, ag: number, p: number): string => (p >= ALPHA ? 'żadna strona nie przeważa wyraźnie' : better > ag ? 'przewaga „płynniej”' : 'przewaga „gorzej”');
const T2_NOTHING = T2_NOW;
const T2_MANY = 36;

const tieDemo: Demo<TieState> = {
  intro: `Wśród zmienionych stale ${fmtInt(N_BETTER)} do ${fmtInt(N_WORSE)}. Zmieniaj liczbę testerów bez różnicy i przełączaj sposób liczenia: poprawnie (pomijamy ich) albo dopisując ich do „gorzej”.`,
  params: [
    { id: 'remisy', label: 'bez różnicy dopisani do gorzej', kind: 'toggle', default: false },
    { id: 'bez', label: 'testerów bez różnicy', kind: 'slider', default: T2_NOW, values: TIE_VALUES, format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const asWorse = env.params.remisy === true;
    const same = Number(env.params.bez);
    return { asWorse, same, better: N_BETTER, against: against(asWorse, same), p: pOf(asWorse, same) };
  },
  view: (s) => {
    const segs = [
      { key: 'better', count: s.better, color: 'ink' as const, text: `${ARROW.better} płynniej ${fmtInt(s.better)}`, tags: ['plynniej'] },
      { key: 'worse', count: N_WORSE, color: 'accent' as const, text: `gorzej ${fmtInt(N_WORSE)} ${ARROW.worse}`, tags: ['gorzej'] },
      { key: 'same', count: s.same, color: s.asWorse ? ('accent' as const) : ('neutral' as const), text: `${ARROW.same} bez różnicy ${fmtInt(s.same)}${s.asWorse ? ' (do „gorzej”)' : ''}`, tags: ['remis'] },
    ];
    const labels: LabelItem[] = [
      { key: 'sees', pos: [T2_BAND.x0, -0.2, 0], text: `test widzi: „płynniej” ${fmtInt(s.better)} kontra „gorzej” ${fmtInt(s.against)}`, style: 'value', anchor: 'left' },
      { key: 'p', pos: [T2_BAND.x0, -1.2, 0], text: `p = ${fmtP(s.p)}`, style: 'value', color: 'accent', anchor: 'left' },
      { key: 'verdict', pos: [T2_BAND.x0, -2.2, 0], text: `wniosek: ${verdictOf(s.better, s.against, s.p)}`, style: 'normal', anchor: 'left' },
    ];
    return {
      camera: flatCamera(22, 12, [0, 0, 0]),
      actors: [...shareBar('p2', T2_BAND, segs, 1.6, 1), { kind: 'labels', id: 'p2-opis', items: labels }],
      caption: s.asWorse ? 'Bez różnicy dopisani do „gorzej”: pasek ma teraz dwie strony.' : 'Bez różnicy pomijamy: test widzi tylko zmienionych.',
    };
  },
  readouts: (s): Readout[] => [
    { label: 'płynniej', text: fmtInt(s.better), value: s.better },
    { label: 'gorzej', text: fmtInt(N_WORSE), value: N_WORSE },
    { label: 'bez różnicy', text: fmtInt(s.same), value: s.same },
    { label: 'kontra w teście', text: fmtInt(s.against), value: s.against },
    { label: 'wartość p', text: fmtP(s.p), value: s.p, strong: true },
    { label: 'wniosek testu', text: verdictOf(s.better, s.against, s.p) },
  ],
};

export const traps: Trap[] = [
  {
    id: '8.C3-t1',
    title: 'Większość się poprawiła, więc średnio jest lepiej',
    claim: `„${fmtInt(T1_SMALL.better)} z ${fmtInt(N_PLAYERS)} graczy przyspieszyło, a test znaków jest istotny, więc średni czas klatki spadł.”`,
    body: `Test znaków liczy tylko kierunki, a o średniej decydują wielkości. Dwie duże zmiany w złą stronę mogą przeważyć dziesięć małych w dobrą. Tu ${fmtCount(T1_SMALL.better, 'gracz', 'graczy', 'graczy')} przyspieszyło o ${ms(-TRAP_SMALL_GAIN)}, a ${fmtCount(T1_SMALL.worse, 'gracz', 'graczy', 'graczy')} zwolniło o ${ms(TRAP_WORSE_DEFAULT)}. Kierunków jest ${fmtInt(T1_SMALL.better)} do ${fmtInt(T1_SMALL.worse)}, więc test znaków daje p = ${fmtFixed(T1_DEFAULT.pSign, 4)} („poprawa”). Średnia zmiana = suma zmian / liczba graczy = (${fmtFixed(T1_SMALL.better * TRAP_SMALL_GAIN, 1)} + ${fmtFixed(T1_SMALL.worse * TRAP_WORSE_DEFAULT, 1)}) / ${fmtInt(N_PLAYERS)} = ${fmtFixed(T1_SUM, 1)} / ${fmtInt(N_PLAYERS)} = ${fmtFixed(T1_DEFAULT.mean, 2)} ms, czyli czas klatki średnio wzrósł. Test t dla par, który pyta o średnią, daje p = ${fmtFixed(T1_DEFAULT.pT, 2)} i niczego nie rozstrzyga. Kierunki odpowiadają na pytanie „czy zwykle jest lepiej”, nie „o ile średnio”.`,
    watch: `Przesuwaj suwak „wielkość pogorszeń”: kierunki zostają ${fmtInt(T1_SMALL.better)} do ${fmtInt(T1_SMALL.worse)}, p znaków się nie zmienia, a średnia zmiana przechodzi przez zero przy pogorszeniu ${ms(T1_ZERO)}.`,
    demo: meanDemo,
    fix: { lessonId: '8.C1', text: 'Test t dla par: pytanie o średnią zmianę.' },
  },
  {
    id: '8.C3-t2',
    title: 'Bez różnicy dopiszę do „gorzej”',
    claim: '„Remisy to nie poprawa, więc policzę je przeciw buildowi: dopiszę je do gorzej, żeby być ostrożnym.”',
    body: `Test pyta: czy zmiany w jedną stronę zdarzają się częściej niż w drugą? Tester bez różnicy nie jest zmianą. Dopisanie go do „gorzej” zmienia pytanie na „czy „płynniej” zdarza się częściej niż „nie płynniej”?” i zmienia świat bez efektu: szansa „gorzej lub bez różnicy” nie musi wynosić pół. Nasze dane (${fmtCount(T2_NOTHING, 'tester bez różnicy', 'testerzy bez różnicy', 'testerów bez różnicy')}): ${fmtInt(N_BETTER)} kontra ${fmtInt(against(true, T2_NOTHING))}, p = ${fmtP(pOf(true, T2_NOTHING))}, wniosek znika. ${fmtCount(T2_MANY, 'tester bez różnicy', 'testerzy bez różnicy', 'testerów bez różnicy')}: ${fmtInt(N_BETTER)} kontra ${fmtInt(against(true, T2_MANY))}, p = ${fmtP(pOf(true, T2_MANY))}, „build pogorszył”. Wersja poprawna daje przez cały czas ${fmtInt(N_BETTER)} kontra ${fmtInt(N_WORSE)}, p = ${fmtP(pOf(false, T2_NOTHING))}. Wniosek zależy od liczby obojętnych, czyli od czegoś, o co test nie pyta.`,
    watch: `Włącz przełącznik „bez różnicy dopisani do gorzej” i przesuwaj suwak „testerów bez różnicy”: przy poprawnym liczeniu p stoi w miejscu, przy dopisywaniu skacze.`,
    demo: tieDemo,
    fix: { lessonId: '8.C5', text: 'McNemar: ta sama zasada obchodzenia się z parami bez zmiany przy odpowiedziach tak/nie.' },
  },
];
