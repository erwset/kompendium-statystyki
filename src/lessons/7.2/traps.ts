/**
 * Lekcja 7.2 — pułapki. Pokazy używają tych samych serii eksperymentów co kroki (ten sam strumień i ziarno).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  ALPHA, DANCE_N, EFFECT, EXPERIMENTS, POWER, POWER_LOW, P_LOW, P_REPORTED, countBelow, countBetween, danceSeries, effectSeries,
  firstResult, mixCounts, nullSeries, nullShareBand, type Experiment, type Series,
} from './model';
import { fmtPv, sceneOf } from './scene';

const A = fmtNum(ALPHA);
const SHARES = [5, 10, 30, 50];

// ───────────────────────────── pułapka 1 ─────────────────────────────

interface MixState { first: Experiment; nul: Series; eff: Series }

const shareOf = (v: unknown): number => Number(v ?? 10) / 100;

const demoInverse: Demo<MixState> = {
  params: [{ id: 'czesc', label: 'Jaka część zmian działa', kind: 'choice', default: '10', options: SHARES.map((v) => ({ value: String(v), label: `${fmtInt(v)}%` })) }],
  init: (env) => ({ first: firstResult(env), nul: nullSeries(env), eff: effectSeries(env) }),
  view: (s, env) => {
    const { works, idle } = mixCounts(shareOf(env.params.czesc));
    return sceneOf({
      left: { kind: 'tasowania', exp: s.first, title: 'jak w lekcji 7.1' },
      right: {
        layers: [{ key: 'bez', ps: s.nul.pValues, count: idle, color: 'blue' }, { key: 'z', ps: s.eff.pValues, count: works, color: 'orange' }],
        alpha: ALPHA, alarmText: `p < ${A}: ${fmtInt(countBelow(s.eff.pValues, ALPHA, works) + countBelow(s.nul.pValues, ALPHA, idle))}`,
      },
      caption: 'Test i wynik po lewej się nie zmieniają. Zmienia się tylko to, jaka część zmian naprawdę działa.',
    });
  },
  readouts: (s, env) => {
    const f = shareOf(env.params.czesc);
    const { works, idle } = mixCounts(f);
    const b = countBetween(s.nul.pValues, P_LOW, ALPHA, idle);
    const t = countBetween(s.eff.pValues, P_LOW, ALPHA, works);
    return [
      { label: `p od ${fmtNum(P_LOW)} do ${A}: ze świata bez efektu (rachunek)`, text: fmtPct(nullShareBand(f)), value: nullShareBand(f), tag: 'bez', strong: true },
      { label: 'to samo w tym losowaniu', text: b + t > 0 ? `${fmtInt(b)} z ${fmtInt(b + t)}` : 'brak wyników w tym przedziale', tag: 'bez' },
      { label: 'wartość p porównania po lewej', text: fmtPv(s.first.pValue), tag: 'wynik' },
    ];
  },
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

interface DanceState { eff: Series; dance: Float64Array; shown: number }

const demoDance: Demo<DanceState> = {
  params: [],
  init: (env) => ({ eff: effectSeries(env), dance: new Float64Array(0), shown: 0 }),
  view: (s) => sceneOf({
    left: { kind: 'taniec', ps: s.dance, shown: s.shown },
    right: { layers: [{ key: 'z', ps: s.eff.pValues, count: EXPERIMENTS, color: 'orange' }], alpha: ALPHA, alarmText: `p < ${A}: ${fmtInt(countBelow(s.eff.pValues, ALPHA))}` },
    caption: s.shown > 0 ? 'Każda kropka to jedno powtórzenie badania w tym samym świecie z efektem.' : `Kliknij „${fmtInt(DANCE_N)} powtórzeń”.`,
  }),
  readouts: (s) => [
    { label: `powtórzenia z p < ${A}`, text: s.shown > 0 ? `${fmtInt(countBelow(s.dance, ALPHA, s.shown))} z ${fmtInt(s.shown)}` : 'brak', tag: 'istotne', strong: true },
    { label: 'z dzwonu', text: fmtPct(POWER), value: POWER },
  ],
  actions: [{
    id: 'taniec', label: `${fmtInt(DANCE_N)} powtórzeń`,
    *run(s, env) {
      const d = danceSeries(env).pValues;
      for (let i = 1; i < DANCE_N; i++) yield { ...s, dance: d, shown: i };
      return { ...s, dance: d, shown: DANCE_N };
    },
    progress: (s) => s.shown / DANCE_N,
  }],
};

// ───────────────────────────── pułapka 3 ─────────────────────────────

interface MissState { eff: Series }

const demoMiss: Demo<MissState> = {
  params: [{ id: 'przeoczone', label: `Podświetl p ≥ ${A}`, kind: 'toggle', default: false }],
  init: (env) => ({ eff: effectSeries(env) }),
  view: (s, env) => {
    const on = env.params.przeoczone === true;
    return sceneOf({
      left: { kind: 'tasowania', exp: s.eff.first, title: 'tydzień z efektem' },
      right: { layers: [{ key: 'z', ps: s.eff.pValues, count: EXPERIMENTS, color: 'orange' }], alpha: ALPHA, misses: on, alarmText: `p < ${A}: ${fmtInt(countBelow(s.eff.pValues, ALPHA))}` },
      caption: on ? `Podświetlone: eksperymenty z prawdziwym efektem, które dały p ≥ ${A}.` : `Wszystkie ${fmtInt(EXPERIMENTS)} eksperymentów pochodzi ze świata, w którym build działa.`,
      ...(on ? { emphasize: ['przeoczone'] } : {}),
    });
  },
  readouts: (s) => {
    const miss = EXPERIMENTS - countBelow(s.eff.pValues, ALPHA);
    return [
      { label: 'przeoczone', text: `${fmtInt(miss)} z ${fmtInt(EXPERIMENTS)}`, value: miss, tag: 'przeoczone', strong: true },
      { label: 'z dzwonu', text: fmtPct(1 - POWER), value: 1 - POWER },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'odwrocony-warunek',
    title: 'Wartość p czytana od drugiej strony',
    claim: `„p = ${fmtNum(P_REPORTED)}, czyli jest ${fmtPct(P_REPORTED)} szans, że build nic nie dał.”`,
    body: `Kusi, bo brzmi jak ta sama liczba czytana od drugiej strony. Ale wartość p liczy się **zakładając**, że build nic nie robi: to szansa wyniku przy tym założeniu, a nie szansa samego założenia. Żeby odwrócić warunek, trzeba wiedzieć, jaka część zmian w ogóle działa ([[częstość bazowa]], lekcja 2.7). Rachunek dla wyników z p między ${fmtNum(P_LOW)} a ${A}: część ze świata bez efektu = (1 − część działających) × ${fmtFixed(ALPHA - P_LOW, 2)} / ((1 − część działających) × ${fmtFixed(ALPHA - P_LOW, 2)} + część działających × (${fmtFixed(POWER, 3)} − ${fmtFixed(POWER_LOW, 3)})). Tu ${fmtFixed(POWER_LOW, 3)} to odsetek p < ${fmtNum(P_LOW)} przy efekcie ${fmtNum(EFFECT)} ms. Wynik: od ${fmtPct(nullShareBand(SHARES[0] / 100))} (gdy działa ${fmtPct(SHARES[0] / 100)} zmian) do ${fmtPct(nullShareBand(SHARES[3] / 100))} (gdy działa ${fmtPct(SHARES[3] / 100)}).`,
    watch: `Przełączaj „Jaka część zmian działa”. Odczyt „ze świata bez efektu” skacze od ${fmtPct(nullShareBand(SHARES[0] / 100))} do ${fmtPct(nullShareBand(SHARES[3] / 100))}, a porównanie po lewej i jego wartość p stoją w miejscu.`,
    demo: demoInverse,
    fix: { lessonId: '7.13', text: 'Szansa, że zmiana jest poprawą' },
  },
  {
    id: 'powtorzenie',
    title: 'Istotne raz, istotne zawsze?',
    claim: `„Wyszło istotnie, więc powtórzenie też wyjdzie istotnie — mamy ${fmtPct(1 - P_REPORTED)} pewności.”`,
    body: `Kusi, bo ${fmtPct(1 - P_REPORTED)} to 100% − ${fmtPct(P_REPORTED)}. Ale nawet gdy prawdziwy efekt to dokładnie zmierzone ${fmtNum(EFFECT)} ms, powtórzenie z tą samą liczbą sesji daje p < ${A} tylko w ok. ${fmtPct(POWER)} przypadków (rachunek z dzwonu). Prawdziwy efekt leży tuż za granicą istotności, więc zmierzona różnica w nowej próbie wypada po jednej albo po drugiej stronie granicy mniej więcej po równo.`,
    watch: `Kliknij „${fmtInt(DANCE_N)} powtórzeń”. Kropki z jednego świata z efektem rozsypują się po kilku rzędach wielkości na osi logarytmicznej; zwykle mniej więcej połowa ląduje poniżej ${A}.`,
    demo: demoDance,
    fix: { lessonId: '7.3', text: 'Dwa rodzaje błędów i moc' },
  },
  {
    id: 'brak-dowodu',
    title: 'Nieistotne to nie „brak”',
    claim: '„p = 0,30, więc build na pewno nic nie zmienia.”',
    body: `Kusi, bo „nieistotne” brzmi jak „nie ma”. Ale wysoka wartość p mówi tylko, że dane pasują do świata bez efektu — pasują też do świata z efektem. Przy prawdziwym efekcie ${fmtNum(EFFECT)} ms aż ok. ${fmtPct(1 - POWER)} eksperymentów (z dzwonu) daje p ≥ ${A}. Brak dowodu to nie dowód braku.`,
    watch: `Włącz „Podświetl p ≥ ${A}”. Wyróżnione zostają wszystkie eksperymenty, w których build naprawdę działał, a test tego nie wykazał; odczyt „przeoczone” podaje ich liczbę.`,
    demo: demoMiss,
    fix: { lessonId: '7.12', text: 'Równoważność i „nie gorzej niż”' },
  },
];
