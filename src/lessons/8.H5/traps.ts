/**
 * Lekcja 8.H5 — pułapki: (1) „każdy woksel z p < 0,05 to problem” (mapa z samego szumu, bez poprawki i po niej),
 * (2) „Gi* na liczbach przycięć wskazuje, gdzie się psuje” (liczby kontra tempo na godzinę obecności).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, LineSeries, Readout, Trap } from '../../engine/types';
import { ALPHA, BH_COUNT, CELLS, CLIP_RATE, MAIN, NOISE_WORLDS, PRESENCE_MAX, PRESENCE_MIN, PRESENCE_WORLDS, RAW_COUNT, STREAM_PRESENCE, STREAM_WORLDS, VALUES, giStar, litOf, noiseWorlds, presenceWorlds, type Correction, type GiMap, type NoiseWorlds, type PresenceWorlds } from './model';
import { arenaActors, projector, pruneHidden } from './scene';

const AREA = SCENE_AREA.pulapki;
const CAM = flatCamera(20, 13.5);
const px = (l: number, r: number, t: number, b: number) => bandFromPx(l, r, t, b, CAM, AREA);
const TITLE = px(16, 17, 18, 19);
const FRAME = px(16, 400, 50, 420);
const BARS = px(430, 650, 120, 330);
const ARENA_VIEW = projector(FRAME, 0);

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

/** Dwa słupki odsetka (0–100%) z kreską obiecanych 5%; krycie słupków i podpisy osobno. */
function barActors(id: string, names: [string, string], rates: [number, number], opacity: [number, number], colors: ['muted' | 'accent', 'muted' | 'accent']): ActorSpec[] {
  const h = (r: number): number => Math.max(0.001, r * (BARS.y1 - BARS.y0));
  const cx = (i: number): number => BARS.x0 + (BARS.x1 - BARS.x0) * (0.25 + 0.5 * i);
  const w = (BARS.x1 - BARS.x0) * 0.3;
  const bars: BlockItem[] = rates.map((r, i) => ({ key: `b${i}`, pos: [cx(i), BARS.y0 + h(r) / 2, 0], size: [w, h(r), 0.1], color: colors[i], opacity: opacity[i] }));
  const guard: LineSeries[] = [{ key: 'p', points: [[BARS.x0, BARS.y0 + h(ALPHA), 0.1], [BARS.x1, BARS.y0 + h(ALPHA), 0.1]], color: 'ink', dashed: true, width: 2 }];
  const labels: LabelItem[] = [
    ...rates.map((r, i): LabelItem => ({ key: `r${i}`, pos: [cx(i), BARS.y0 + h(r) + 0.4, 0], text: fmtPct(r, 1), style: 'value', anchor: 'center', opacity: opacity[i] })),
    ...names.map((n, i): LabelItem => ({ key: `n${i}`, pos: [cx(i), BARS.y0 - 0.45, 0], text: n, style: 'normal', anchor: 'center' })),
    { key: 'prog', pos: [BARS.x0, BARS.y0 + h(ALPHA) + 0.35, 0], text: `obiecane ${fmtPct(ALPHA)}`, style: 'muted', anchor: 'left' },
  ];
  return [
    { kind: 'blocks', id: `${id}-slupki`, shape: 'box', items: bars },
    { kind: 'lines', id: `${id}-prog`, series: guard },
    { kind: 'labels', id: `${id}-podpisy`, items: labels },
  ];
}

// ───────────────────────────── pułapka 1: mapa z samego szumu ─────────────────────────────

export const noiseFor = memo((env) => noiseWorlds(env.rng(STREAM_WORLDS)));
/** Tempo przycięć w jednej jednostce w całej lekcji: na godzinę obecności (model trzyma je na minutę). */
const RATE_HOUR = Math.round(CLIP_RATE * 60 * 1e6) / 1e6;
const rateText = `${fmtNum(RATE_HOUR, 2)} ${plural(RATE_HOUR, 'przycięcie', 'przycięcia', 'przycięć', 'przycięcia')} na godzinę obecności`;

interface NoiseState {
  noise: boolean;
  method: Correction;
  values: readonly number[];
  g: GiMap;
  lit: boolean[];
  worlds: NoiseWorlds;
}

const noiseDemo: Demo<NoiseState> = {
  params: [
    { id: 'szum', label: 'mapa z samego szumu', kind: 'toggle', default: true },
    { id: 'poprawka', label: 'poprawka Benjaminiego–Hochberga', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const noise = env.params.szum !== false;
    const method: Correction = env.params.poprawka === true ? 'bh' : 'brak';
    const worlds = noiseFor(env);
    const values = noise ? worlds.example : VALUES;
    const g = noise ? giStar(values) : MAIN;
    return { noise, method, values, g, lit: litOf(g.z, method), worlds };
  },
  view: (s) => {
    const actors = arenaActors({ ...ARENA_VIEW, gap: 0, values: [...s.values], mean: s.g.mean, sd: s.g.sd, cubes: 0.5, spheres: { z: s.g.z, lit: s.lit, opacity: 1 } });
    const w = s.worlds;
    const title = s.noise ? 'mapa z samego szumu (bez żadnego obszaru)' : 'dane z kroków (obszary są)';
    actors.push({ kind: 'labels', id: 'p1-tytul', items: [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: title, style: 'title', anchor: 'left' }] });
    actors.push(...barActors('p1', ['bez poprawki', 'po poprawce'], [w.anyRaw, w.anyBh], [1, 1], ['muted', 'accent']));
    return { camera: CAM, actors: pruneHidden(actors), caption: `Słupki: odsetek z ${fmtInt(NOISE_WORLDS)} map z samego szumu, na których świeci co najmniej jeden woksel.` };
  },
  readouts: (s) => {
    const shown = s.lit.filter(Boolean).length;
    const w = s.worlds;
    const out: Readout[] = [
      { label: 'świeci na pokazanej mapie', text: `${fmtInt(shown)} z ${fmtInt(CELLS)}`, value: shown, strong: true },
      { label: `mapy z szumu (${fmtInt(w.maps)}), na których świeci choć jeden woksel: bez poprawki`, text: fmtPct(w.anyRaw, 1), value: w.anyRaw, strong: true },
      { label: 'mapy z szumu, na których świeci choć jeden woksel: po poprawce Benjaminiego–Hochberga', text: fmtPct(w.anyBh, 1), value: w.anyBh, strong: true },
      { label: 'średnio świeci na mapie z szumu bez poprawki', text: fmtFixed(w.meanRaw, 1), value: w.meanRaw },
    ];
    return out;
  },
  intro: 'Przełącznik „mapa z samego szumu” podmienia dane na mapę bez żadnego obszaru: losowe wartości o tej samej średniej i rozrzucie. Włącz „poprawkę”, żeby zobaczyć, które woksele przeżyją.',
};

// ───────────────────────────── pułapka 2: liczby kontra tempo ─────────────────────────────

const presenceFor = memo((env) => presenceWorlds(env.rng(STREAM_PRESENCE)));

interface PresenceState {
  rate: boolean;
  values: number[];
  g: GiMap;
  lit: boolean[];
  worlds: PresenceWorlds;
}

const presenceDemo: Demo<PresenceState> = {
  params: [{ id: 'tempo', label: 'tempo zamiast liczb', kind: 'toggle', default: false }],
  init: (env) => {
    const rate = env.params.tempo === true;
    const worlds = presenceFor(env);
    const values = rate ? worlds.example.rates : worlds.example.counts;
    const g = giStar(values);
    return { rate, values, g, lit: litOf(g.z, 'bh'), worlds };
  },
  view: (s) => {
    const actors = arenaActors({ ...ARENA_VIEW, gap: 0, values: s.values, mean: s.g.mean, sd: s.g.sd, cubes: 0.5, spheres: { z: s.g.z, lit: s.lit, opacity: 1 } });
    const what = s.rate ? 'tempo przycięć (na godzinę obecności)' : 'liczba przycięć';
    actors.push({ kind: 'labels', id: 'p2-tytul', items: [{ key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `${what}; minuty obecności z próbek pozycji`, style: 'title', anchor: 'left' }] });
    const w = s.worlds;
    actors.push(...barActors('p2', ['liczby', 'tempo'], [w.alarm[0], w.alarm[1]], [s.rate ? 0.45 : 1, s.rate ? 1 : 0.45], ['muted', 'accent']));
    return { camera: CAM, actors: pruneHidden(actors), caption: `Słupki: odsetek z ${fmtInt(PRESENCE_WORLDS)} światów, w których po poprawce świeci gorący punkt, choć tempo przycięć jest wszędzie jednakowe.` };
  },
  readouts: (s) => {
    const w = s.worlds;
    const k = s.rate ? 1 : 0;
    const shown = s.lit.filter((b, i) => b && s.g.z[i] > 0).length;
    return [
      { label: 'gorące woksele na pokazanej mapie (po poprawce)', text: fmtInt(shown), value: shown, strong: true },
      { label: `światy (${fmtInt(w.maps)}) z gorącym punktem po poprawce: ${s.rate ? 'tempo' : 'liczby'}`, text: fmtPct(w.alarm[k], 1), value: w.alarm[k], strong: true },
      { label: `średnio gorących wokseli po poprawce: ${s.rate ? 'tempo' : 'liczby'}`, text: fmtFixed(w.meanHot[k], 1), value: w.meanHot[k] },
    ];
  },
  intro: `Gracze nie spędzają w Arenie jednakowo dużo czasu: przy wejściu z Tunelu od ${fmtInt(PRESENCE_MIN)} do ${fmtInt(PRESENCE_MAX)} minut obecności na woksel, a przycięcia mają wszędzie to samo tempo: ${rateText}. Przełącznik „tempo” zmienia mapę z liczb na tempo.`,
};

export const traps: Trap[] = [
  {
    id: 'plamy',
    title: `${fmtInt(RAW_COUNT)} wokseli z p < ${fmtNum(ALPHA)} to nie ${fmtInt(RAW_COUNT)} problemów`,
    claim: `„${fmtInt(RAW_COUNT)} wokseli ma p < ${fmtNum(ALPHA)} — mamy ${fmtInt(RAW_COUNT)} miejsc do poprawy.”`,
    body: `Kusi, bo każdy woksel ma przecież małą wartość p. Ale testujemy ${fmtCount(CELLS, 'miejsce', 'miejsca', 'miejsc')} naraz. Na mapie z samego szumu, bez żadnego obszaru, p < ${fmtNum(ALPHA)} wypada średnio w ok. ${fmtInt(Math.round(CELLS * ALPHA))} z ${fmtInt(CELLS)} wokseli (nominalnie ${fmtInt(CELLS)} × ${fmtPct(ALPHA)} = ${fmtNum(CELLS * ALPHA, 2)}), a sąsiednie świecą razem, bo ich otoczenia się nakładają. W takim szumie co najmniej jeden woksel świeci w zdecydowanej większości map. Po poprawce Benjaminiego–Hochberga ([[procedura Benjaminiego–Hochberga]]) taki fałszywy alarm zdarza się tylko w kilku procentach map. Na naszej mapie ${fmtInt(BH_COUNT)} z ${fmtInt(RAW_COUNT)} wokseli przeżywa poprawkę — tylko te warto gonić.`,
    watch: 'Zostaw „mapa z samego szumu” i włącz „poprawkę”: słupki pokazują odsetek map z szumu, na których świeci coś bez poprawki i po niej. Wyłącz szum, żeby wrócić do naszych danych.',
    demo: noiseDemo,
    fix: { lessonId: '7.8', text: 'poprawki na wielokrotne porównania' },
  },
  {
    id: 'ruch',
    title: 'Gorący punkt na liczbach to często tylko większy ruch',
    claim: '„Gi* na liczbie przycięć pokazuje gorący punkt przy wejściu z Tunelu — tam coś się psuje.”',
    body: `Kusi, bo więcej przycięć wygląda na gorsze miejsce. Ale przy wejściu gracze spędzają ${krotnie(PRESENCE_MAX / PRESENCE_MIN, 1)} więcej czasu niż w najspokojniejszym wokselu, więc nawet przy jednakowym tempie ${rateText} mapa liczb „świeci” tam prawie zawsze, nawet po poprawce (słupek „liczby”). Gi* na tempie (przycięcia na godzinę obecności) ma fałszywy alarm rzadziej, ale nie na poziomie ${fmtPct(ALPHA)}: woksele z małą obecnością mają bardzo niepewne tempo. Porządnie: model z ekspozycją, który liczy przycięcia razem z czasem obecności.`,
    watch: `Przełącz „tempo zamiast liczb”: słupek „liczby” staje się blady, a „tempo” wyraźny; odsetek światów z gorącym punktem spada, ale nie do obiecanych ${fmtPct(ALPHA)}.`,
    demo: presenceDemo,
    fix: { lessonId: '12.2', text: 'normalizacja przez czas obecności' },
  },
];
