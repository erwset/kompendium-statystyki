/**
 * Lekcja 8.H3 — pułapki: (1) „jeden promień poza pasem — odkrycie” (koperta to test przy każdym
 * promieniu osobno), (2) „szczyt przy 1 m, więc skupiska mają promień 1 m” (szczyt przesuwa się wolniej niż rozmiar).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import { bandFromPx, flatCamera } from '../../engine/testCard';
import type { BlockItem, Demo, Env, LabelItem, Trap } from '../../engine/types';
import {
  CLUSTER_SIZE,
  ENVELOPE_SIMS,
  N,
  RADII,
  RANDOM_POINTS,
  REF_FALSE_ALARM,
  REF_SINGLE_ALARM,
  R_FOCUS,
  R_MAX,
  SIDE,
  SPREADS,
  SPREAD_REF,
  SPREAD_WORLDS,
  STREAM_SPREAD,
  STREAM_TRAP_WORLDS,
  TRAP_WORLDS,
  WARSZTAT,
  outsideEnvelope,
  readCurve,
  spreadWorlds,
  trapWorlds,
  type SpreadWorlds,
  type TrapWorlds,
} from './model';
import { chartActors, fitScale, projector, zoneActors } from './scene';

const AREA = SCENE_AREA.pulapki;
const CAM = flatCamera(20, 13.5, [0, 0, 0]);
const TITLE = bandFromPx(16, 17, 18, 19, CAM, AREA);
const NOTE = bandFromPx(16, 17, 40, 41, CAM, AREA);
const PLOT = bandFromPx(104, 340, 100, 330, CAM, AREA);
const SIDE_FRAME = bandFromPx(390, 650, 100, 400, CAM, AREA);
const GRID_X0 = bandFromPx(420, 421, 0, 1, CAM, AREA).x0;
const GRID_Y0 = bandFromPx(0, 1, 130, 131, CAM, AREA).y1;
const GRID_LABEL = bandFromPx(420, 421, 98, 99, CAM, AREA);
const SQ = 0.55;
const K_MIN = 1;

const memo = <T>(make: (env: Env) => T): ((env: Env) => T) => {
  const m = new Map<number, T>();
  return (env) => {
    let v = m.get(env.seed);
    if (!v) {
      v = make(env);
      m.set(env.seed, v);
    }
    return v;
  };
};

const dims = (): string => SIDE.map((v) => fmtInt(v)).join(' × ');

// ───────────────────────────── pułapka 1: wiele promieni naraz ─────────────────────────────

const worldsFor = memo((env) => trapWorlds(env.rng(STREAM_TRAP_WORLDS)));
const countOut = (tw: TrapWorlds, k: number): number => tw.worlds.filter((c) => outsideEnvelope(c, tw.envelope, k)).length;

interface RadiiState {
  k: number;
  tw: TrapWorlds;
}

const radiiDemo: Demo<RadiiState> = {
  intro: `Czysty przypadek, bez żadnej struktury: ${fmtInt(TRAP_WORLDS)} światów po ${fmtInt(N)} punktów rozsianych losowo w Warsztacie, a pas to koperta z ${fmtInt(ENVELOPE_SIMS)} rozsiań. Cienkie krzywe to światy; pomarańczowa — świat, który wyszedł poza pas (nad albo pod) przy którymś z pierwszych sprawdzanych promieni. Suwak ustawia, ile promieni sprawdzamy (od najmniejszego). Kwadraty po prawej to światy.`,
  params: [{ id: 'k', label: 'liczba sprawdzanych promieni', kind: 'slider', default: RADII.length, min: K_MIN, max: RADII.length, step: 1, format: (v) => fmtInt(v) }],
  init: (env) => ({ k: Math.min(RADII.length, Math.max(K_MIN, Math.round(Number(env.params.k)) || RADII.length)), tw: worldsFor(env) }),
  view: (s) => {
    const hot = s.tw.worlds.map((c) => outsideEnvelope(c, s.tw.envelope, s.k));
    const out = hot.filter(Boolean).length;
    const chart = chartActors({
      id: 'wiele',
      plot: PLOT,
      domain: [-0.5, 0.8],
      band: { lower: s.tw.envelope.lower, upper: s.tw.envelope.upper, opacity: 0.7 },
      sims: { curves: s.tw.worlds, shown: s.tw.worlds.length, hot },
      marker: RADII[s.k - 1],
    });
    const squares: BlockItem[] = hot.map((h, i) => ({
      key: `d${i}`,
      pos: [GRID_X0 + (i % 10) * SQ + SQ / 2, GRID_Y0 - Math.floor(i / 10) * SQ - SQ / 2, 0],
      size: [SQ * 0.85, SQ * 0.85, 0.05],
      color: h ? 'orange' : 'blueSoft',
      info: `świat ${fmtInt(i + 1)}: ${h ? 'poza pasem' : 'w pasie'}`,
    }));
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `${s.k === RADII.length ? `wszystkie ${fmtCount(s.k, 'promień', 'promienie', 'promieni')}` : fmtCount(s.k, 'promień', 'promienie', 'promieni')}: poza pasem w ${fmtInt(out)} z ${fmtInt(TRAP_WORLDS)} światów`, style: 'title', anchor: 'left' },
      { key: 'notka', pos: [NOTE.x0, NOTE.y1, 0], text: `to czysty przypadek, żaden świat nie ma struktury; sprawdzamy r ≤ ${fmtNum(RADII[s.k - 1], 2)} m`, style: 'muted', anchor: 'left' },
      { key: 'siatka', pos: [GRID_LABEL.x0, GRID_LABEL.y1, 0], text: 'pomarańczowe: poza pasem', style: 'normal', anchor: 'left' },
    ];
    return { camera: CAM, actors: [...chart.actors, { kind: 'blocks', id: 'wiele-dni', shape: 'box', items: squares }, { kind: 'labels', id: 'wiele-podpisy', items: labels }], caption: 'Lewo — pas koperty i krzywe światów bez struktury; prawo — każdy świat to jeden kwadrat.' };
  },
  readouts: (s) => {
    const share = countOut(s.tw, s.k) / s.tw.worlds.length;
    const single = RADII.reduce((t, _, i) => t + s.tw.worlds.filter((c) => c[i] > s.tw.envelope.upper[i] || c[i] < s.tw.envelope.lower[i]).length, 0) / (RADII.length * s.tw.worlds.length);
    return [
      { label: `poza pasem przy którymś z ${fmtCount(s.k, 'promienia', 'promieni', 'promieni')}`, text: fmtPct(share, 0), value: Math.round(share * 100) / 100, strong: true },
      { label: 'poza pasem przy jednym, dowolnym promieniu (średnio)', text: fmtPct(single, 0), value: Math.round(single * 100) / 100 },
    ];
  },
};

// ───────────────────────────── pułapka 2: szczyt a rozrzut skupisk ─────────────────────────────

const spreadFor = memo((env) => spreadWorlds(env.rng(STREAM_SPREAD)));
const SPREAD_SCALE = fitScale(SIDE_FRAME, WARSZTAT);
const SPREAD_PROJ = projector(SIDE_FRAME, WARSZTAT, SPREAD_SCALE);

interface SpreadState {
  i: number;
  sw: SpreadWorlds;
}

const spreadDemo: Demo<SpreadState> = {
  intro: `Przycięcia jak w krokach: po ${fmtInt(CLUSTER_SIZE)} wokół czterech stołów i ${fmtInt(RANDOM_POINTS)} losowych, ale rozrzut skupisk (odchylenie wokół stołu w poziomie; w pionie o połowę mniejsze) ustawiasz suwakiem. Odczyty to średnie położenie szczytu i średnia jego wysokość z ${fmtInt(SPREAD_WORLDS)} światów; na scenie pierwszy świat.`,
  params: [{ id: 'rozrzut', label: 'rozrzut skupisk [m]', kind: 'slider', default: SPREADS[1], values: SPREADS, format: (v) => fmtNum(v, 1) }],
  init: (env) => ({ i: Math.max(0, SPREADS.indexOf(Number(env.params.rozrzut))), sw: spreadFor(env) }),
  view: (s) => {
    const curve = s.sw.curves[s.i];
    const pk = readCurve(curve, { lower: RADII.map(() => -Infinity), upper: RADII.map(() => Infinity) });
    const chart = chartActors({ id: 'rozrzut', plot: PLOT, domain: [-0.5, 1.2], curve, reveal: RADII.length, marker: s.sw.peakR[s.i] });
    const zone = zoneActors({ id: 'rozrzut-bryla', box: WARSZTAT, proj: SPREAD_PROJ, scale: SPREAD_SCALE, points: s.sw.examples[s.i], tables: true, ballSize: 0.16 });
    const labels: LabelItem[] = [
      { key: 'tytul', pos: [TITLE.x0, TITLE.y1, 0], text: `rozrzut skupisk ${fmtNum(SPREADS[s.i], 1)} m: szczyt przy r = ${fmtNum(s.sw.peakR[s.i], 2)} m`, style: 'title', anchor: 'left' },
      { key: 'notka', pos: [NOTE.x0, NOTE.y1, 0], text: `wysokość szczytu (średnio z ${fmtInt(SPREAD_WORLDS)} światów) ${fmtFixed(s.sw.peakValue[s.i], 2)} m`, style: 'muted', anchor: 'left' },
      { key: 'szczyt', pos: [chart.x(pk.peakR), chart.y(pk.peakValue) + 0.5, 0], text: `${fmtFixed(pk.peakValue, 2)} m`, style: 'value', color: 'accent', anchor: 'center' },
    ];
    return { camera: CAM, actors: [...chart.actors, ...zone, { kind: 'labels', id: 'rozrzut-podpisy', items: labels }], caption: `Lewo — krzywa L − r pierwszego świata (znacznik: średnie położenie szczytu ze wszystkich); prawo — ten świat w Warsztacie ${dims()} m.` };
  },
  readouts: (s) => [
    { label: 'rozrzut skupisk z generatora [m]', text: fmtNum(SPREADS[s.i], 1), value: SPREADS[s.i] },
    { label: 'szczyt: średnie położenie [m]', text: fmtFixed(s.sw.peakR[s.i], 2), value: s.sw.peakR[s.i], strong: true },
    { label: 'szczyt: średnia wysokość [m]', text: fmtFixed(s.sw.peakValue[s.i], 2), value: Math.round(s.sw.peakValue[s.i] * 100) / 100, strong: true },
    { label: 'szczyt / rozrzut', text: fmtFixed(s.sw.peakR[s.i] / SPREADS[s.i], 1), value: Math.round((s.sw.peakR[s.i] / SPREADS[s.i]) * 10) / 10 },
  ],
};

export const traps: Trap[] = [
  {
    id: 'wiele-promieni',
    title: 'Jeden promień poza pasem — odkrycie?',
    claim: '„Krzywa wyszła poza pas przy jednym promieniu — w tej skali coś jest.”',
    body: `Myśl: każdy promień poza kopertą to odkrycie. Błąd: koperta z ${fmtInt(ENVELOPE_SIMS)} rozsiań działa jak test przy każdym promieniu osobno. Przy jednym promieniu świat bez struktury wychodzi poza pas najwyżej w ${fmtPct(REF_SINGLE_ALARM, 0)} przypadków: musiałby być najwyższą albo najniższą ze ${fmtInt(ENVELOPE_SIMS + 1)} krzywych, a to ${fmtInt(Math.round(REF_SINGLE_ALARM * (ENVELOPE_SIMS + 1)))} / ${fmtInt(ENVELOPE_SIMS + 1)}. Ale ${fmtCount(RADII.length, 'promień', 'promienie', 'promieni')} to ${fmtCount(RADII.length, 'test', 'testy', 'testów')} naraz, więc przy którymś z nich pas opuszcza ok. ${fmtPct(REF_FALSE_ALARM, 0)} takich światów ([[problem wielokrotnych porównań]]). Pokaz obok używa jednej koperty, więc jego liczba może wyjść trochę inna. Uczciwiej: ustalić promienie z góry i patrzeć na ciągły zakres nad kopertą albo użyć jednej, szerszej granicy dla całej krzywej naraz. Jeden promień poza pasem, bez sąsiadów i bez powodu, to jeszcze nie odkrycie. Uwaga: zejście pod pas przy ${fmtNum(R_MAX)} m w danych Warsztatu nie jest takim przypadkiem — to druga strona skupiania (krok „Odczyt skali”).`,
    watch: `Przesuwaj „liczba sprawdzanych promieni” od ${fmtInt(K_MIN)} do ${fmtInt(RADII.length)} i patrz, ile światów bez żadnej struktury wychodzi poza pas.`,
    demo: radiiDemo,
    fix: { lessonId: '7.8', text: 'wiele porównań naraz' },
  },
  {
    id: 'szczyt',
    title: `Szczyt przy ${fmtNum(R_FOCUS)} m — skupiska mają promień ${fmtNum(R_FOCUS)} m?`,
    claim: `„Szczyt jest przy ${fmtNum(R_FOCUS)} m, więc skupiska mają promień ${fmtNum(R_FOCUS)} m.”`,
    body: `Myśl: wierzchołek krzywej to rozmiar skupiska. Błąd: szczyt przesuwa się wolniej niż rozmiar skupiska, a jego wysokość zależy od tego, jak gęsto i jak ciasno punkty siedzą. Rozrzut skupisk ${SPREADS.map((v) => fmtNum(v, 1)).join(' / ')} m daje szczyt średnio przy ok. ${SPREAD_REF.peakR.map((v) => fmtNum(v, 2)).join(' / ')} m, a jego wysokość spada z ok. ${fmtFixed(SPREAD_REF.peakValue[0], 2)} do ok. ${fmtFixed(SPREAD_REF.peakValue[2], 2)} m. Odczytuj zakres promieni nad kopertą („do jakiej odległości”), nie wierzchołek.`,
    watch: 'Przesuwaj „rozrzut skupisk” i porównaj go z położeniem szczytu oraz jego wysokością.',
    demo: spreadDemo,
    fix: { lessonId: '12.7', text: 'skupiska zdarzeń w różnych skalach' },
  },
];
