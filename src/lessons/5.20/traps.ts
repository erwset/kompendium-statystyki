import { fmtCount, fmtFixed, fmtInt, krotnie, verbFor } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { DEFF, LOAD, LOAD_E, PLAN_N, PLAN_RATE, QS, TARGET, TRAP1_N, TRIALS, Z, spread, trap1Sim, trap2Sim } from './model';
import { histScene, pct1, pm } from './scene';

const sec = (x: number): string => fmtFixed(x, 2);
const TRUE_P99 = LOAD.quantile(QS[2]);
/** Dokładność p99 ze wzoru przy n = 733: 2 × √(0,99 × 0,01 / 733) / gęstość w p99 ≈ 0,84 s. */
export const P99_MARGIN = (Z * Math.sqrt((QS[2] * (1 - QS[2])) / TRAP1_N)) / LOAD.density(TRUE_P99);

interface T1 { p99: boolean; means: readonly number[]; p99s: readonly number[] }
const demo1: Demo<T1> = {
  params: [{ id: 'p99', label: 'Pokaż też p99 z tych samych prób', kind: 'toggle', default: false }],
  init: (env) => ({ p99: Boolean(env.params.p99), ...trap1Sim(env) }),
  view: (s) => histScene({
    series: [
      { key: 'srednia', values: s.means, truth: LOAD.mean, truthText: `prawda ${sec(LOAD.mean)} s`, label: 'średnia', color: 'orange' },
      ...(s.p99 ? [{ key: 'p99', values: s.p99s, truth: TRUE_P99, truthText: `prawda ${sec(TRUE_P99)} s`, label: 'p99', color: 'orange' as const }] : []),
    ],
    domain: [2, 10], bin: 0.1, band: LOAD_E, unit: 'czas ładowania [s]', digits: 0, yMax: 400,
    caption: `Słupki: wyniki ${fmtInt(TRIALS)} prób, każda z ${fmtInt(TRAP1_N)} sesji. Pasy wokół prawdy: ±${sec(LOAD_E)} s.`,
  }),
  readouts: (s) => [
    { label: 'średnia: 2 × rozrzut wyników', text: `±${sec(Z * spread(s.means))} s`, value: Z * spread(s.means), strong: !s.p99 },
    ...(s.p99 ? [{ label: 'p99: 2 × rozrzut wyników', text: `±${sec(Z * spread(s.p99s))} s`, value: Z * spread(s.p99s), strong: true }] : []),
  ],
};

interface T2 { users: boolean; truth: number; sessions: readonly number[]; usersEst: readonly number[] }
const demo2: Demo<T2> = {
  params: [{ id: 'users', label: 'Losujemy użytkowników (zamiast sesji)', kind: 'toggle', default: false }],
  init: (env) => { const t = trap2Sim(env); return { users: Boolean(env.params.users), truth: t.truth, sessions: t.sessions, usersEst: t.users }; },
  view: (s) => histScene({
    series: [{
      key: s.users ? 'uzytkownicy' : 'sesje', values: (s.users ? s.usersEst : s.sessions).map((v) => v * 100), truth: s.truth * 100,
      truthText: `tydzień: ${fmtFixed(s.truth * 100, 2)}%`, label: s.users ? 'losujemy użytkowników' : 'losujemy sesje', color: 'orange',
    }],
    domain: [12.5, 17.5], bin: 0.1, band: TARGET * 100, unit: 'odsetek awarii w próbie [%]', digits: 1, yMax: 100,
    caption: `Słupki: odsetek awarii w ${fmtInt(TRIALS)} próbach. Pas wokół odsetka tygodnia: ${pm(TARGET)}.`,
  }),
  readouts: (s) => {
    const es = Z * spread(s.sessions), eu = Z * spread(s.usersEst);
    return [
      { label: 'losujemy sesje: 2 × rozrzut', text: pm(es), value: es * 100, strong: !s.users },
      { label: 'losujemy użytkowników: 2 × rozrzut', text: pm(eu), value: eu * 100, strong: s.users },
      { label: 'ile razy większy rozrzut', text: krotnie(eu / es, 2), value: eu / es },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'p99-z-tej-samej-proby', title: 'Na średnią starcza, więc na p99 też',
    claim: `„${fmtCount(TRAP1_N, 'sesja', 'sesje', 'sesji')} ${verbFor(TRAP1_N, 'daje', 'dają', 'daje')} średni czas ładowania z dokładnością ±${sec(LOAD_E)} s, więc z tej samej próby podam też p99”.`,
    body: `Wzór na liczebność liczy się osobno dla każdej metryki. ${fmtCount(TRAP1_N, 'sesja', 'sesje', 'sesji')} ${verbFor(TRAP1_N, 'wystarcza', 'wystarczają', 'wystarcza')} dla średniej, ale o p99 decyduje 1% najdłuższych ładowań, czyli ok. ${fmtInt(Math.round(TRAP1_N / 100))} wartości w ogonie. Wzór daje dla p99 dokładność ok. ±${sec(P99_MARGIN)} s — ${krotnie(P99_MARGIN / LOAD_E, 0)} gorszą niż cel.`,
    watch: `Włącz „Pokaż też p99”. Z tych samych ${fmtInt(TRIALS)} prób średnia trzyma się wąskiego pasa, a p99 rozlewa się na kilka sekund.`,
    demo: demo1,
    fix: { lessonId: '6.7', text: 'przedziały dla percentyli' },
  },
  {
    id: 'zla-jednostka', title: 'Liczebność w wierszach albo w złej jednostce',
    claim: `„Mam ${fmtInt(PLAN_N)} sesji, czyli ${fmtInt(PLAN_N)} niezależnych obserwacji, nawet gdy losuję użytkowników”.`,
    body: `Wzór zakłada, że każda sesja trafia do próby niezależnie. Gdy losujemy użytkowników (${pct1(PLAN_RATE)} z nich, ze wszystkimi sesjami), sesje jednego użytkownika są do siebie podobne i niosą mniej informacji. Efekt schematu ${fmtFixed(DEFF, 2)} powiększa rozrzut √${fmtFixed(DEFF, 2)} = ${fmtFixed(Math.sqrt(DEFF), 2)} raza: dokładność ${pm(TARGET * Math.sqrt(DEFF))} zamiast ${pm(TARGET)}. Pokaz zakłada, że każdy dzień tygodnia to inni gracze; gdy ci sami wracają przez tydzień, grupy i efekt schematu są większe.`,
    watch: `Przełącz „Losujemy użytkowników”. Pomarańczowe słupki rozlewają się poza pas ${pm(TARGET)}, choć sesji jest średnio tyle samo.`,
    demo: demo2,
    fix: { lessonId: '5.8', text: 'efekt schematu' },
  },
];
