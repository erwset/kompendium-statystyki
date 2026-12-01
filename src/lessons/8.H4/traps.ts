/**
 * Lekcja 8.H4 — pułapki: (1) „wysokie I = lokalne obszary” (łagodny spadek wzdłuż sali daje to samo I),
 * (2) „wezmę sąsiedztwo z najmniejszym p” (cztery definicje = cztery testy).
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { BlockItem, Demo, Env, LabelItem, Readout, Trap } from '../../engine/types';
import { ALPHA, DEFS_BATCH, HOODS_FOUR, STREAM_DEFS, STREAM_TREND, TREND_MS, TREND_WORLDS, VALUES, defsBatch, detrendX, moran, trendWorlds, type Moran, type TrendWorlds } from './model';
import { arenaActors, moranPlotActors, projector } from './scene';

const AREA = SCENE_AREA.pulapki;
const CAM = flatCamera(20, 13.5);
const px = (l: number, r: number, t: number, b: number) => bandFromPx(l, r, t, b, CAM, AREA);
const TITLE = px(16, 17, 18, 19);
const FRAME = px(16, 380, 50, 420);
const PLOT = px(436, 652, 100, 238);
const LEGEND_X = px(420, 421, 0, 1).x0;
const LEGEND_TOP = px(0, 1, 318, 319).y1;
const LEGEND_STEP = px(0, 1, 0, 22).y1 - px(0, 1, 22, 23).y1;
const ARENA_VIEW = projector(FRAME);

const memo = <T>(make: (env: Env) => T): ((env: Env) => T) => {
  const m = new Map<number, T>();
  return (env) => {
    let v = m.get(env.seed);
    if (v === undefined) {
      v = make(env);
      m.set(env.seed, v);
    }
    return v;
  };
};

// ───────────────────────────── pułapka 1: spadek wzdłuż sali ─────────────────────────────

const trendFor = memo((env) => trendWorlds(env.rng(STREAM_TREND)));

interface TrendState {
  trend: boolean;
  detrend: boolean;
  values: number[];
  m: Moran;
  worlds: TrendWorlds | null;
}

const trendDemo: Demo<TrendState> = {
  params: [
    { id: 'spadek', label: 'spadek wzdłuż x zamiast telebimu', kind: 'toggle', default: true },
    { id: 'prosta', label: 'odejmij prostą wzdłuż x', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const trend = env.params.spadek !== false;
    const detrend = env.params.prosta === true;
    const worlds = trend ? trendFor(env) : null;
    const raw = worlds ? worlds.example : [...VALUES];
    const values = detrend ? detrendX(raw) : raw;
    return { trend, detrend, values, m: moran(values), worlds };
  },
  view: (s) => {
    const actors = arenaActors(s.values, { proj: ARENA_VIEW.proj, scale: ARENA_VIEW.scale });
    const title = s.trend ? `spadek ${fmtFixed(TREND_MS, 1)} ms na woksel w stronę wschodu` : 'dane z kroków (obszar przy telebimie)';
    actors.push({ kind: 'labels', id: 'p1-podpisy', items: [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `${title}${s.detrend ? ', bez prostej' : ''}`, style: 'title', anchor: 'left' }] });
    actors.push(...moranPlotActors(s.m, { plot: PLOT, legendX: LEGEND_X, legendTop: LEGEND_TOP, legendStep: LEGEND_STEP, opacity: 1, slopeOpacity: 1 }));
    return { camera: CAM, actors, caption: s.trend ? 'Jeden świat z łagodnym spadkiem: żadnego obszaru, tylko równy przyrost czasu klatki wzdłuż sali.' : 'Dane kroków dla porównania.' };
  },
  readouts: (s) => {
    const out: Readout[] = [{ label: 'I Morana w pokazanej mapie', text: fmtFixed(s.m.I, 3), value: s.m.I, strong: true }];
    if (s.worlds) {
      const k = s.detrend ? 1 : 0;
      out.push({ label: `średnie I w ${fmtInt(TREND_WORLDS)} takich światach`, text: fmtFixed(s.worlds.meanI[k], 3), value: s.worlds.meanI[k] });
      out.push({ label: `alarmy testu (dwustronnie, ${fmtPct(ALPHA)})`, text: fmtPct(s.worlds.alarm[k], 1), strong: true });
    }
    return out;
  },
  intro: `Przełącznik „spadek” pokazuje świat bez żadnego obszaru: czas klatki rośnie równo o ${fmtFixed(TREND_MS, 1)} ms na każdy woksel w stronę wschodu, plus szum sond.`,
};

// ───────────────────────────── pułapka 2: najlepsza z czterech definicji ─────────────────────────────

interface DefsState {
  maps: number;
  fixed: number;
  best: number;
}

const BAR_BASE = -3.5;
const BAR_H = 6;
const SCALE_MAX = 0.2;
const barH = (r: number): number => Math.max(0.001, (Math.min(r, SCALE_MAX) / SCALE_MAX) * BAR_H);

const defsDemo: Demo<DefsState> = {
  params: [],
  init: () => ({ maps: 0, fixed: 0, best: 0 }),
  view: (s) => {
    const rates = [s.maps ? s.fixed / s.maps : 0, s.maps ? s.best / s.maps : 0];
    const names = ['sąsiedztwo ustalone z góry', 'najlepsza z czterech'];
    const bars: BlockItem[] = rates.map((r, i) => ({ key: `b${i}`, pos: [-3 + 6 * i, BAR_BASE + barH(r) / 2, 0], size: [2.6, barH(r), 0.1], color: i === 0 ? 'blue' : 'orange', opacity: s.maps ? 1 : 0 }));
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `mapy bez żadnej struktury: ${fmtInt(s.maps)}`, style: 'title', anchor: 'left' },
      ...rates.map((r, i): LabelItem => ({ key: `r${i}`, pos: [-3 + 6 * i, BAR_BASE + barH(r) + 0.45, 0], text: s.maps ? fmtPct(r, 1) : '—', style: 'value', anchor: 'center' })),
      ...names.map((n, i): LabelItem => ({ key: `n${i}`, pos: [-3 + 6 * i, BAR_BASE - 0.5, 0], text: n, style: 'normal', anchor: 'center' })),
      { key: 'prog', pos: [6.2, BAR_BASE + barH(ALPHA), 0], text: `obiecane ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'left' },
    ];
    return {
      camera: CAM,
      actors: [
        { kind: 'blocks', id: 'p2-slupki', shape: 'box', items: bars },
        { kind: 'lines', id: 'p2-prog', series: [{ key: 'p', points: [[-5, BAR_BASE + barH(ALPHA), 0.1], [6, BAR_BASE + barH(ALPHA), 0.1]], color: 'ink', dashed: true, width: 2 }] },
        { kind: 'labels', id: 'p2-podpisy', items: labels },
      ],
      caption: 'Słupki: odsetek map, na których test ogłosił podobieństwo sąsiadów (fałszywy alarm).',
    };
  },
  readouts: (s) => [
    { label: 'mapy bez struktury', text: fmtInt(s.maps), value: s.maps },
    { label: 'alarmy: ściana, ustalona z góry', text: s.maps ? `${fmtInt(s.fixed)} (${fmtPct(s.fixed / s.maps, 1)})` : '—', strong: true },
    { label: `alarmy: najlepsza z ${fmtInt(HOODS_FOUR.length)} definicji`, text: s.maps ? `${fmtInt(s.best)} (${fmtPct(s.best / s.maps, 1)})` : '—', strong: true },
  ],
  actions: [
    {
      id: 'mapy',
      label: `${fmtInt(DEFS_BATCH)} map bez struktury`,
      run: function* (s, env) {
        const r = defsBatch(env.rng(STREAM_DEFS * 1000 + s.maps), DEFS_BATCH);
        yield s;
        return { maps: s.maps + r.maps, fixed: s.fixed + r.fixed, best: s.best + r.best };
      },
    },
  ],
  intro: `Każde kliknięcie dokłada ${fmtInt(DEFS_BATCH)} map z samym szumem (bez obszarów). Dla każdej mapy liczymy test przy ${fmtInt(HOODS_FOUR.length)} definicjach sąsiedztwa: ściana, krawędź, wierzchołek, do dwóch kroków siatki.`,
};

const lessonI = moran(VALUES).I;

export const traps: Trap[] = [
  {
    id: 'trend',
    title: 'Wysokie I to nie skupisko',
    claim: `„I = ${fmtFixed(lessonI, 2)} — w Arenie są lokalne obszary wolnych klatek.”`,
    body: `Kusi, bo wysokie I kojarzy się ze skupiskami. Ale [[I Morana]] mierzy tylko, czy sąsiedzi są podobni. Łagodny, równy spadek wydajności wzdłuż całej sali (${fmtFixed(TREND_MS, 1)} ms na każdy krok siatki w stronę wschodu) daje I tego samego rzędu co nasze dane — bez żadnego obszaru: każdy woksel jest podobny do sąsiadów, bo cała sala zmienia się powoli. Zanim powiesz „skupisko”, sprawdź trend: odejmij prostą wzdłuż sali i policz I jeszcze raz.`,
    watch: 'Włącz „spadek”: I wysokie, test alarmuje prawie zawsze. Dołóż „odejmij prostą wzdłuż x”: I spada w okolice zera, a alarmy do poziomu progu.',
    demo: trendDemo,
    fix: { lessonId: '8.H5', text: 'gdzie leżą obszary: Gi* Getisa–Orda' },
  },
  {
    id: 'definicje',
    title: 'Sąsiedztwo dobrane po fakcie',
    claim: '„Sprawdzę kilka definicji sąsiedztwa i wezmę tę z najmniejszym p.”',
    body: `Kusi, bo wygląda na wybór najlepiej pasującej definicji. Ale cztery definicje to cztery testy na tej samej mapie. Na mapach bez żadnej struktury jedna definicja ustalona z góry daje fałszywe alarmy w ok. ${fmtPct(ALPHA)} map — tyle, ile obiecuje próg — a najlepsza z czterech wybrana po fakcie ponad dwa razy częściej. To [[ogród rozwidlających się ścieżek]]: definicję sąsiedztwa ustal przed obejrzeniem wyników.`,
    watch: 'Klikaj „map bez struktury” kilka razy i porównaj liczniki alarmów obu słupków z kreską progu.',
    demo: defsDemo,
    fix: { lessonId: '7.9', text: 'ogród rozwidlających się ścieżek' },
  },
];

