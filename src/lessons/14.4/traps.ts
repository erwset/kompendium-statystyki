import { fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { sd } from '../../stats/describe';
import { applyMissing, meanImputation } from '../../stats/missing';
import {
  DIGITS, HOUR_BLOCK, HOUR_BLOCKS, MAR, MAR_OBSERVED, MNAR, N, N_CRASH, STREAM_TRAP, TRUTH, WORLD, missingShareBy, summarize, type Summary,
} from './model';
import { laneScene, missingBarsScene } from './scene';

const ms = (x: number): string => `${fmtFixed(x, DIGITS)} ms`;
/** Siła zależności od wartości w pokazie pułapki 1. */
const TRAP_STRENGTH = 2;
/** Odsetek braków zupełnie losowych przywołany w treści pułapki 1. */
const BIG_MCAR_RATE = 0.3;

// ── 1. mały odsetek braków ──
const demoRate: Demo<{ sm: Summary; observed: readonly number[] }> = {
  params: [
    { id: 'mech', label: 'Mechanizm braków', kind: 'choice', default: 'MCAR', options: [{ value: 'MCAR', label: 'zupełnie losowe' }, { value: 'MNAR', label: 'zależne od wartości' }] },
    { id: 'rate', label: 'Odsetek braków', kind: 'slider', default: 0.1, min: 0.05, max: 0.5, step: 0.05, format: (v) => fmtPct(v) },
  ],
  init: (env) => {
    const res = applyMissing(WORLD.values, env.params.mech === 'MNAR' ? 'MNAR' : 'MCAR', { rate: Number(env.params.rate), strength: TRAP_STRENGTH }, env.rng(STREAM_TRAP));
    const observed = Array.from(res.observed);
    return { observed, sm: summarize(WORLD.values, WORLD.weak, observed) };
  },
  view: (s) => laneScene({ rows: WORLD, observed: s.observed, showTruth: true, markers: { truth: TRUTH, cc: s.sm.cc }, caption: 'Przerywana linia: średnia z pełnych wierszy.' }),
  readouts: (s) => [
    { label: 'braków', text: fmtPct(s.sm.missing / s.sm.n), value: s.sm.missing / s.sm.n },
    { label: 'średnia z pełnych wierszy', text: ms(s.sm.cc), value: s.sm.cc, tag: 'pelne', strong: true },
    { label: 'prawda', text: ms(TRUTH), value: TRUTH, tag: 'prawda' },
    { label: 'obciążenie', text: `${fmtSigned(s.sm.cc - TRUTH, DIGITS)} ms` },
  ],
};

// ── 2. sprawdzona jedna kolumna ──
const hourLabel = (b: number): string => { const w = 24 / HOUR_BLOCKS; return `godz. ${b * w}–${b * w + w - 1}`; };
const BY_HOUR = missingShareBy((i) => HOUR_BLOCK[i], HOUR_BLOCKS, MAR_OBSERVED).map((g, b) => ({ ...g, label: hourLabel(b) }));
const BY_HW = missingShareBy((i) => 1 - WORLD.weak[i], 2, MAR_OBSERVED).map((g, k) => ({ ...g, label: k === 0 ? 'słaby sprzęt' : 'mocny sprzęt' }));
const shares = (gs: Array<{ rows: number; missing: number }>): number[] => gs.map((g) => g.missing / g.rows);
const demoColumn: Demo<{ by: string }> = {
  params: [{ id: 'by', label: 'Odsetek braków według', kind: 'choice', default: 'godzina', options: [{ value: 'godzina', label: 'godziny startu' }, { value: 'sprzet', label: 'klasy sprzętu' }] }],
  init: (env) => ({ by: String(env.params.by) }),
  view: (s) => (s.by === 'sprzet' ? missingBarsScene(BY_HW, 'Te same braki według sprzętu.') : missingBarsScene(BY_HOUR, 'Braki według bloków godzin startu.')),
  readouts: (s) => (s.by === 'sprzet' ? BY_HW : BY_HOUR).map((g) => ({ label: g.label, text: `${fmtInt(g.missing)} / ${fmtInt(g.rows)}` })),
};

// ── 3. wstawienie średniej ──
const WITH_NAN = WORLD.values.map((v, i) => (MAR_OBSERVED[i] ? v : NaN));
const IMPUTED = meanImputation(WITH_NAN);
const VISIBLE = WORLD.values.filter((_, i) => MAR_OBSERVED[i]);
const SD_VISIBLE = sd(VISIBLE, 0), SD_IMPUTED = sd(IMPUTED.values, 0);
const demoImpute: Demo<{ on: boolean }> = {
  params: [{ id: 'wstaw', label: 'Wstaw średnią w puste miejsca', kind: 'toggle', default: false }],
  init: (env) => ({ on: Boolean(env.params.wstaw) }),
  view: (s) => laneScene({
    rows: WORLD, observed: MAR_OBSERVED, showTruth: false, imputed: s.on ? IMPUTED.fillValue : null, markers: { cc: IMPUTED.fillValue },
    caption: s.on ? 'Wstawione wartości (pomarańczowe) stoją w jednym miejscu.' : 'Braki zależne od sprzętu; brakujące czasy w pasie z prawej.',
  }),
  readouts: (s) => [
    { label: 'wierszy z liczbą', text: fmtInt(s.on ? N : MAR.visible), value: s.on ? N : MAR.visible },
    { label: 'średnia', text: ms(IMPUTED.fillValue), value: IMPUTED.fillValue, tag: 'pelne', strong: true },
    { label: 'odchylenie standardowe', text: ms(s.on ? SD_IMPUTED : SD_VISIBLE), value: s.on ? SD_IMPUTED : SD_VISIBLE },
    { label: 'prawda (nieznana analitykowi)', text: ms(TRUTH), value: TRUTH, tag: 'prawda' },
  ],
};

const hwShares = shares(BY_HW), hourShares = shares(BY_HOUR);
export const traps: Trap[] = [
  {
    id: 'maly-odsetek', title: 'Mały odsetek braków to mały błąd',
    claim: `„Brakuje tylko ${fmtPct(MAR.missing / N)} — wynik z ${fmtPct(MAR.visible / N)} danych jest prawie dokładny.”`,
    body: `Błąd zależy od [[mechanizm braków|mechanizmu braków]], nie od odsetka. Gdy giną sesje z awarią (${fmtPct(N_CRASH / N, 1)} wszystkich), średnia z pełnych wierszy spada o ${fmtFixed(TRUTH - MNAR.cc, DIGITS)} ms. Braki zupełnie losowe nie przesuwają jej wcale, nawet przy ${fmtPct(BIG_MCAR_RATE)} braków: chybia tylko o tyle, ile daje los.\n\nZanim uznasz wynik za dobry, zapytaj, dlaczego wartości zniknęły, a nie tylko ile ich zniknęło.`,
    watch: 'Przy „zupełnie losowe” przesuwaj odsetek braków: przerywana linia stoi przy prawdzie. Przełącz na „zależne od wartości”: linia ucieka w lewo, tym dalej, im więcej braków.',
    demo: demoRate,
    fix: { lessonId: '5.12', text: 'utrata logów przy awarii' },
  },
  {
    id: 'jedna-kolumna', title: 'Braki równo po godzinach, więc losowe',
    claim: '„Braki są rozsiane równo po godzinach, więc są losowe.”',
    body: `Sprawdzenie jednej kolumny wyklucza tylko zależność od niej. Te same braki rozkładają się po blokach godzin prawie równo (od ${fmtPct(Math.min(...hourShares), 1)} do ${fmtPct(Math.max(...hourShares), 1)}), a według sprzętu — ${fmtPct(hwShares[0])} kontra ${fmtPct(hwShares[1])}. Brak może też zależeć od samej nieznanej wartości, czego żadna widoczna kolumna nie pokaże.\n\nPorównuj odsetek braków w grupach każdej widocznej kolumny, która może mieć związek z wynikiem: sprzęt, build, strefa.`,
    watch: 'Przełącz podział z godzin na sprzęt: słupki, które były równe, rozjeżdżają się.',
    demo: demoColumn,
    fix: { lessonId: '12.11', text: 'lista kontrolna jakości danych' },
  },
  {
    id: 'wstaw-srednia', title: 'Wstawienie średniej usuwa problem',
    claim: `„Wstawiam ${ms(IMPUTED.fillValue)} w puste miejsca i mam ${fmtInt(N)} sesji.”`,
    body: `Wstawienie średniej z pełnych wierszy nie zmienia średniej: dalej ${ms(IMPUTED.fillValue)}, a prawda to ${ms(TRUTH)}. Obciążenie zostaje, bo wstawiona liczba pochodzi z tych samych zaniżonych danych. Do tego ${fmtInt(IMPUTED.fillCount)} identycznych wartości zaniża rozrzut: odchylenie standardowe spada z ${ms(SD_VISIBLE)} do ${ms(SD_IMPUTED)}, więc przedziały wyjdą za wąskie.`,
    watch: 'Włącz „wstaw średnią”: pas „brak wartości” znika, przerywana linia nie drgnie, a wstawione klocki stają w jednej wieży.',
    demo: demoImpute,
    fix: { lessonId: '14.5', text: 'uzupełnianie braków' },
  },
];
