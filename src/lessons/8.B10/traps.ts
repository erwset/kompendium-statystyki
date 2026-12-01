/**
 * Lekcja 8.B10 — pułapki: (1) „wąsy się nakładają, więc różnicy nie ma”, (2) „3 000 sesji to 3 000 niezależnych prób”,
 * (3) „odsetek spadł — to zasługa buildu” (efekt składu sprzętu).
 */
import { fmtFixed, fmtInt, fmtP, fmtPct } from '../../engine/format';
import type { Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import type { Rng } from '../../stats/rng';
import { CRASH_CHANCE, HARDWARE } from '../../world';
import { AFTER_CHANCE, ALPHA, ICC, N_SESSIONS, PLAYER_M_VALUES, SHARES_AFTER, SHARES_BEFORE, alarms, drawCrashes, mixRate, numsOf } from './model';
import { FLAT_ALL, FLAT_CAM, flatPair, hardwareChart, pct2, pp1, pp2, type Counts } from './scene';

const P_BEFORE = CRASH_CHANCE[1];
export const OVERLAP_N_VALUES = [500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7000, 10000];
export const countsAt = (n: number, pB = P_BEFORE, pA = AFTER_CHANCE): Counts => ({ kB: Math.round(pB * n), nB: n, kA: Math.round(pA * n), nA: n });
const whiskersOverlap = (c: Counts): boolean => {
  const n = numsOf(c.kB, c.nB, c.kA, c.nA);
  return Math.min(n.wBefore[1], n.wAfter[1]) > Math.max(n.wBefore[0], n.wAfter[0]);
};

// ───────────────────────────── pułapka 1: nakładające się wąsy ─────────────────────────────

const overlapDemo: Demo<{ c: Counts }> = {
  intro: `Odsetki stałe (${fmtPct(P_BEFORE)} i ${fmtPct(AFTER_CHANCE)}), zmienia się tylko liczba sesji w każdym tygodniu. Szukaj liczebności, przy których wąsy słupków zachodzą, a przedział różnicy mimo to omija zero.`,
  params: [{ id: 'n', label: 'sesji w każdym tygodniu', kind: 'slider', default: N_SESSIONS, values: OVERLAP_N_VALUES, format: (v) => fmtInt(v) }],
  init: (env: Env) => ({ c: countsAt(Number(env.params.n)) }),
  view: (s) => ({ camera: FLAT_CAM, actors: flatPair(s.c, { whiskers: 1, pooled: 0, ruler: 0, ci: 1 }, 'p1'), caption: 'U góry wąsy Wilsona obu tygodni, na dole przedział różnicy przed − po.' }),
  readouts: (s) => {
    const n = numsOf(s.c.kB, s.c.nB, s.c.kA, s.c.nA);
    const over = whiskersOverlap(s.c);
    const covers = n.lo <= 0 && n.hi >= 0;
    return [
      { label: 'wąsy słupków', text: over ? 'zachodzą' : 'rozłączne' },
      { label: 'przedział różnicy (pp)', text: `${pp2(n.lo)} … ${pp2(n.hi)}` },
      { label: 'przedział różnicy', text: covers ? 'obejmuje zero' : 'omija zero', strong: true },
      { label: 'wartość p', text: fmtP(n.p), value: n.p },
    ];
  },
};

// ───────────────────────────── pułapka 2: gracze z wieloma sesjami ─────────────────────────────

const T2_WEEKS = 1000;
const T2_CHUNK = 50;

interface PlayersState {
  m: number;
  c: Counts;
  weeks: { done: number; alarms: number } | null;
}

const drawWeek = (m: number, rng: Rng): Counts => ({
  kB: drawCrashes(rng, N_SESSIONS, P_BEFORE, m, ICC),
  nB: N_SESSIONS,
  kA: drawCrashes(rng, N_SESSIONS, P_BEFORE, m, ICC),
  nA: N_SESSIONS,
});
const rateOf = (w: { done: number; alarms: number }): number => w.alarms / Math.max(1, w.done);

const playersDemo: Demo<PlayersState> = {
  intro: `Świat bez efektu: szansa awarii ${fmtPct(P_BEFORE)} w obu tygodniach, po ${fmtInt(N_SESSIONS)} sesji. Gracze różnią się skłonnością do awarii (podobieństwo sesji jednego gracza ${fmtFixed(ICC, 1)}). Ustaw liczbę sesji na gracza i puść ${fmtInt(T2_WEEKS)} tygodni.`,
  params: [{ id: 'm', label: 'sesji na gracza', kind: 'slider', default: 1, values: PLAYER_M_VALUES, format: (v) => fmtInt(v) }],
  init: (env: Env) => {
    const m = Number(env.params.m);
    return { m, c: drawWeek(m, env.rng(21)), weeks: null };
  },
  view: (s) => {
    const labels: LabelItem[] = s.weeks
      ? [{ key: 'w', pos: [-10.6, 6.1, 0], text: `${fmtInt(s.weeks.done)} tygodni: fałszywe alarmy ${fmtPct(rateOf(s.weeks), 1)}`, style: 'value', anchor: 'left' }]
      : [];
    return { camera: FLAT_CAM, actors: [...flatPair(s.c, { whiskers: 1, pooled: 0, ruler: 0, ci: 1 }, 'p2'), { kind: 'labels', id: 'p2-tygodnie', items: labels }], caption: 'Jeden tydzień ze świata bez efektu: obie szanse są równe.' };
  },
  readouts: (s) => {
    const n = numsOf(s.c.kB, s.c.nB, s.c.kA, s.c.nA);
    const out: Readout[] = [
      { label: 'graczy w tygodniu', text: fmtInt(Math.ceil(N_SESSIONS / s.m)) },
      { label: 'z (ten tydzień)', text: fmtFixed(n.z, 2), value: n.z },
      { label: 'wartość p (ten tydzień)', text: fmtP(n.p), value: n.p },
    ];
    if (s.weeks) out.push({ label: `fałszywe alarmy (nominalnie ${fmtPct(ALPHA)})`, text: fmtPct(rateOf(s.weeks), 1), value: rateOf(s.weeks), strong: true });
    return out;
  },
  actions: [
    {
      id: 'tygodnie',
      label: `${fmtInt(T2_WEEKS)} tygodni bez efektu`,
      run: function* (s, env) {
        const rng = env.rng(22);
        let w = { done: 0, alarms: 0 };
        for (let i = 0; i < T2_WEEKS; i++) {
          const c = drawWeek(s.m, rng);
          w = { done: w.done + 1, alarms: w.alarms + (alarms(c.kB, c.nB, c.kA, c.nA) ? 1 : 0) };
          if ((i + 1) % T2_CHUNK === 0 && i + 1 < T2_WEEKS) yield { ...s, weeks: w };
        }
        return { ...s, weeks: w };
      },
      progress: (s) => (s.weeks ? s.weeks.done / T2_WEEKS : 0),
    },
  ],
};

// ───────────────────────────── pułapka 3: skład sprzętu ─────────────────────────────

const compositionDemo: Demo<{ classes: boolean }> = {
  intro: 'Szanse awarii w każdej klasie sprzętu są takie same przed i po. Zmienia się tylko to, kto przyszedł grać. Włącz „cały sprzęt”, żeby rozbić wynik na klasy.',
  params: [{ id: 'caly', label: 'cały sprzęt', kind: 'toggle', default: false }],
  init: (env: Env) => ({ classes: env.params.caly === true }),
  view: (s) => ({
    camera: FLAT_CAM,
    actors: hardwareChart(FLAT_ALL, SHARES_BEFORE, SHARES_AFTER, s.classes, 'p3'),
    caption: s.classes ? 'W każdej klasie słupki przed i po są równe; ogółem spada.' : 'Raport bez podziału: ogółem awarii mniej.',
  }),
  readouts: (s) => {
    const b = mixRate(SHARES_BEFORE);
    const a = mixRate(SHARES_AFTER);
    const out: Readout[] = [
      { label: 'ogółem przed', text: `${pct2(b)}%`, value: b },
      { label: 'ogółem po', text: `${pct2(a)}%`, value: a },
      { label: 'spadek ogółem (pp)', text: pp1(b - a), value: (b - a) * 100, strong: true },
    ];
    if (s.classes) HARDWARE.forEach((h, i) => out.push({ label: `zmiana w klasie: ${h.name} (pp)`, text: pp1(CRASH_CHANCE[i] - CRASH_CHANCE[i]) }));
    return out;
  },
};

const b3 = mixRate(SHARES_BEFORE);
const a3 = mixRate(SHARES_AFTER);
const lessonNums = numsOf(Math.round(P_BEFORE * N_SESSIONS), N_SESSIONS, Math.round(AFTER_CHANCE * N_SESSIONS), N_SESSIONS);

export const traps: Trap[] = [
  {
    id: 'nakladanie',
    title: 'Nakładające się przedziały',
    claim: '„Przedziały słupków się nakładają, więc różnicy nie ma.”',
    body: `Kusi, bo tak czyta się wykres: skoro wąsy się stykają, oba tygodnie „mogą mieć” ten sam odsetek. Ale niepewność różnicy nie jest sumą dwóch wąsów. Błędy dodają się jak kwadraty (zob. 6.6): błąd standardowy różnicy to pierwiastek z sumy kwadratów obu błędów, a to mniej niż ich suma. W danych lekcji wąsy zachodzą od ${pct2(Math.max(lessonNums.wBefore[0], lessonNums.wAfter[0]))} do ${pct2(Math.min(lessonNums.wBefore[1], lessonNums.wAfter[1]))}%, a przedział różnicy wynosi od ${pp2(lessonNums.lo)} do ${pp2(lessonNums.hi)} punktu procentowego i p = ${fmtP(lessonNums.p)}. Przy odsetkach ${fmtPct(P_BEFORE)} i ${fmtPct(AFTER_CHANCE)} jest cały zakres liczebności, w którym wąsy jeszcze zachodzą, a przedział różnicy już omija zero — znajdź go suwakiem.`,
    watch: 'Przesuwaj liczbę sesji. Znajdź ustawienia, przy których odczyt mówi naraz „zachodzą” i „omija zero”.',
    demo: overlapDemo,
    fix: { lessonId: '7.6', text: 'Test a przedział' },
  },
  {
    id: 'gracze',
    title: 'Sesje jednego gracza',
    claim: `„${fmtInt(N_SESSIONS)} sesji to ${fmtInt(N_SESSIONS)} niezależnych prób.”`,
    body: 'Kusi, bo wiersz w tabeli to sesja. Ale sesje jednego gracza awariują podobnie: ten sam sprzęt, te same sterowniki, te same nawyki. Gracz skłonny do awarii przenosi tę skłonność na wszystkie swoje sesje. Test liczy je jak niezależne, więc zaniża błąd standardowy i alarmuje za często, nawet gdy build niczego nie zmienił.',
    watch: `Puść ${fmtInt(T2_WEEKS)} tygodni przy ${fmtInt(PLAYER_M_VALUES[0])} sesji na gracza, potem przy ${fmtInt(PLAYER_M_VALUES[2])} i ${fmtInt(PLAYER_M_VALUES[3])}. Porównaj odsetek fałszywych alarmów z nominalnymi ${fmtPct(ALPHA)}.`,
    demo: playersDemo,
    fix: { lessonId: '6.9', text: 'Bootstrap grupowy po graczach' },
  },
  {
    id: 'sklad',
    title: 'Inny skład sprzętu',
    claim: '„Odsetek spadł — to zasługa buildu.”',
    body: `Kusi, bo build to jedyna zmiana, o której wiemy. Ale w tygodniu po przyszło więcej graczy z mocnym sprzętem (${fmtInt(SHARES_BEFORE[2] * 100)}% → ${fmtInt(SHARES_AFTER[2] * 100)}%), a mocny sprzęt awariuje rzadziej. Ogółem odsetek = udział słabego × ${fmtInt(CRASH_CHANCE[0] * 100)}% + udział średniego × ${fmtInt(CRASH_CHANCE[1] * 100)}% + udział mocnego × ${fmtInt(CRASH_CHANCE[2] * 100)}%. Przed: ${pct2(b3)}%, po: ${pct2(a3)}% — spadek o ${pp1(b3 - a3)} punktu procentowego przy niezmienionych szansach w każdej klasie. To [[efekt składu]].`,
    watch: 'Włącz „cały sprzęt”: ogółem spadek, w każdej klasie zero.',
    demo: compositionDemo,
    fix: { lessonId: '1.14', text: 'Efekt składu' },
  },
];
