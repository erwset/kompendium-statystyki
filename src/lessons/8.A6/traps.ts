/**
 * Lekcja 8.A6 — pułapki: (1) „rzadkie zdarzenie, ale 200 sesji — dzwon wystarczy” (alarmy tylko w górę),
 * (2) „błąd standardowy policzę z wyniku” (z liczone z wyniku zamiast z wartości odniesienia).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, Readout, Trap } from '../../engine/types';
import type { Band } from '../../engine/testCard';
import {
  ALPHA, CUTS, ENTRIES, MIN_EXPECTED, RARE_N, REF, SCAN_N_VALUES, SCAN_P0,
  alphaZ, exactP, zScore,
} from './model';
import { TRAP_BAND, TRAP_CAMERA, alarmActors, pText, pct1, rulerActors } from './scene';

const scanPct = fmtPct(SCAN_P0);
const RULE_OF_THREE = 3;

// ───────────────────────────── pułapka 1: rzadkie zdarzenie, dużo sesji ─────────────────────────────

const A_DEFAULT = RARE_N;
const RULE_N = Math.round(MIN_EXPECTED / SCAN_P0);
const alpha = (n: number): string => `${pct1(alphaZ(n, SCAN_P0).up)} w górę i ${pct1(alphaZ(n, SCAN_P0).down)} w dół`;
const zeroZ = (n: number): number => zScore(0, n, SCAN_P0).z;

const alarmDemo: Demo<{ n: number }> = {
  intro: `Norma: błąd ładowania sceny w ${scanPct} sesji. Słupki pokazują, jak często wypada każda liczba błędów, gdy norma jest prawdziwa; zapalone są te wyniki, przy których test z ogłasza alarm. Zacznij od ${fmtInt(A_DEFAULT)} sesji.`,
  params: [{ id: 'n', label: 'liczba sesji', kind: 'slider', default: A_DEFAULT, values: SCAN_N_VALUES, format: (v) => fmtInt(v) }],
  init: (env) => ({ n: Number(env.params.n) }),
  view: (s) => ({
    camera: TRAP_CAMERA,
    actors: alarmActors(s.n, SCAN_P0, TRAP_BAND),
    caption: 'Zapalone słupki: wyniki, przy których test z ogłasza alarm. Ich łączna szansa to rzeczywisty odsetek fałszywych alarmów.',
  }),
  readouts: (s) => {
    const a = alphaZ(s.n, SCAN_P0);
    const z0 = zeroZ(s.n);
    return [
      { label: 'oczekiwane błędy', text: fmtNum(s.n * SCAN_P0, 1), value: s.n * SCAN_P0 },
      { label: 'fałszywy alarm w górę', text: pct1(a.up), value: a.up, strong: true },
      { label: 'fałszywy alarm w dół', text: pct1(a.down), value: a.down, strong: true },
      { label: 'razem (obiecane: ' + fmtPct(ALPHA) + ')', text: pct1(a.up + a.down), value: a.up + a.down },
      { label: 'z przy 0 błędów (najlepszy wynik w dół)', text: fmtFixed(z0, 2), value: z0 },
    ];
  },
};

const trap1: Trap = {
  id: '8.A6-t1',
  title: 'Rzadkie zdarzenie, ale dużo sesji',
  claim: `„Błąd zdarza się rzadko, ale mam ${fmtInt(RARE_N)} sesji. To dużo, więc dzwon wystarczy.”`,
  body: `Kusi, bo ${fmtInt(RARE_N)} wygląda na dużą próbę. Ale dzwon pyta o liczbę zdarzeń, nie o liczbę wierszy. Przy normie ${scanPct} i ${fmtInt(RARE_N)} sesjach spodziewamy się ${fmtNum(RARE_N * SCAN_P0, 1)} błędów, a reguła chce co najmniej ${fmtInt(MIN_EXPECTED)}. Słupki są wtedy skośne: test z ogłasza fałszywy alarm: ${alpha(RARE_N)}, czyli w ogóle nie widzi spadków, bo nawet ${fmtInt(0)} błędów daje z = ${fmtFixed(zeroZ(RARE_N), 2)}. Reguła ${fmtInt(MIN_EXPECTED)} / ${fmtInt(MIN_EXPECTED)} wymaga tu ${fmtInt(RULE_N)} sesji. Nawet bez błędów [[reguła trzech]] (zob. 5.10) mówi, że szansa błędu może wynosić jeszcze ok. ${fmtInt(RULE_OF_THREE)} / ${fmtInt(RARE_N)} = ${fmtFixed(RULE_OF_THREE / RARE_N, 3)}. Do rzadkich zdarzeń służy test dokładny (zob. 8.A5); poprawka na ciągłość (zob. 3.19) tu nie wystarcza.`,
  watch: `Zostaw ${fmtInt(RARE_N)} sesji i zobacz, że zapalone są tylko słupki po prawej. Potem przesuń suwak na ${fmtInt(RULE_N)}: reguła ${fmtInt(MIN_EXPECTED)} / ${fmtInt(MIN_EXPECTED)} jest spełniona, a rzeczywisty odsetek schodzi poniżej ${fmtPct(ALPHA)}. Od ilu sesji zapala się też słupek zera, sprawdzisz w zadaniu „Złam założenie: rzadkie zdarzenie”.`,
  demo: alarmDemo,
  fix: { lessonId: '8.A5', text: 'Test dwumianowy dokładny' },
};

// ───────────────────────────── pułapka 2: błąd standardowy z wyniku ─────────────────────────────

const RULER_BAND: Band = { x0: -8.9, x1: 8.9, y0: -2.6, y1: 1.6 };
const SETS: Record<string, { n: number; k: number; p0: number; label: string }> = {
  wejscia: { n: ENTRIES, k: CUTS, p0: REF, label: `${fmtInt(CUTS)} z ${fmtInt(ENTRIES)} wejść, norma ${fmtPct(REF)}` },
  zero: { n: RARE_N, k: 0, p0: SCAN_P0, label: `${fmtInt(0)} błędów na ${fmtInt(RARE_N)} sesjach, norma ${scanPct}` },
};

/** „p = 0,0123” albo „p < 0,0001” (bez podwójnego znaku relacji). */
const pEq = (p: number): string => (pText(p).startsWith('<') ? `p ${pText(p)}` : `p = ${pText(p)}`);

const zText = (z: number): string => (Number.isFinite(z) ? fmtFixed(z, 2) : z < 0 ? 'minus nieskończoność' : 'plus nieskończoność');

interface SeState {
  set: keyof typeof SETS;
  own: boolean;
}

const seDemo: Demo<SeState> = {
  intro: `Dwa zestawy danych: ${SETS.wejscia.label} oraz ${SETS.zero.label}. Przełącznik „błąd standardowy z wyniku” zmienia, skąd bierzemy rozrzut. Na starcie błąd jest z wartości odniesienia, jak w teście.`,
  params: [
    { id: 'dane', label: 'dane', kind: 'choice', default: 'wejscia', options: Object.entries(SETS).map(([value, v]) => ({ value, label: v.label })) },
    { id: 'blad', label: 'błąd standardowy z wyniku', kind: 'toggle', default: false },
  ],
  init: (env) => ({ set: env.params.dane === 'zero' ? 'zero' : 'wejscia', own: env.params.blad === true }),
  view: (s) => {
    const d = SETS[s.set];
    const o = zScore(d.k, d.n, d.p0, { seFromResult: s.own });
    const rows: LabelItem[] = [
      { key: 'z', pos: [-8.9, 5.3, 0], text: `z = ${zText(o.z)}`, style: 'title', color: 'accent', anchor: 'left' },
      { key: 'se', pos: [-8.9, 4.3, 0], text: `błąd standardowy = ${fmtFixed(o.se, 5)} (${s.own ? 'z wyniku' : 'z wartości odniesienia'})`, style: 'value', anchor: 'left' },
      { key: 'p', pos: [-8.9, 3.3, 0], text: pEq(o.p), style: 'value', anchor: 'left' },
      { key: 'dane', pos: [-8.9, 2.3, 0], text: d.label, style: 'muted', anchor: 'left' },
    ];
    const actors: ActorSpec[] = [...rulerActors({ n: d.n, p0: d.p0, k: d.k, lo: 0, hi: d.n }, 1, { se: o.se, band: RULER_BAND }), { kind: 'labels', id: 'se-opisy', items: rows }];
    return { camera: TRAP_CAMERA, actors, caption: o.se === 0 ? 'Błąd standardowy z wyniku wynosi zero: wszystkie kreski zlały się w jedną, a z nie ma wartości.' : 'Szare kreski na linijce: co jeden błąd standardowy od normy; pomarańczowa luka to różnica wyniku od normy.' };
  },
  readouts: (s) => {
    const d = SETS[s.set];
    const o = zScore(d.k, d.n, d.p0, { seFromResult: s.own });
    const ok = zScore(d.k, d.n, d.p0);
    const exact = exactP(d.k, d.n, d.p0);
    const out: Readout[] = [
      Number.isFinite(o.z) ? { label: 'z', text: fmtFixed(o.z, 2), value: o.z, strong: true } : { label: 'z', text: zText(o.z), strong: true },
      { label: 'błąd standardowy', text: fmtFixed(o.se, 5), value: o.se },
      { label: 'p', text: pText(o.p), value: o.p, strong: true },
      { label: 'prawidłowo: z z wartości odniesienia', text: fmtFixed(ok.z, 2), value: ok.z },
      { label: 'prawidłowo: p z dzwonu', text: pText(ok.p), value: ok.p },
      { label: 'p testu dokładnego', text: pText(exact), value: exact },
    ];
    return out;
  },
};

const MAIN_OWN = zScore(CUTS, ENTRIES, REF, { seFromResult: true });
const MAIN_OK = zScore(CUTS, ENTRIES, REF);

const trap2: Trap = {
  id: '8.A6-t2',
  title: 'Błąd standardowy z wyniku',
  claim: '„Błąd standardowy policzę z wyniku. To przecież moje dane.”',
  body: `Kusi, bo tak liczy się [[przedział naiwny]] (zob. 6.6): rozrzut bierze się z odsetka z próby. Ale test pyta o świat bez efektu, więc rozrzut trzeba wziąć z wartości odniesienia. Z wyniku dane „stoją po własnej stronie” i wszystko wygląda pewniej: przy ${SETS.wejscia.label} wychodzi z = ${fmtFixed(MAIN_OWN.z, 2)} (${pEq(MAIN_OWN.p)}) zamiast z = ${fmtFixed(MAIN_OK.z, 2)} (${pEq(MAIN_OK.p)}). Przy rzadkich zdarzeniach jest gorzej: ${SETS.zero.label} dają błąd standardowy równy zeru, a z równe minus nieskończoność, czyli „istotny spadek” z pustych danych.`,
  watch: `Zostaw dane „${SETS.wejscia.label}” i włącz przełącznik: z robi się bardziej ujemne, a p mniejsze, choć nic w danych się nie zmieniło. Potem wybierz dane „${SETS.zero.label}” i włącz przełącznik: kreski zlewają się w jedną, a z nie ma wartości.`,
  demo: seDemo,
  fix: { lessonId: '6.6', text: 'Przedział Wilsona' },
};

export const traps: Trap[] = [trap1, trap2];
