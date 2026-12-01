import { fmtInt, fmtList, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { ALPHA, BASE_CFG, DAYS, EARLY_DAYS, EARLY_P, EXT_DAYS, EXT_MAX, EXT_STEP, OFFLINE, STREAM_WORLDS, WORLDS, type World, drawWorlds, earlyStrong, firstAlarm } from './model';
import { pathsScene, pctText } from './scene';

export const TRAP_WORLDS = 1000;
const A = fmtNum(ALPHA), P1 = fmtNum(EARLY_P);

// ── pułapka 1: „wynik był już wyraźny” ──
interface EarlyState { worlds: World[]; hits: number[] }
const earlyCache = new Map<number, EarlyState>();
export const earlyDemo: Demo<EarlyState> = {
  params: [{ id: 'filtr', label: `Tylko światy z p < ${P1} w dniach 1–${fmtInt(EARLY_DAYS)}`, kind: 'toggle', default: false }],
  init: (env) => {
    const hit = earlyCache.get(env.seed);
    if (hit) return hit;
    const worlds = drawWorlds(env.rng(STREAM_WORLDS), BASE_CFG, TRAP_WORLDS);
    const st = { worlds, hits: worlds.flatMap((w, i) => (earlyStrong(w) ? [i] : [])) };
    earlyCache.set(env.seed, st);
    return st;
  },
  view: (s, env) => {
    const on = env.params.filtr === true;
    const shown = on ? s.hits.map((i) => s.worlds[i]) : s.worlds.slice(0, WORLDS);
    return pathsScene({
      worlds: shown, days: DAYS, looks: on ? [1, 2, 3] : [], rules: [{ value: ALPHA, label: `próg ${A}` }, { value: EARLY_P, label: `${P1}`, dashed: true, decides: on }],
      counters: on ? [`${fmtInt(s.hits.length)} z ${fmtInt(TRAP_WORLDS)} światów`] : [],
      caption: on ? `Światy bez efektu, w których już w dniach 1–${fmtInt(EARLY_DAYS)} wyszło p < ${P1}. Każdy z nich to fałszywy alarm.` : `Pierwsze ${fmtInt(WORLDS)} z ${fmtInt(TRAP_WORLDS)} światów bez efektu.`,
    });
  },
  readouts: (s) => [
    { label: `światy z p < ${P1} w dniach 1–${fmtInt(EARLY_DAYS)}`, text: `${fmtInt(s.hits.length)} z ${fmtInt(TRAP_WORLDS)}`, value: s.hits.length, tag: 'alarm', strong: true },
    { label: `symulacja ${fmtInt(OFFLINE.worlds)} światów`, text: pctText(OFFLINE.early) },
  ],
  intro: 'Włącz filtr: zostają światy z „wyraźnym” wczesnym wynikiem.',
};

// ── pułapka 2: „tylko przedłużam” ──
interface ExtState { worlds: World[]; once: number; ext: number }
const extCache = new Map<number, ExtState>();
export const extDemo: Demo<ExtState> = {
  params: [{ id: 'przedluz', label: `Przedłużaj o ${fmtInt(EXT_STEP)} dni, aż wyjdzie (najwyżej do ${fmtInt(EXT_MAX)})`, kind: 'toggle', default: false }],
  init: (env) => {
    const hit = extCache.get(env.seed);
    if (hit) return hit;
    const worlds = drawWorlds(env.rng(STREAM_WORLDS), { ...BASE_CFG, days: EXT_MAX }, TRAP_WORLDS);
    const st = { worlds, once: worlds.filter((w) => firstAlarm(w, [DAYS], ALPHA) > 0).length, ext: worlds.filter((w) => firstAlarm(w, EXT_DAYS, ALPHA) > 0).length };
    extCache.set(env.seed, st);
    return st;
  },
  view: (s, env) => {
    const on = env.params.przedluz === true;
    return pathsScene({
      worlds: s.worlds.slice(0, WORLDS), days: EXT_MAX, looks: on ? EXT_DAYS : [DAYS], rules: [{ value: ALPHA, label: `próg ${A}`, decides: true }],
      counters: [`alarmy: ${fmtInt(on ? s.ext : s.once)} z ${fmtInt(TRAP_WORLDS)}`],
      caption: on ? `Spojrzenia w dniach ${fmtList(EXT_DAYS.map((d) => fmtInt(d)))}; stop przy pierwszym p < ${A}. Na scenie pierwsze ${fmtInt(WORLDS)} światów.` : `Jedno spojrzenie w dniu ${fmtInt(DAYS)}. Na scenie pierwsze ${fmtInt(WORLDS)} światów.`,
    });
  },
  readouts: (s, env) => {
    const on = env.params.przedluz === true, c = on ? s.ext : s.once;
    return [
      { label: 'odsetek fałszywych alarmów', text: pctText(c / TRAP_WORLDS), value: c / TRAP_WORLDS, tag: 'alarm', strong: true },
      { label: `symulacja ${fmtInt(OFFLINE.worlds)} światów`, text: pctText(on ? OFFLINE.extend : OFFLINE.rates[0]) },
    ];
  },
  intro: 'Przełącz przedłużanie i porównaj odsetek fałszywych alarmów.',
};

export const traps: Trap[] = [
  {
    id: '7.10-wyrazny', title: 'Wyraźny wynik nie potrzebuje więcej danych',
    claim: `„Zatrzymałem się, bo wynik był już wyraźny — p = ${P1} w trzecim dniu.”`,
    body: `Kusi, bo wyraźny wynik wydaje się nie potrzebować więcej danych. Ale przy podglądaniu fałszywe alarmy padają najczęściej właśnie w pierwszych dniach: „po” ma wtedy najmniej sesji, więc jego średnia skacze najmocniej. W symulacji ok. ${pctText(OFFLINE.early)} światów bez efektu daje p < ${P1} już w którymś z dni 1–${fmtInt(EARLY_DAYS)}. Małe p w trzecim dniu nie odróżnia prawdziwego efektu od takiego skoku — robi to dopiero plan ustalony z góry.`,
    watch: `Włącz filtr. Zostaje ok. ${fmtInt(Math.round(OFFLINE.early * TRAP_WORLDS))} na ${fmtInt(TRAP_WORLDS)} światów (liczba pod sceną), a w każdym z nich build nic nie zmienia.`,
    demo: earlyDemo,
    fix: { lessonId: '7.7', text: 'Liczebność ustalona z góry' },
  },
  {
    id: '7.10-przedluzanie', title: 'Przedłużanie, aż wyjdzie',
    claim: '„Nie zatrzymuję się przy sukcesie — tylko przedłużam, gdy wychodzi nieistotnie.”',
    body: `Kusi, bo wydaje się ostrożne. Ale przedłużanie aż do skutku to to samo podglądanie od drugiej strony: dokładamy szans, dopóki nie wyjdzie p < ${A}. Spojrzenia w dniach ${fmtList(EXT_DAYS.map((d) => fmtInt(d)))} dają ok. ${pctText(OFFLINE.extend)} fałszywych alarmów zamiast ${fmtPct(ALPHA)}, a każde kolejne przedłużenie jeszcze dokłada.`,
    watch: 'Przełącz przedłużanie i porównaj odsetek fałszywych alarmów pod sceną.',
    demo: extDemo,
    fix: { lessonId: '11.15', text: 'Okna wdrożenia ustalone z góry' },
  },
];
