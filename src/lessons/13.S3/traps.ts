/** Lekcja 13.S3 — pułapki: bilans to nie droga; mapa minut; wizyty zamiast sesji. Stany pokazów są małe (ustawienia), liczby z pamięci podręcznej. */
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtFixed, fmtInt, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { DEFAULT_ZONE_CHAIN } from '../../world';
import {
  ARE, CHAIN_AFTER, GAL, HOL, N_PERIOD, SHUFFLES, STREAM_AFTER, STREAM_BEFORE, STREAM_VISITS, TAR, TESTER_MIN, VISIT_SHUFFLES, Z,
  clean, compare, drawData, drawPeriod, memo, permOf, permuteVisits, type Compare,
} from './model';
import { CAM_TRAP, CHART_TRAP, NAMES, PLAN_SMALL, forestActors, legend, pct1, planActors, pts, scene } from './scene';

const maxOf = (xs: number[]): number => Math.max(...xs, 1e-9);
export const N_MORE = N_PERIOD * 1.5;
const perHour = (c: Compare, a: number, b: number): number => c.fA.counts[a][b] / c.fA.hours;

// 1. bilans a droga
const doorsCase = memo(({ seed, doors }: { seed: number; doors: boolean }) => {
  const d = drawData(makeEnv(seed, {}), N_PERIOD, undefined, undefined, doors);
  return compare(d.before, clean(d.afterRaw));
}, 4);
const doorsDemo: Demo<{ seed: number; doors: boolean }> = {
  params: [{ id: 'drzwi', label: 'Otwórz drzwi Galeria–Taras', kind: 'toggle', default: false }],
  init: (env) => ({ seed: env.seed, doors: Boolean(env.params.drzwi) }),
  view: (s) => {
    const c = doorsCase(s);
    return scene([
      ...planActors({ mode: 'roznica', values: c.d, texts: c.d.map((v) => pts(v)), scaleMax: maxOf(c.d.map(Math.abs)), flows: { before: c.fB, after: c.fA }, corridor: s.doors }, PLAN_SMALL),
      { ...legend('Liczby: zmiana udziału', 3.2, 2.6), id: 'legenda-1' },
      { ...legend('(punkty procentowe).', 2.5, 2.6), id: 'legenda-2' },
      { ...legend('Strzałka: przejścia', 1.3, 2.6), id: 'legenda-3' },
      { ...legend('na godzinę gry po.', 0.6, 2.6), id: 'legenda-4' },
    ], s.doors ? 'Drzwi otwarte (tylko w symulacji): przerywane strzałki łączą Galerię z Tarasem.' : 'Bez drzwi: cała zmiana Tarasu przychodzi strzałką z Holu.', [], CAM_TRAP);
  },
  readouts: (s) => {
    const c = doorsCase(s);
    return [
      { label: 'zmiana udziału Galerii', text: `${pts(c.d[GAL])} punktu procentowego`, tag: 'galeria' },
      { label: 'zmiana udziału Tarasu', text: `${pts(c.d[TAR])} punktu procentowego`, tag: 'taras' },
      { label: 'Galeria → Taras', text: `${fmtFixed(perHour(c, GAL, TAR), 1)} przejścia na godzinę gry`, strong: true },
      { label: 'Hol → Taras', text: `${fmtFixed(perHour(c, HOL, TAR), 1)} przejścia na godzinę gry` },
    ];
  },
};

// 2. mapa minut
const minutesCase = memo(({ seed, tester, more }: { seed: number; tester: boolean; more: boolean }) => {
  const env = makeEnv(seed, {});
  const before = drawPeriod(DEFAULT_ZONE_CHAIN, N_PERIOD, env.rng(STREAM_BEFORE));
  const raw = drawPeriod(CHAIN_AFTER, more ? N_MORE : N_PERIOD, env.rng(STREAM_AFTER), true);
  return compare(before, tester ? raw : clean(raw));
}, 4);
const minutesDemo: Demo<{ seed: number; tester: boolean; more: boolean }> = {
  params: [
    { id: 'tester', label: 'Sesja testera w danych', kind: 'toggle', default: true },
    { id: 'wiecej', label: `${fmtInt(N_MORE)} sesji po wdrożeniu`, kind: 'toggle', default: false },
  ],
  init: (env) => ({ seed: env.seed, tester: Boolean(env.params.tester), more: Boolean(env.params.wiecej) }),
  view: (s) => {
    const c = minutesCase(s);
    return scene([
      ...planActors({ mode: 'minuty', values: c.minA.zone, texts: Z.map((_, z) => `${fmtInt(c.minB.zone[z])} → ${fmtInt(c.minA.zone[z])}`),
        scaleMax: maxOf([...c.minB.zone, ...c.minA.zone]), tester: s.tester ? 'tester' : null }, PLAN_SMALL),
      { ...legend('Jasność: minuty po.', 3.2, 2.6), id: 'legenda-1' },
      { ...legend('Liczby: minuty przed → po.', 2.5, 2.6), id: 'legenda-2' },
    ], s.more ? 'Więcej sesji po wdrożeniu (nowe losowanie): minuty rosną wszędzie.' : 'Mapa minut: przed i po, po tyle samo sesji.', [], CAM_TRAP);
  },
  readouts: (s) => {
    const c = minutesCase(s);
    return [
      { label: 'minuty na Tarasie', text: `${fmtInt(c.minB.zone[TAR])} → ${fmtInt(c.minA.zone[TAR])} (${krotnie(c.minA.zone[TAR] / c.minB.zone[TAR])} więcej)`, tag: 'taras' },
      { label: 'udział Tarasu', text: `${pct1(c.sB[TAR])} → ${pct1(c.sA[TAR])}`, tag: 'taras', strong: true },
      { label: 'minuty w Galerii', text: `${fmtInt(c.minB.zone[GAL])} → ${fmtInt(c.minA.zone[GAL])}`, tag: 'galeria' },
      { label: 'udział Galerii', text: `${pct1(c.sB[GAL])} → ${pct1(c.sA[GAL])}`, tag: 'galeria' },
      { label: 'minuty wszystkich sesji', text: `${fmtInt(c.minB.total)} → ${fmtInt(c.minA.total)}` },
    ];
  },
};

// 3. wizyty zamiast sesji
export const unitsCase = memo(({ seed, units }: { seed: number; units: string }) => {
  const env = makeEnv(seed, {}), data = drawData(env), after = clean(data.afterRaw), visits = units === 'wizyty';
  const perm = visits ? permuteVisits(data.before, after, env.rng(STREAM_VISITS)) : permOf(data, env);
  return { perm, d: compare(data.before, after).d, n: visits ? data.before.visits.length + after.visits.length : data.before.n + after.n };
}, 4);
const unitsDemo: Demo<{ seed: number; units: string }> = {
  params: [{ id: 'jednostka', label: 'Co tasujemy', kind: 'choice', default: 'sesje', options: [{ value: 'sesje', label: 'sesje' }, { value: 'wizyty', label: 'wizyty' }] }],
  init: (env) => ({ seed: env.seed, units: String(env.params.jednostka) }),
  view: (s) => {
    const { perm, d } = unitsCase(s);
    return scene(forestActors({ d, diffs: perm.diffs, k: perm.k, showCi: 1, sig: perm.rejected,
      counter: `${fmtInt(perm.k)} tasowań ${perm.units === 'sesje' ? 'sesji' : 'wizyt'}`, title: 'zmiana udziału i zasięg szumu' }, CHART_TRAP),
    perm.units === 'sesje' ? 'Tasujemy całe sesje: szeroki zasięg szumu tam, gdzie sesje bardzo się różnią.' : 'Tasujemy pojedyncze wizyty: zasięg szumu za wąski, bo wizyty jednej sesji są zależne.', [], CAM_TRAP);
  },
  readouts: (s) => {
    const { perm, n } = unitsCase(s);
    return [
      { label: 'jednostki w teście', text: perm.units === 'sesje' ? fmtCount(n, 'sesja', 'sesje', 'sesji') : fmtCount(n, 'wizyta', 'wizyty', 'wizyt'), value: n },
      { label: 'zasięg szumu Areny', text: `±${fmtFixed(perm.half[ARE], 1)} punktu procentowego`, tag: 'arena', strong: true },
      { label: 'istotne po poprawce Holma', text: Z.map((_, z) => z).filter((z) => perm.rejected[z]).map((z) => NAMES[z]).join(', ') || 'żadna strefa' },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'bilans-to-nie-droga', title: 'Bilans to nie droga',
    claim: '„Galeria straciła, Taras zyskał — gracze przeszli z Galerii na Taras.”',
    body: 'Kusi, bo [[mapa różnic]] pokazuje dwie plamy: niebieską i pomarańczową. Ale bilans mówi tylko, kto stracił, a nie którędy poszedł ruch. Na Stacji Galeria i Taras nie mają nawet wspólnych drzwi: Taras zyskuje, bo gracze w Holu częściej go wybierają, a Galeria traci, bo mniej graczy wchodzi do niej z Holu. Drogę pokazuje dopiero [[tabela przejść]] i [[diagram przepływów]].',
    watch: 'Włącz „Otwórz drzwi Galeria–Taras” i porównaj odczyt „zmiana udziału Galerii”. Pojawia się przerywana strzałka Galeria → Taras, a mimo to przy domyślnym ziarnie Galeria traci dużo mniej albo wcale: część graczy wraca do niej z Tarasu. Bilans stref nie mówi, którędy płynie ruch — mówią to dopiero strzałki. Bez drzwi cała zmiana Tarasu przychodzi strzałką z Holu.',
    demo: doorsDemo, fix: { lessonId: '12.6', text: 'Przepływy między strefami' },
  },
  {
    id: 'mapa-minut', title: 'Mapa minut wystarczy?',
    claim: '„Mapa minut wystarczy — przecież pokazuje, gdzie gracze są.”',
    body: `Kusi, bo minuty są w panelu domyślnie. Ale minuty rosną z liczbą sesji, z ich długością i z jedną bezczynną sesją: tester z ${fmtInt(TESTER_MIN)} minutami na Tarasie sam robi z Tarasu najjaśniejszą plamę. Taka [[dominacja sesji]] i zwykły wzrost ruchu znikają, gdy liczymy udział czasu gry (minuty w strefie / minuty wszystkich sesji) po odfiltrowaniu kont testowych.`,
    watch: `Wyłącz sesję testera: minuty Tarasu spadają, udział wraca. Potem włącz „${fmtInt(N_MORE)} sesji po wdrożeniu”: minuty rosną we wszystkich strefach, a udziały prawie stoją.`,
    demo: minutesDemo, fix: { lessonId: '12.2', text: 'Mapy gęstości' },
  },
  {
    id: 'wizyty-zamiast-sesji', title: 'Wizyty zamiast sesji',
    claim: '„Testuję każdą wizytę jako obserwację — mam ich tysiące.”',
    body: `Kusi, bo wizyt jest wiele razy więcej niż sesji. Ale wizyty jednej sesji są zależne: ten sam gracz, ten sam plan na wieczór (np. sesja „z Areną” albo „bez Areny”). Tasowanie wizyt udaje, że każda jest osobnym losowaniem, więc zasięg szumu wychodzi za wąski — to [[pseudoreplikacja]]. Tasować trzeba całe sesje. (Wizyt tasujemy ${fmtInt(VISIT_SHUFFLES)} razy, sesji ${fmtInt(SHUFFLES)} razy: wizyt jest tyle, że pełne tasowanie trwałoby za długo; zasięg szumu wychodzi podobny.)`,
    watch: 'Przełącz „Co tasujemy” na wizyty i porównaj zasięg szumu Areny z wersją dla sesji. Zmień ziarno: przy wąskim zasięgu zdarza się, że Arena „wychodzi istotna”.',
    demo: unitsDemo, fix: { lessonId: '12.1', text: 'Pseudoreplikacja' },
  },
];
