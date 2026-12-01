/** Lekcja 5.11 — pułapki: waga z dokumentacji zamiast z rekordu (dzień zmiany) i decyzja na końcu śladu bez wag. */
import { fmtCount, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import {
  CHANGE_DAY, CHANGE_HOUR, CRASHES, DAILY, DEFAULT_CFG, KEEP_OTHERS, OTHERS, RATE_AFTER, RATE_BEFORE, STREAM_SERIES, STREAM_SESSIONS, type Kept, type Series,
  buildSeries, drawNoise, drawSessionNoise, expectedChangeDay, hourText, keptSessions, sessionShares,
} from './model';
import { dailyScene, lanesScene, pct } from './scene';

const W_BEFORE = 1 / RATE_BEFORE;
const W_AFTER = 1 / RATE_AFTER;
const TRAP_AXIS = 200_000;
const rate = (r: number): string => `${fmtNum(r * 100, 1)}%`;

// ─────────────── 1. szansa z dokumentacji zamiast z rekordu ───────────────

type Mode = 'rekord' | 'po' | 'przed';
const MODES: Array<{ value: Mode; label: string }> = [
  { value: 'rekord', label: 'z rekordów (szansa zapisana przy rekordzie)' },
  { value: 'po', label: `z dokumentacji: ustawienie po zmianie (× ${fmtNum(W_AFTER)})` },
  { value: 'przed', label: `z dokumentacji: ustawienie sprzed zmiany (× ${fmtNum(W_BEFORE)})` },
];

const day14 = (s: Series, mode: Mode): number => {
  const total = s.splitBefore + s.splitAfter;
  return mode === 'po' ? total * W_AFTER : mode === 'przed' ? total * W_BEFORE : s.splitBefore * W_BEFORE + s.splitAfter * W_AFTER;
};

const docDemo: Demo<{ series: Series; mode: Mode }> = {
  params: [{ id: 'wagi', label: 'Skąd waga dnia zmiany', kind: 'choice', default: 'rekord', options: MODES }],
  init: (env) => ({ series: buildSeries(drawNoise(env.rng(STREAM_SERIES)), DEFAULT_CFG), mode: (env.params.wagi as Mode) ?? 'rekord' }),
  view: (s) => {
    const restored = s.series.restored.map((v, i) => (i === CHANGE_DAY - 1 ? day14(s.series, s.mode) : v));
    return dailyScene({
      axisMax: TRAP_AXIS, axisTitle: 'przycięcia na dzień', restored, truth: s.series.truth,
      marker: { at: CHANGE_DAY - 1 + CHANGE_HOUR / 24, text: `${rate(RATE_AFTER)} od ${CHANGE_DAY} listopada, ${hourText(CHANGE_HOUR)}` },
      names: { restored: 'odtworzone', truth: `prawda: ${fmtInt(DAILY)}` }, callout: { day: CHANGE_DAY, text: `dzień ${CHANGE_DAY}: ${fmtInt(restored[CHANGE_DAY - 1])}` },
      caption: s.mode === 'rekord' ? `Dzień ${CHANGE_DAY} liczony z szansy zapisanej przy rekordach leży przy prawdzie.` : `Cały dzień ${CHANGE_DAY} z jedną wagą z dokumentacji: szpilka albo dołek.`,
    });
  },
  readouts: (s) => {
    const { splitBefore: b, splitAfter: a } = s.series, total = b + a;
    const out: Readout[] = [
      { label: `zapisane w dniu ${CHANGE_DAY}: przed zmianą + po zmianie`, text: `${fmtInt(b)} + ${fmtInt(a)} = ${fmtInt(total)}` },
      { label: 'wagi z rekordów', text: `${fmtInt(b)} × ${fmtNum(W_BEFORE)} + ${fmtInt(a)} × ${fmtNum(W_AFTER)} = ${fmtInt(day14(s.series, 'rekord'))}`, strong: true },
      { label: 'cały dzień z wagą po zmianie', text: `${fmtInt(total)} × ${fmtNum(W_AFTER)} = ${fmtInt(day14(s.series, 'po'))}` },
      { label: 'cały dzień z wagą sprzed zmiany', text: `${fmtInt(total)} × ${fmtNum(W_BEFORE)} = ${fmtInt(day14(s.series, 'przed'))}` },
    ];
    return out;
  },
};

const ex = expectedChangeDay();

// ─────────────── 2. decyzja na końcu bez wag ───────────────

const sessionsDemo: Demo<{ kept: Kept; weighted: boolean }> = {
  params: [{ id: 'wagi', label: 'Licz z wagami', kind: 'toggle', default: false }],
  init: (env) => ({ kept: keptSessions(drawSessionNoise(env.rng(STREAM_SESSIONS)), KEEP_OTHERS, 'koniec'), weighted: env.params.wagi === true }),
  view: (s) => {
    const sh = sessionShares(s.kept);
    return lanesScene(
      s.kept, s.weighted, s.weighted ? `z wagami: ${pct(sh.weighted)} (prawda ${pct(sh.truth)})` : `bez wag: ${pct(sh.naive)} (prawda ${pct(sh.truth)})`,
      s.weighted ? 'Szerokość pomarańczowego pasa to wiersze × waga: pasy sięgają liczby sesji.' : 'Bez wag każdy wiersz liczy się jako jedna sesja: awarie są przereprezentowane.',
    );
  },
  readouts: (s) => {
    const sh = sessionShares(s.kept);
    return [
      { label: 'wierszy w tabeli', text: fmtInt(s.kept.crash + s.kept.others), value: s.kept.crash + s.kept.others },
      { label: 'odsetek awarii bez wag', text: pct(sh.naive), value: sh.naive, strong: !s.weighted },
      { label: 'odsetek awarii z wagami', text: pct(sh.weighted), value: sh.weighted, strong: s.weighted },
      { label: 'prawdziwy odsetek awarii', text: pct(sh.truth), value: sh.truth },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: '5.11-t1', title: 'Szansa z dokumentacji zamiast z rekordu',
    claim: `„Od ${CHANGE_DAY} listopada obowiązuje ${rate(RATE_AFTER)}, więc dla ${CHANGE_DAY} listopada mnożę przez ${fmtNum(W_AFTER)}.”`,
    body: `Dokumentacja podaje jedną szansę na dobę, a w dniu zmiany obowiązywały dwie. Przez ${fmtCount(CHANGE_HOUR, 'godzinę', 'godziny', 'godzin')} zapis szedł z szansą ${rate(RATE_BEFORE)}, przez resztę doby z ${rate(RATE_AFTER)}. Średnio (bez losowania) zapisanych jest wtedy ${fmtInt(ex.before)} + ${fmtInt(ex.after)} = ${fmtInt(ex.total)} rekordów. Cała doba z wagą ${fmtNum(W_AFTER)} daje ${fmtInt(ex.total)} × ${fmtNum(W_AFTER)} = ${fmtInt(ex.total * W_AFTER)} (szpilka w górę), a z wagą ${fmtNum(W_BEFORE)} tylko ${fmtInt(ex.total)} × ${fmtNum(W_BEFORE)} = ${fmtInt(ex.total * W_BEFORE)} (dołek). Wagi z rekordów dają ${fmtInt(ex.before)} × ${fmtNum(W_BEFORE)} = ${fmtInt(ex.before * W_BEFORE)} przed zmianą i ${fmtInt(ex.after)} × ${fmtNum(W_AFTER)} = ${fmtInt(ex.after * W_AFTER)} po niej, razem ${fmtInt(ex.before * W_BEFORE)} + ${fmtInt(ex.after * W_AFTER)} = ${fmtInt(DAILY)}, czyli prawdę. Szansa musi być zapisana przy każdym rekordzie, nie w osobnej tabeli ustawień.`,
    watch: `Przełączaj skąd pochodzi waga dnia ${CHANGE_DAY} i patrz na jego punkt: z rekordów leży przy prawdzie, z dokumentacji tworzy szpilkę albo dołek. Pozostałe dni nie zmieniają się.`,
    demo: docDemo,
    fix: { lessonId: '5.9', text: 'Wagi z niewłaściwej szansy' },
  },
  {
    id: '5.11-t2', title: 'Decyzja na końcu bez wag',
    claim: '„Tabela śladów ma pełne dane sesji, więc liczę z niej odsetek awarii.”',
    body: `Gdy sampler decyduje po zakończeniu sesji, zostawia wszystkie ${fmtInt(CRASHES)} sesji z awarią i tylko ${fmtNum(KEEP_OTHERS * 100)}% pozostałych. Średnio (bez losowania) awarii jest w tabeli ${pct(CRASHES / (CRASHES + OTHERS * KEEP_OTHERS))}, a naprawdę ${pct(CRASHES / (CRASHES + OTHERS))}. Z wagami (1 dla sesji z awarią, ${fmtNum(1 / KEEP_OTHERS)} dla pozostałych) wychodzi znów ok. ${pct(CRASHES / (CRASHES + OTHERS))}. Ten sam błąd psuje czas gry, liczbę błędów i każdą metrykę powiązaną z awarią: tabela pokazuje świat, w którym awarie są częstsze, niż są.`,
    watch: 'Włącz „Licz z wagami” i patrz, jak pomarańczowy pas sesji bez awarii rośnie do pełnej szerokości, a odsetek awarii spada do prawdziwego.',
    demo: sessionsDemo,
    fix: { lessonId: '5.12', text: 'Obciążenia doboru' },
  },
];
