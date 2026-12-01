/**
 * Lekcja 7.7 — pułapki: moc po fakcie, próbki zamiast sesji, efekt z pilota.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Demo, Readout, Trap } from '../../engine/types';
import {
  EFFECT, EFFECT_71, N_71, SAMPLE_SD, SD, SIMS, STREAM_TRAP1, STREAM_TRAP3, TRAP1_SIMS, TRAP2_DEFF, TRAP2_SAMPLES, TRAP2_SAMPLES_PER_SESSION,
  TRAP2_SESSIONS, TRAP2_SHARE, experiment, mdeOf, multOf, pOfZ, pilots, postHocFromP, postHocPower, zCrit, PLAN0, type Pilot,
} from './model';
import { deffScene, pilotsScene, postHocScene } from './scene';

// ───────────────────────────── 1. moc po fakcie ─────────────────────────────

interface PostHocState { points: Array<{ p: number; power: number; effect: boolean }> }
const CURVE: Array<[number, number]> = Array.from({ length: 60 }, (_, i) => {
  const p = 0.0005 + (0.9995 * i) / 59;
  return [p, postHocFromP(p)];
});
const PH_05 = postHocFromP(0.05);
const postHocDemo: Demo<PostHocState> = {
  params: [{ id: 'krzywa', label: 'Pokaż krzywą „moc po fakcie z wartości p”', kind: 'toggle', default: false }],
  init: (env) => {
    const r = env.rng(STREAM_TRAP1), bez = r.fork(1), z = r.fork(2);
    const one = (rng: typeof r, i: number, eff: number, effect: boolean) => {
      const zz = experiment(rng.fork(i), N_71, eff).z;
      return { p: pOfZ(zz), power: postHocPower(zz), effect };
    };
    return { points: [
      ...Array.from({ length: TRAP1_SIMS }, (_, i) => one(bez, i, 0, false)),
      ...Array.from({ length: TRAP1_SIMS }, (_, i) => one(z, i, EFFECT_71, true)),
    ] };
  },
  view: (s, env) => postHocScene(s.points, CURVE, Boolean(env.params.krzywa),
    'Niebieskie: świat bez efektu. Pomarańczowe: build naprawdę skraca klatkę. Oba leżą na tej samej krzywej.'),
  readouts: (s) => {
    const sig = s.points.filter((q) => q.p < 0.05).length;
    return [
      { label: 'eksperymentów w każdym świecie', text: fmtInt(TRAP1_SIMS), value: TRAP1_SIMS },
      { label: 'z alarmem (oba światy, w tym losowaniu)', text: fmtInt(sig), value: sig },
      { label: 'moc po fakcie przy p = 0,05', text: fmtPct(PH_05), value: PH_05 },
    ];
  },
};

// ───────────────────────────── 2. próbki zamiast sesji ─────────────────────────────

const DEFF_ROUND = Math.round(TRAP2_DEFF);
const DEFF_VALUES = [1, 2, 5, 10, 25, 50, 100, 200, DEFF_ROUND];
const PER_GROUP_SAMPLES = TRAP2_SAMPLES / 2;
const mdeSamples = (deff: number): number => multOf(PLAN0) * SAMPLE_SD * Math.sqrt((2 * deff) / PER_GROUP_SAMPLES);
const MDE_SESSIONS = mdeOf(SD, TRAP2_SESSIONS);
const deffDemo: Demo<Record<string, never>> = {
  params: [{ id: 'schemat', label: 'Efekt schematu', kind: 'slider', default: 1, values: DEFF_VALUES, format: (v) => fmtInt(v) }],
  init: () => ({}),
  view: (_s, env) => {
    const d = Number(env.params.schemat);
    return deffScene(mdeSamples(d), EFFECT, MDE_SESSIONS, TRAP2_SESSIONS,
      d === 1 ? 'Efekt schematu 1: każda próbka liczona jak osobna sesja.' : `Efekt schematu ${fmtInt(d)}: ${fmtCount(d, 'próbka', 'próbki', 'próbek')} ${verbFor(d, 'niesie', 'niosą', 'niesie')} tyle informacji co jedna niezależna próbka.`);
  },
  readouts: (_s, env) => {
    const d = Number(env.params.schemat), eff = (2 * PER_GROUP_SAMPLES) / d, m = mdeSamples(d);
    return [
      { label: 'próbek czasu klatki', text: fmtInt(TRAP2_SAMPLES), value: TRAP2_SAMPLES },
      { label: 'niezależnych próbek (próbki / efekt schematu)', text: fmtInt(Math.round(eff)), value: Math.round(eff) },
      { label: 'najmniejszy wykrywalny efekt', text: `${fmtFixed(m, 2)} ms`, value: m, strong: true },
    ];
  },
};

// ───────────────────────────── 3. efekt z pilota ─────────────────────────────

interface PilotState { pilots: Pilot[] }
const sigStats = (ps: readonly Pilot[]): { count: number; mean: number | null } => {
  const sig = ps.filter((q) => q.significant);
  return { count: sig.length, mean: sig.length ? sig.reduce((a, q) => a + q.diff, 0) / sig.length : null };
};
const SE40 = SD * Math.sqrt(2 / N_71);
const pilotDemo: Demo<PilotState> = {
  params: [{ id: 'tylkoIstotne', label: 'Pokaż tylko piloty z alarmem poprawy', kind: 'toggle', default: false }],
  init: (env) => ({ pilots: pilots(env.rng(STREAM_TRAP3), SIMS) }),
  view: (s, env) => {
    const st = sigStats(s.pilots);
    return pilotsScene(s.pilots, Boolean(env.params.tylkoIstotne), EFFECT, st.mean,
      `${fmtInt(SIMS)} pilotów po ${fmtInt(N_71)} + ${fmtInt(N_71)} sesji. Podświetlone dały alarm poprawy (p < 0,05).`);
  },
  readouts: (s) => {
    const st = sigStats(s.pilots);
    const r: Readout[] = [
      { label: 'prawdziwe skrócenie', text: `${fmtFixed(EFFECT, 2)} ms`, value: EFFECT },
      { label: 'piloty z alarmem poprawy (w tym losowaniu)', text: `${fmtInt(st.count)} z ${fmtInt(SIMS)} = ${fmtPct(st.count / SIMS, 1)}`, value: st.count / SIMS },
    ];
    if (st.mean !== null) r.push({ label: 'średnie skrócenie w pilotach z alarmem poprawy', text: `${fmtFixed(st.mean, 2)} ms (${krotnie(st.mean / EFFECT)} więcej niż prawda)`, value: st.mean });
    else r.push({ label: 'średnie skrócenie w pilotach z alarmem poprawy', text: 'brak takich pilotów w tym losowaniu' });
    return r;
  },
};

export const traps: Trap[] = [
  {
    id: 'moc-po-fakcie',
    title: 'Moc liczona po fakcie',
    claim: '„Zbierzmy dane, a moc policzymy potem z tego, co wyszło.”',
    body: `Kusi, bo po badaniu „znamy efekt”. Ale [[moc po fakcie]] (post-hoc power) liczy moc tak, jakby zaobserwowany efekt był prawdziwy. Wtedy zależy tylko od wartości p: przy p = 0,05 wychodzi zawsze ok. ${fmtPct(PH_05)}, przy mniejszym p więcej, przy większym mniej. To ta sama informacja co wartość p, zapisana inaczej. Nie mówi, czy badanie było dość duże, żeby wykryć efekt, który ma znaczenie. Na to odpowiada tylko plan zrobiony przed zbieraniem danych.`,
    watch: `Każdy punkt to jeden eksperyment po ${fmtInt(N_71)} + ${fmtInt(N_71)} sesji: niebieskie ze świata bez efektu, pomarańczowe ze świata, w którym build skraca klatkę o ${fmtNum(EFFECT_71, 1)} ms. Włącz krzywą: wszystkie punkty leżą na niej, bez względu na to, który świat jest prawdziwy.`,
    demo: postHocDemo,
    fix: { lessonId: '13.2', text: 'Plan analizy ustalony z góry' },
  },
  {
    id: 'probki-zamiast-sesji',
    title: 'Próbki zamiast sesji',
    claim: `„Mam ${fmtInt(TRAP2_SAMPLES)} próbek czasu klatki, to aż nadto.”`,
    body: `Kusi, bo liczba robi wrażenie. Ale próbki pochodzą z ${fmtInt(2 * TRAP2_SESSIONS)} sesji (${fmtInt(TRAP2_SESSIONS)} przed i ${fmtInt(TRAP2_SESSIONS)} po), po ok. ${fmtInt(TRAP2_SAMPLES_PER_SESSION)} na sesję. Próbki z jednej sesji są do siebie podobne: ${fmtPct(TRAP2_SHARE)} ich rozrzutu to różnice między sesjami. [[efekt schematu|Efekt schematu]] z lekcji 5.8 = 1 + (próbek na sesję − 1) × ten udział = 1 + ${fmtInt(TRAP2_SAMPLES_PER_SESSION - 1)} × ${fmtFixed(TRAP2_SHARE, 4)} = ${fmtNum(TRAP2_DEFF, 0)}. Tyle próbek niesie tyle informacji co jedna niezależna próbka, więc ${fmtInt(TRAP2_SAMPLES)} próbek znaczy tyle, co ok. ${fmtCount(Math.round(TRAP2_SAMPLES / TRAP2_DEFF), 'niezależna próbka', 'niezależne próbki', 'niezależnych próbek')}, a nie ${fmtInt(TRAP2_SAMPLES)}. Pojedyncza próbka waha się bardziej niż średnia sesji, więc ${fmtCount(Math.round(TRAP2_SAMPLES / TRAP2_DEFF), 'niezależna próbka', 'niezależne próbki', 'niezależnych próbek')} ${verbFor(Math.round(TRAP2_SAMPLES / TRAP2_DEFF), 'mówi', 'mówią', 'mówi')} tyle samo co średnie wszystkich ${fmtInt(2 * TRAP2_SESSIONS)} sesji. Najmniejszy wykrywalny efekt rośnie od ${fmtFixed(mdeSamples(1), 2)} ms (próbki jak niezależne) do ${fmtFixed(mdeSamples(TRAP2_DEFF), 2)} ms, czyli tyle, ile daje ${fmtInt(TRAP2_SESSIONS)} + ${fmtInt(TRAP2_SESSIONS)} sesji (${fmtFixed(MDE_SESSIONS, 2)} ms).`,
    watch: `Przesuwaj suwak „Efekt schematu” od 1 do ${fmtInt(DEFF_ROUND)}. Słupek to najmniejszy wykrywalny efekt; przerywana linia na dole to cel buildu (${fmtFixed(EFFECT, 2)} ms).`,
    demo: deffDemo,
    fix: { lessonId: '12.1', text: 'Pseudoreplikacja' },
  },
  {
    id: 'efekt-z-pilota',
    title: 'Efekt wzięty z pilota',
    claim: `„Pilot pokazał −${fmtNum(EFFECT_71, 1)} ms, więc planujemy pod ${fmtNum(EFFECT_71, 1)} ms.”`,
    body: `Kusi, bo pilot to prawdziwe dane. Ale efekt z małej próby jest bardzo niepewny: przy ${fmtInt(N_71)} + ${fmtInt(N_71)} sesjach przedział 95% wokół ${fmtNum(EFFECT_71, 1)} ms sięga od ${fmtFixed(EFFECT_71 - zCrit(PLAN0) * SE40, 1)} do ${fmtFixed(EFFECT_71 + zCrit(PLAN0) * SE40, 1)} ms skrócenia. Do tego dalej idą zwykle te pomysły, które w pilocie wyszły duże i istotne. Wybrane piloty zawyżają efekt, a plan pod zawyżony efekt wychodzi za mały. Planuj pod próg ważności z lekcji 7.5, a nie pod wynik pilota.`,
    watch: `${fmtInt(SIMS)} pilotów przy prawdziwym skróceniu ${fmtFixed(EFFECT, 2)} ms (przerywana linia). Włącz „Pokaż tylko piloty z alarmem poprawy” i porównaj ich średnią z prawdą w odczytach.`,
    demo: pilotDemo,
    fix: { lessonId: '7.5', text: 'Próg ważności' },
  },
];
