/** Lekcja 12.8 — pułapki: średnia z kolumny fps, „spadło tylko o 5%”, paradoks składu sprzętu. */
import { makeEnv } from '../../engine/env';
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned } from '../../engine/format';
import type { CameraSpec, Demo, Trap } from '../../engine/types';
import {
  ARENA_MS, DEFAULT_SEED_12_8, EXPECTED_DROP, FLIGHT_CFG, LAYERS, SEGMENTS, SHARES_BEFORE, STUTTER_CHANCE, STUTTER_MS,
  type Layers, type Methods, type Series, arenaMinute, flight, layers, makeSeries, methods, smoothness,
} from './model';
import { LAYERS_CAPTION, flightScene, fps1, layersScene, lowChart } from './scene';

export const TRAP_FLIGHT_CAM: CameraSpec = { mode: 'ortho', position: [0, 2, 20], target: [0, 2, 0], viewHeight: 9.6, viewWidth: 15.2 };

// 1. średnia z kolumny fps
export const fpsColumnDemo: Demo<{ s: Series; m: Methods }> = {
  params: [{ id: 'arena', label: 'Długość odcinka Areny', kind: 'slider', default: SEGMENTS[2].seconds, min: 10, max: 200, step: 10, format: (v) => `${fmtInt(v)} s` }],
  init: (env) => {
    const s = makeSeries({ ...FLIGHT_CFG, segments: [SEGMENTS[0], SEGMENTS[1], { zone: SEGMENTS[2].zone, seconds: Number(env.params.arena) }] }, env);
    return { s, m: methods(s) };
  },
  view: (d) => flightScene(d.s, d.m, { bars: 3, comb: 1, cam: TRAP_FLIGHT_CAM, emphasize: ['srednia-dobra', 'srednia-chwilowych'], caption: 'Kreski: chwilowy FPS co setnej klatki. Pomarańczowy słupek to średnia z kolumny fps.' }),
  readouts: (d) => [
    { label: 'klatki / czas', text: fps1(d.m.overall), value: d.m.overall, tag: 'srednia-dobra' },
    { label: 'średnia kolumny fps', text: fps1(d.m.instant), value: d.m.instant, tag: 'srednia-chwilowych' },
    { label: 'rozjazd', text: `${fmtFixed(d.m.instant - d.m.overall, 1)} FPS`, value: d.m.instant - d.m.overall, strong: true },
  ],
};

// 2. średnia a „1% najgorszych”
export const CHANCES = Array.from({ length: 21 }, (_, i) => i * 0.0025);
const gridCache = new Map<number, { chance: number; fps: number; low: number }[]>();
export function lowGrid(env: Parameters<typeof arenaMinute>[0]): { chance: number; fps: number; low: number }[] {
  let g = gridCache.get(env.seed);
  if (!g) {
    g = CHANCES.map((chance) => { const s = smoothness(arenaMinute(env, chance).ms); return { chance, fps: s.fps, low: s.low }; });
    gridCache.set(env.seed, g);
  }
  return g;
}
export const lowDemo: Demo<{ grid: { chance: number; fps: number; low: number }[]; chance: number }> = {
  params: [{ id: 'szansa', label: 'Szansa przycięcia na klatkę', kind: 'slider', default: STUTTER_CHANCE * 100, min: 0, max: 5, step: 0.25, format: (v) => fmtPct(v / 100, 2) }],
  init: (env) => ({ grid: lowGrid(env), chance: Number(env.params.szansa) / 100 }),
  view: (d) => lowChart(d.grid, d.chance),
  readouts: (d) => {
    const cur = d.grid.reduce((b, g) => (Math.abs(g.chance - d.chance) < Math.abs(b.chance - d.chance) ? g : b), d.grid[0]), zero = d.grid[0];
    return [
      { label: 'średni FPS', text: `${fps1(cur.fps)} (bez przycięć ${fmtFixed(zero.fps, 1)})`, value: cur.fps, tag: 'sredni-fps' },
      { label: '1% najgorszych', text: `${fps1(cur.low)} (bez przycięć ${fmtFixed(zero.low, 1)})`, value: cur.low, tag: 'najgorsze', strong: true },
    ];
  },
};

// 3. skład sprzętu
export const mixDemo: Demo<{ L: Layers }> = {
  params: [{ id: 'staryUdzial', label: 'Skład czasu gry po buildzie jak przed buildem', kind: 'toggle', default: false }],
  init: (env) => ({ L: env.params.staryUdzial ? layers(SHARES_BEFORE, SHARES_BEFORE, LAYERS.fpsAfter[0] - LAYERS.fpsBefore[0]) : LAYERS }),
  view: (d) => layersScene(d.L, { caption: LAYERS_CAPTION, emphasize: ['calosc'] }),
  readouts: (d) => [
    { label: 'średni FPS całości przed', text: fmtFixed(d.L.mBefore, 2), value: d.L.mBefore, tag: 'przed' },
    { label: 'średni FPS całości po', text: fmtFixed(d.L.mAfter, 2), value: d.L.mAfter, tag: 'po' },
    { label: 'zmiana', text: fmtSigned(d.L.mAfter - d.L.mBefore, 2), value: d.L.mAfter - d.L.mBefore, strong: true },
  ],
};

const improve = LAYERS.fpsAfter[0] - LAYERS.fpsBefore[0];
const FLIGHT_M = methods(flight(makeEnv(DEFAULT_SEED_12_8, {})));
const methodsAt60 = (): Methods => FLIGHT_M;

export const traps: Trap[] = [
  {
    id: 'kolumna-fps', title: 'Średnia z kolumny fps',
    claim: '„Średnia z kolumny `fps` — przecież to wprost FPS. Wystarczy `AVG(fps)`.”',
    body: `Wiersz tabeli klatek to jedna klatka, więc szybkie fragmenty mają więcej wierszy. Zwykła średnia kolumny daje głos każdej klatce i zawyża wynik: w przelocie z lekcji wychodzi ${fmtFixed(methodsAt60().instant, 1)} zamiast ${fmtFixed(methodsAt60().overall, 1)}.\n\nDobrze: liczba klatek / łączny czas, czyli w SQL \`COUNT(*) / (SUM(czas_klatki_ms) / 1000)\`. To samo co ${fmtInt(1000)} / średni czas klatki.`,
    watch: 'Przesuwaj długość Areny od najkrótszej do najdłuższej: rozjazd między pomarańczowym słupkiem a słupkiem „klatki / czas” rośnie, bo przybywa wolnych klatek, które w zwykłej średniej ważą tyle samo co szybkie.',
    demo: fpsColumnDemo,
    fix: { lessonId: '5.15', text: 'Co klatkę czy co czas: średnia ważona czasem' },
  },
  {
    id: 'tylko-piec-procent', title: '„Spadło tylko o kilka procent”',
    claim: `„Średni FPS spadł tylko o ${fmtPct(EXPECTED_DROP)} — przycięcia to drobiazg.”`,
    body: `Jedna klatka na ${fmtInt(1 / STUTTER_CHANCE)} dłuższa o ${fmtInt(STUTTER_MS)} ms podnosi średni czas klatki tylko o ${fmtNum(STUTTER_CHANCE * STUTTER_MS)} ms (${fmtNum(ARENA_MS)} → ${fmtNum(ARENA_MS + STUTTER_CHANCE * STUTTER_MS)} ms), więc średni FPS ledwo drgnie. Ale właśnie te klatki tworzą najdłuższy 1% i to je gracz czuje jako szarpnięcie. „1% najgorszych” spada wtedy kilkukrotnie.\n\nŚrednia streszcza środek rozkładu, a płynność to ogon: raportuj „1% najgorszych”, percentyle czasu klatki i tempo przycięć. Skrajne ogony (np. jedna klatka na 10 000) to osobny temat: lekcja 14.17.`,
    watch: 'Przesuń szansę od 0 do 5%: linia średniego FPS opada łagodnie, a „1% najgorszych” spada prawie pionowo już przy pierwszych ułamkach procenta.',
    demo: lowDemo,
    fix: { lessonId: '1.2', text: 'Mediana i percentyle' },
  },
  {
    id: 'sklad-sprzetu', title: 'Każda klasa szybsza, całość wolniejsza',
    claim: '„Każda klasa sprzętu przyspieszyła, a średnia spadła — to błąd w danych.”',
    body: `Średni FPS całości to suma (udział czasu gry klasy × FPS klasy). Build dał każdej klasie +${fmtNum(improve)} FPS, ale w tym samym tygodniu wzrósł udział czasu gry na słabym sprzęcie (${fmtPct(LAYERS.before[0])} → ${fmtPct(LAYERS.after[0])}). Wolna klasa waży więcej i ciągnie średnią w dół: ${fmtFixed(LAYERS.mBefore, 2)} → ${fmtFixed(LAYERS.mAfter, 2)}. To [[paradoks Simpsona]]: średnia całości nie musi iść za grupami.\n\nPorównuj w warstwach strefa × sprzęt, z wagami czasu gry.`,
    watch: `Włącz „skład czasu gry po buildzie jak przed buildem”: średni FPS całości rośnie o ${fmtFixed(LAYERS.mFixed - LAYERS.mBefore, 2)} — dokładnie tyle, ile zyskała każda klasa.`,
    demo: mixDemo,
    fix: { lessonId: '11.12', text: 'Rozkład zmiany metryki na skład i wnętrze grup' },
  },
];
