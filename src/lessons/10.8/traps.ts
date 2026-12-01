// Lekcja 10.8 — pułapki: „średnia z dni, w których są jakiekolwiek dane” i „wczoraj spadło”.
import { fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Trap } from '../../engine/types';
import { generateHourlySessions } from '../../world';
import { BEFORE, BUILD_DAY, BUILD_NAME, DAY_RATE, IMMEDIATE, START_WD, W_BEFORE, WD, change, dayBar, dayInBase, dayPassed, drawCounts, meanOf, r1, wdOf } from './model';
import { calendarScene, fmtCh, fmtS } from './scene';

// ───────────── pułapka 1: niepełny dzień w zależności od godziny odczytu ─────────────

const MON = BUILD_DAY + 3, T1_DAYS = MON + 1;
/** Okno „po” z dni, w których są jakiekolwiek dane (albo tylko z pełnych), przy odczycie w poniedziałek o `hour`. */
export function t1Report(hour: number, fullOnly: boolean): { values: number[]; mean: number; q: number } {
  const R = MON * 24 + hour, last = fullOnly || hour === 0 ? MON - 1 : MON;
  const values: number[] = [];
  for (let d = BUILD_DAY; d <= last; d++) values.push(r1(DAY_RATE[d] * (d === MON ? dayPassed(R, d) : 1)));
  const mean = r1(meanOf(values));
  return { values, mean, q: change(mean, BEFORE.mean) };
}
interface T1 { counts: number[]; hour: number; full: boolean }
const t1Demo: Demo<T1> = {
  params: [
    { id: 'godzina', label: 'Godzina odczytu w poniedziałek', kind: 'slider', default: 10, min: 0, max: 24, step: 1, format: (v) => `${fmtInt(v)}:00` },
    { id: 'pelne', label: 'Tylko pełne dni', kind: 'toggle', default: false },
  ],
  init: (env: Env) => ({ counts: drawCounts(env), hour: Number(env.params.godzina ?? 10), full: env.params.pelne === true }),
  view: (s) => {
    const R = MON * 24 + s.hour, r = t1Report(s.hour, s.full);
    return calendarScene({
      bars: Array.from({ length: T1_DAYS }, (_, d) => dayBar(s.counts, d, R, { immediateAll: true })), startWd: START_WD, buildDay: BUILD_DAY, buildLabel: `build ${BUILD_NAME}`, now: R, flat: true,
      before: { range: W_BEFORE, label: `przed: ${fmtS(BEFORE.mean)}` },
      after: { range: [BUILD_DAY, BUILD_DAY + r.values.length], label: `po: ${fmtS(r.mean)}` },
      result: `zmiana = ${fmtCh(r.q)}`,
      caption: 'W tym pokazie dane docierają do bazy od razu: zostaje tylko niepełny dzień.',
    });
  },
  readouts: (s) => {
    const r = t1Report(s.hour, s.full), share = dayPassed(MON * 24 + s.hour, MON);
    return [
      { label: 'poniedziałek: minęło sesji doby', text: fmtPct(share, 1), value: share },
      { label: 'dni w oknie „po”', text: fmtInt(r.values.length), value: r.values.length },
      { label: 'średnia po', text: fmtS(r.mean), value: r.mean, tag: 'po' },
      { label: 'wynik raportu', text: fmtCh(r.q), value: r.q, tag: 'wynik', strong: true },
    ];
  },
};
const T1_EARLY = t1Report(1, false), T1_LATE = t1Report(23, false), T1_FULL = t1Report(10, true);

// ───────────── pułapka 2: świeże dni zawsze „spadają” ─────────────

export const T2_DAYS = 15, T2_STREAM = 2, T2_NOW = 14 * 24 + 10, T2_LATER = 72;
interface T2 { counts: number[]; later: boolean }
/** Dzień d wobec tego samego dnia tydzień wcześniej, gdy oba odczytujemy w chwili R (prawda: ten sam ruch). */
export const t2Drop = (d: number, R: number): number => dayInBase(R, d) / dayInBase(R, d - 7) - 1;
const t2Demo: Demo<T2> = {
  params: [{ id: 'pozniej', label: 'Odczyt za 3 dni', kind: 'toggle', default: false }],
  init: (env: Env) => ({ counts: Array.from(generateHourlySessions({ days: T2_DAYS + 3, startWeekday: 0 }, env.rng(T2_STREAM)).count), later: env.params.pozniej === true }),
  view: (s) => {
    const R = T2_NOW + (s.later ? T2_LATER : 0);
    return calendarScene({
      bars: Array.from({ length: T2_DAYS }, (_, d) => dayBar(s.counts, d, R)), startWd: 0, buildDay: T2_DAYS, buildLabel: '', now: s.later ? null : R, flat: true,
      caption: s.later ? 'Te same dni odczytane trzy doby później: nadbudowy prawie zniknęły.' : 'Ostatnie 14 dni i dzisiejszy poranek, odczyt o 10:00. Nadbudowy z przerywanym konturem: sesje, które jeszcze nie dotarły.',
    });
  },
  readouts: (s) => {
    const R = T2_NOW + (s.later ? T2_LATER : 0);
    return [13, 12, 11].map((d, i) => {
      const q = t2Drop(d, R);
      return { label: `${['wczoraj', 'przedwczoraj', '3 dni temu'][i]} (${WD[wdOf(d, 0)]}) wobec ${WD[wdOf(d, 0)]} tydzień wcześniej`, text: fmtCh(q), value: q, tag: 'wynik', strong: i === 0 };
    });
  },
};

export const traps: Trap[] = [
  {
    id: 'niepelne-dni', title: 'Średnia z dni, w których są jakiekolwiek dane',
    claim: '„Średnią po dniach liczę z dni, w których są jakiekolwiek dane. Pomijam tylko puste dni.”',
    body: `Kusi, bo nic nie jest wymyślone: każdy dzień w średniej ma prawdziwe sesje. Ale pierwszy i ostatni dzień zakresu danych prawie zawsze są [[niepełny dzień|niepełne]]: zbieranie zaczęło się w środku dnia albo odczyt wypadł przed jego końcem. W pokazie raport z poniedziałku o 1:00 daje ${fmtCh(T1_EARLY.q)}, a o 23:00 już ${fmtCh(T1_LATE.q)} — te same dane, inna godzina. Wniosek: liczymy tylko dni, które są w danych w całości (dla średnich z [[rytm dobowy|rytmem dobowym]] to samo mówi lekcja 1.16).`,
    watch: `Przesuwaj suwak „Godzina odczytu w poniedziałek”: ostatni słupek rośnie przez dobę, a wynik skacze. Włącz „Tylko pełne dni”: wynik przestaje zależeć od godziny (${fmtCh(T1_FULL.q)}; zostaje błąd składu dni, który naprawia krok 3).`,
    demo: t1Demo,
    fix: { lessonId: '1.16', text: 'Rytm dobowy i niepełny dzień w średnich' },
  },
  {
    id: 'swiezy-spadek', title: 'Wczoraj spadło',
    claim: '„Wczoraj spadło o 4%. Trzeba działać.”',
    body: `Kusi, bo wczoraj jest „zamknięte”: doba się skończyła. Ale przy ${fmtPct(1 - IMMEDIATE)} [[dane spóźnione|danych spóźnionych]] wczorajsza doba odczytana o 10:00 ma w bazie ${fmtPct(dayInBase(T2_NOW, 13), 2)} swoich sesji, więc „spada” o ${fmtPct(-t2Drop(13, T2_NOW), 1)} bez żadnej przyczyny; przedwczorajsza o ${fmtPct(-t2Drop(12, T2_NOW), 1)}. Każdy świeży dzień wygląda gorzej. Wniosek: porównuj dni o tym samym „wieku danych” albo czekaj na [[kompletność danych|kompletność]]; na pulpicie oznaczaj dni niekompletne. O utracie logów i obcięciu mówi lekcja 5.12.`,
    watch: `Ostatnie dwa, trzy słupki mają nadbudowy z przerywanym konturem. Włącz „Odczyt za 3 dni”: spadek wczorajszej doby maleje do ${fmtCh(t2Drop(13, T2_NOW + T2_LATER))}.`,
    demo: t2Demo,
    fix: { lessonId: '12.11', text: 'Jakość danych' },
  },
];
