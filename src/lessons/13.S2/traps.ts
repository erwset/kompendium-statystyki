/** Lekcja 13.S2 — pułapki: p99 z próby, nadpróbkowanie bez wag, „liczebność się zgadza”. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  ALPHA, BASE_RATE, BROKEN_LOSS, CHI_CRIT, NEW_SHARE, P99, Q99, SHARE_RAW, SHARE_W, STREAM_TRAP, WEEK_N, compositionCheck, countCheck,
  PROPOSAL, drawP99Week, expectedWeek, marginOf, rowOf,
} from './model';
import { checksScene, p99Scene, pEq, reqText, shareText, weightsScene } from './scene';

export const TRAP_WEEKS = 20;
type P99Week = { sample: number; full: number };
const spread = (xs: number[]): number => Math.max(...xs) - Math.min(...xs);
const p99Demo: Demo<{ weeks: P99Week[] }> = {
  params: [],
  init: (env) => ({ weeks: [drawP99Week(env.rng(STREAM_TRAP))] }),
  view: (s) => p99Scene(s.weeks, TRAP_WEEKS, `Pomarańczowe: p99 z próby ${fmtPct(BASE_RATE)}. Niebieskie: p99 z liczników 100%. Przerywana: p99 modelu.`),
  readouts: (s) => [
    { label: 'tygodnie', text: fmtInt(s.weeks.length), value: s.weeks.length },
    { label: 'rozstęp p99 z próby', text: `${fmtFixed(spread(s.weeks.map((w) => w.sample)), 2)} s`, value: spread(s.weeks.map((w) => w.sample)), tag: 'proba', strong: true },
    { label: 'rozstęp p99 z liczników', text: `${fmtFixed(spread(s.weeks.map((w) => w.full)), 2)} s`, value: spread(s.weeks.map((w) => w.full)), tag: 'liczniki' },
  ],
  actions: [{
    id: 'tygodnie', label: `${fmtInt(TRAP_WEEKS)} tygodni`,
    *run(_s, env) {
      const r = env.rng(STREAM_TRAP), weeks: P99Week[] = [];
      for (let k = 0; k < TRAP_WEEKS; k++) {
        weeks.push(drawP99Week(r));
        if (k < TRAP_WEEKS - 1) yield { weeks: [...weeks] };
      }
      return { weeks };
    },
    progress: (s) => s.weeks.length / TRAP_WEEKS,
  }],
};

const weightsDemo: Demo<{ weighted: boolean }> = {
  params: [{ id: 'wagi', label: 'Wagi w analizie', kind: 'toggle', default: false }],
  init: (env) => ({ weighted: env.params.wagi === true }),
  view: (s) => weightsScene(s.weighted, `Klocki w kolorze akcentu: sesje z awarią w Tunelu (wszystkie). Pozostałe: ${fmtPct(BASE_RATE)} sesji.`),
  readouts: (s) => [{ label: 'udział awarii w Tunelu', text: shareText(s.weighted ? SHARE_W : SHARE_RAW), value: s.weighted ? SHARE_W : SHARE_RAW, tag: s.weighted ? 'zgodne' : 'odchylenie', strong: true }],
};

const checksDemo: Demo<{ loss: number }> = {
  params: [{ id: 'usterka', label: 'Usterka: utrata nowych graczy', kind: 'slider', default: 0, min: 0, max: 60, step: 5, format: (v) => `${fmtInt(v)}%` }],
  init: (env) => ({ loss: Number(env.params.usterka) / 100 }),
  view: (s) => {
    const w = expectedWeek(BASE_RATE, s.loss);
    return checksScene(countCheck([w], BASE_RATE), compositionCheck([w]), CHI_CRIT, 'Jeden tydzień, wartości oczekiwane (bez losowania). Kreska: granica alarmu.');
  },
  readouts: (s) => {
    const w = expectedWeek(BASE_RATE, s.loss);
    return [
      { label: 'graczy w próbie', text: fmtInt(Math.round(w.n)), value: Math.round(w.n) },
      { label: 'nowi w próbie', text: `${fmtFixed((100 * w.inNew) / w.n, 1)}%`, value: w.inNew / w.n },
      { label: 'liczebność', text: pEq(countCheck([w], BASE_RATE).p) },
      { label: 'skład', text: pEq(compositionCheck([w]).p) },
    ];
  },
};

const M = marginOf('p99', PROPOSAL), EB = expectedWeek(BASE_RATE, BROKEN_LOSS), E0 = expectedWeek(BASE_RATE, 0);
export const traps: Trap[] = [
  {
    id: 'p99-z-proby', title: 'p99 z próby',
    claim: `„Policzę p99 z próby ${fmtPct(BASE_RATE)}, przecież to ta sama tabela.”`,
    body: `Kusi, bo średnia z próby wychodzi dobrze. Ale p99 opiera się na ok. ${fmtInt(WEEK_N * BASE_RATE * (1 - Q99))} najwolniejszych ładowaniach z ${fmtInt(WEEK_N * BASE_RATE)}: kilka wolnych ładowań więcej albo mniej przesuwa wynik. Przedział 95% dla p99 z próby to ±${fmtFixed(M, 2)} s przy wymogu ${reqText('p99', rowOf('p99').req)} ([[statystyka pozycyjna]], lekcja 6.7). Czas ładowania to jedna liczba na sesję, więc p99 liczymy z liczników lekkich dla 100% sesji.`,
    watch: `Kliknij „${fmtInt(TRAP_WEEKS)} tygodni” i porównaj rozstęp obu serii w odczytach. Kreski w kolorze akcentu to wymóg wokół p99 modelu (${fmtNum(P99, 1)} s). Niebieskie punkty (liczniki 100%) też lekko się ruszają: to prawdziwe różnice między tygodniami, a nie błąd próby. Pomarańczowe (próba ${fmtPct(BASE_RATE)}) dokładają do nich błąd losowania ${fmtPct(BASE_RATE)} sesji.`,
    demo: p99Demo,
    fix: { lessonId: '5.20', text: 'Dokładność oszacowania i liczebność próby' },
  },
  {
    id: 'bez-wag', title: 'Nadpróbkowanie bez wag',
    claim: '„Nadpróbkowałem awarie, więc próba lepiej je widzi i odsetek z próby jest dokładniejszy.”',
    body: `Kusi, bo próba ma więcej przypadków i analiza pozycji przed awarią naprawdę zyskuje. Ale bez wag udział rzadkich sesji jest zawyżony: ${shareText(SHARE_RAW)} zamiast ${shareText(SHARE_W)}. Każda sesja z awarią w Tunelu ma [[szansa wylosowania|szansę wylosowania]] 1, pozostałe ${fmtNum(BASE_RATE, 2)}; odsetek liczony bez [[waga|wag]] miesza te dwie grupy tak, jakby miały tę samą szansę ([[nadpróbkowanie]], lekcja 5.10).`,
    watch: 'Włącz i wyłącz przełącznik „Wagi w analizie”. Patrz na wysokość klocków i na udział w odczycie.',
    demo: weightsDemo,
    fix: { lessonId: '5.9', text: 'Szansa wylosowania i wagi' },
  },
  {
    id: 'liczebnosc', title: 'Liczebność się zgadza',
    claim: '„Liczebność próby się zgadza, więc sampler działa.”',
    body: `Kusi, bo to najprostsza kontrola. Ale usterka obejmująca małą grupę ledwo zmienia liczebność: przy utracie ${fmtPct(BROKEN_LOSS)} nowych graczy w próbie jest ${fmtInt(EB.n)} zamiast ${fmtInt(E0.n)} (${pEq(countCheck([EB], BASE_RATE).p)}). Za to skład zmienia się mocno: nowych ${fmtFixed((100 * EB.inNew) / EB.n, 1)}% zamiast ${fmtPct(NEW_SHARE)} (${pEq(compositionCheck([EB]).p)}). Kontrola [[reprezentatywność|reprezentatywności]] porównuje skład z cechami znanymi dla wszystkich (logi logowania).`,
    watch: `Przesuń suwak usterki z 0 do ${fmtPct(BROKEN_LOSS)}. Pierwszy słupek zostaje przed granicą alarmu (p = ${fmtNum(ALPHA, 2)}), drugi ją przekracza.`,
    demo: checksDemo,
    fix: { lessonId: '5.23', text: 'Kontrola reprezentatywności próby' },
  },
];
