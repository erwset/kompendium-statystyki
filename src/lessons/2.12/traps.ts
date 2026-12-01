/**
 * Lekcja 2.12 — pułapki, każda z pokazem (Stacja w kadrze z prawej, tabela w lewym górnym rogu):
 *   1. liczenie z mapy z góry (pole zamiast objętości),
 *   2. losowy punkt to nie losowy gracz (pozycje awatarów nie są jednostajne),
 *   3. najpierw strefa, potem punkt (każda strefa dostaje 1/6 punktów).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CameraSpec, Demo, LiveFormula, OverlaySpec, Readout, SceneSpec, Trap } from '../../engine/types';
import { DEFAULT_TRAJECTORY, randomPointInStation } from '../../world';

/** Zakres wysokości głowy awatara (m) z generatora ruchu. */
const EYE = DEFAULT_TRAJECTORY.eyeHeight;
import {
  ARENA,
  BOX,
  BOX_H,
  HEIGHT,
  HOL,
  NAMES,
  S_TRAP,
  TARAS,
  TUNEL,
  ZONE_COUNT,
  avatarPoints,
  countOf,
  mapShare,
  pointsInBox,
  pointsZoneFirst,
  volShare,
  zoneCounts,
  zonesOf,
  zonesShare,
} from './model';
import { boxHeightLabel, floorActor, mapTable, outlineActor, pointItems, pointsActor, punktow, share3, speakersActor, zoneLabels, zonesActor, type Target, type ViewKind } from './scene';

/** Kamery pokazów: Stacja przesunięta w prawo, z lewej miejsce na tabelę. */
const SHIFT = -6;
const T_TOP: CameraSpec = { mode: 'persp', position: [SHIFT, 70, 0.05], target: [SHIFT, 0, 0], fov: 21, viewWidth: 36, orbit: false };
const T_SIDE: CameraSpec = { mode: 'persp', position: [SHIFT, 3, 82], target: [SHIFT, 3, 0], fov: 21, viewWidth: 36, orbit: false };
const T_3D: CameraSpec = { mode: 'persp', position: [SHIFT + 1, 19, 27], target: [SHIFT + 1, 1, 0.6], fov: 40, viewWidth: 35 };
const camOf = (v: ViewKind): CameraSpec => (v === 'top' ? T_TOP : v === 'side' ? T_SIDE : T_3D);

const viewParam = (v: unknown, fb: ViewKind): ViewKind => (v === 'top' || v === 'side' || v === '3d' ? v : fb);

/** Wspólna scena pokazu: Stacja, badana strefa, opcjonalne punkty, tabela. */
function trapScene(view: ViewKind, t: Target, pts: Float64Array | null, cls: (i: number) => 'traf' | 'inna' | 'poza', table: OverlaySpec, caption: string): SceneSpec {
  const n = pts ? countOf(pts) : 0;
  const labels = [...zoneLabels(view, t, view === 'side' && typeof t === 'number' ? [t] : undefined), ...(view === 'side' ? [boxHeightLabel()] : [])];
  return {
    camera: camOf(view),
    actors: [floorActor(), outlineActor(), zonesActor(t), speakersActor(false), pointsActor(pts ? pointItems(pts, n, cls) : []), { kind: 'labels', id: 'podpisy', items: labels }],
    overlays: [table],
    caption,
  };
}

const ALL_ZONES = Array.from({ length: ZONE_COUNT }, (_, k) => k);

// ───────────────────────────── 1. mapa z góry ─────────────────────────────

interface MapState {
  view: ViewKind;
}

const mapDemo: Demo<MapState> = {
  params: [
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'top',
      options: [
        { value: 'top', label: 'z góry (mapa)' },
        { value: 'side', label: 'z boku' },
      ],
    },
  ],
  intro: `Przełączaj widok. Z góry Taras wygląda na sporą strefę; z boku widać, że ma ${fmtInt(HEIGHT[TARAS])} m wysokości przy ${fmtInt(BOX_H)} m obrysu. Tabela zestawia udział każdej strefy na mapie i w objętości.`,
  init: (env) => ({ view: viewParam(env.params.widok, 'top') }),
  view: (s) =>
    trapScene(
      s.view,
      TARAS,
      null,
      () => 'inna',
      mapTable(ALL_ZONES),
      s.view === 'top' ? 'Z góry: Taras (pomarańczowy) zajmuje tyle podłogi co Galeria.' : `Z boku: Taras ma ${fmtInt(HEIGHT[TARAS])} m wysokości, obrys ${fmtInt(BOX_H)} m. Nad Tarasem jest pusta przestrzeń.`,
    ),
  readouts: (): Readout[] =>
    [TARAS, HOL, ARENA].map((k) => ({ label: `${NAMES[k]}: mapa / objętość`, text: `${share3(mapShare(k))} / ${share3(volShare(k))}`, tag: `strefa-${k}`, strong: k === TARAS })),
  formulas: (): LiveFormula[] => [
    {
      result: { label: 'szansa trafienia na Taras', value: volShare(TARAS), text: fmtNum(volShare(TARAS), 3), tag: 'badana' },
      expr: [
        { label: 'udział na mapie', value: mapShare(TARAS), text: fmtNum(mapShare(TARAS), 3) },
        '×',
        { label: 'wysokość Tarasu', value: HEIGHT[TARAS], text: fmtInt(HEIGHT[TARAS]) },
        '/',
        { label: 'wysokość obrysu', value: BOX_H, text: fmtInt(BOX_H) },
      ],
      note: `Arena sięga sufitu obrysu (${fmtInt(HEIGHT[ARENA])} m), więc u niej mapa i objętość dają to samo: ${fmtNum(volShare(ARENA), 3)}.`,
    },
  ],
};

// ───────────────────────────── 2. losowy punkt ≠ losowy gracz ─────────────────────────────

export const T2_N = 3000;

interface AvatarState {
  avatars: boolean;
  view: ViewKind;
  pts: Float64Array;
}

/** Udziały punktów w strefach (indeks ZONE_COUNT = poza strefami). */
function sharesOf(pts: Float64Array): number[] {
  const n = countOf(pts);
  return zoneCounts(zonesOf(pts)).map((c) => c / n);
}

function heightRange(pts: Float64Array): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < countOf(pts); i++) {
    lo = Math.min(lo, pts[3 * i + 1]);
    hi = Math.max(hi, pts[3 * i + 1]);
  }
  return [lo, hi];
}

const avatarDemo: Demo<AvatarState> = {
  params: [
    { id: 'awatary', label: 'Pozycje awatarów zamiast punktów jednostajnych', kind: 'toggle', default: true },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: '3d',
      options: [
        { value: '3d', label: 'przestrzenny' },
        { value: 'top', label: 'z góry' },
        { value: 'side', label: 'z boku' },
      ],
    },
  ],
  intro: `${punktow(T2_N)}: albo próbki pozycji awatarów z generatora ruchu po Stacji, albo punkty jednostajne w obrysie. Porównaj udział Areny z jej udziałem w objętości (${fmtNum(volShare(ARENA), 3)}).`,
  init(env) {
    const avatars = env.params.awatary !== false;
    const pts = avatars ? avatarPoints(T2_N, env.rng(S_TRAP + 2)) : pointsInBox(T2_N, BOX, env.rng(S_TRAP + 1));
    return { avatars, view: viewParam(env.params.widok, '3d'), pts };
  },
  view(s) {
    const zones = zonesOf(s.pts);
    const sh = sharesOf(s.pts);
    const table: OverlaySpec = {
      kind: 'table',
      id: 'tabela',
      title: s.avatars ? 'Udział próbek awatarów i objętości' : 'Udział punktów jednostajnych i objętości',
      columns: ['punkty', 'objętość'],
      rows: [...ALL_ZONES.map((k) => ({ header: NAMES[k], cells: [{ text: share3(sh[k]), tag: `strefa-${k}`, strong: k === ARENA }, { text: share3(volShare(k)), tag: `strefa-${k}` }] })), { header: 'poza strefami', cells: [{ text: share3(sh[ZONE_COUNT]), tag: 'poza' }, { text: share3(1 - ALL_ZONES.reduce((a, k) => a + volShare(k), 0)), tag: 'poza' }] }],
      placement: 'corner-left',
    };
    return trapScene(
      s.view,
      ARENA,
      s.pts,
      (i) => (zones[i] === ARENA ? 'traf' : zones[i] < 0 ? 'poza' : 'inna'),
      table,
      s.avatars ? 'Próbki pozycji awatarów: wszystkie w strefach, na wysokości głowy. Pomarańczowe — w Arenie.' : 'Punkty jednostajne: wypełniają cały obrys, także pustą przestrzeń. Pomarańczowe — w Arenie.',
    );
  },
  readouts(s): Readout[] {
    const sh = sharesOf(s.pts);
    const [lo, hi] = heightRange(s.pts);
    return [
      { label: 'udział Areny wśród punktów', text: fmtFixed(sh[ARENA], 3), value: sh[ARENA], tag: 'traf', strong: true },
      { label: 'udział Areny w objętości obrysu', text: fmtFixed(volShare(ARENA), 3), value: volShare(ARENA) },
      { label: 'poza strefami', text: fmtFixed(sh[ZONE_COUNT], 3), value: sh[ZONE_COUNT], tag: 'poza' },
      { label: 'wysokość punktów', text: `od ${fmtFixed(lo, 1)} do ${fmtFixed(hi, 1)} m` },
    ];
  },
  formulas(s): LiveFormula[] {
    const k = zoneCounts(zonesOf(s.pts))[ARENA];
    return [
      {
        result: { label: 'udział Areny wśród punktów', value: k / T2_N, text: fmtFixed(k / T2_N, 3), tag: 'traf' },
        expr: [
          { label: 'punkty w Arenie', value: k, text: fmtInt(k), tag: 'traf' },
          '/',
          { label: 'wszystkie punkty', value: T2_N, text: fmtInt(T2_N) },
        ],
      },
    ];
  },
};

// ───────────────────────────── 3. najpierw strefa, potem punkt ─────────────────────────────

export const T3_N = 3000;

interface ZoneFirstState {
  gen: 'strefa' | 'jednostajny';
  pts: Float64Array;
}

function stationUniform(n: number, env: Parameters<Demo<ZoneFirstState>['init']>[0]): Float64Array {
  const r = env.rng(S_TRAP + 3);
  const out = new Float64Array(3 * n);
  for (let i = 0; i < n; i++) {
    const p = randomPointInStation(r);
    out.set(p, 3 * i);
  }
  return out;
}

const zoneFirstDemo: Demo<ZoneFirstState> = {
  params: [
    {
      id: 'generator',
      label: 'Generator',
      kind: 'choice',
      default: 'strefa',
      options: [
        { value: 'strefa', label: 'najpierw losowa strefa, potem punkt w niej' },
        { value: 'jednostajny', label: 'jednostajnie w strefach Stacji' },
      ],
    },
  ],
  intro: `${punktow(T3_N)} w strefach Stacji, Tunel na pomarańczowo. Generator „najpierw strefa” daje każdej strefie tyle samo punktów, niezależnie od jej objętości. Porównaj gęstość punktów w Tunelu i w Arenie.`,
  init(env) {
    const gen = env.params.generator === 'jednostajny' ? 'jednostajny' : 'strefa';
    return { gen, pts: gen === 'strefa' ? pointsZoneFirst(T3_N, env.rng(S_TRAP + 4)) : stationUniform(T3_N, env) };
  },
  view(s) {
    const zones = zonesOf(s.pts);
    const sh = sharesOf(s.pts);
    const table: OverlaySpec = {
      kind: 'table',
      id: 'tabela',
      title: 'Udział punktów i objętości stref',
      columns: ['punkty', 'objętość'],
      rows: ALL_ZONES.map((k) => ({ header: NAMES[k], cells: [{ text: share3(sh[k]), tag: `strefa-${k}`, strong: k === TUNEL }, { text: share3(zonesShare(k)), tag: `strefa-${k}` }] })),
      placement: 'corner-left',
    };
    return trapScene(
      'top',
      TUNEL,
      s.pts,
      (i) => (zones[i] === TUNEL ? 'traf' : 'inna'),
      table,
      s.gen === 'strefa' ? 'Najpierw strefa: mały Tunel (pomarańczowy) jest gęsto zasypany, duża Arena — rzadko.' : 'Jednostajnie: gęstość punktów jest wszędzie taka sama, Tunel dostaje mało, bo jest mały.',
    );
  },
  readouts(s): Readout[] {
    const sh = sharesOf(s.pts);
    return [
      { label: 'udział punktów w Tunelu', text: fmtFixed(sh[TUNEL], 3), value: sh[TUNEL], tag: 'traf', strong: true },
      { label: 'udział Tunelu w objętości stref', text: fmtFixed(zonesShare(TUNEL), 3), value: zonesShare(TUNEL) },
      { label: 'udział punktów w Arenie', text: fmtFixed(sh[ARENA], 3), value: sh[ARENA] },
      { label: 'udział Areny w objętości stref', text: fmtFixed(zonesShare(ARENA), 3), value: zonesShare(ARENA) },
    ];
  },
  formulas(s): LiveFormula[] {
    const k = zoneCounts(zonesOf(s.pts))[TUNEL];
    return [
      {
        result: { label: 'udział punktów w Tunelu', value: k / T3_N, text: fmtFixed(k / T3_N, 3), tag: 'traf' },
        expr: [
          { label: 'punkty w Tunelu', value: k, text: fmtInt(k), tag: 'traf' },
          '/',
          { label: 'wszystkie punkty', value: T3_N, text: fmtInt(T3_N) },
        ],
        note: `Generator „najpierw strefa” daje każdej strefie średnio 1/${fmtInt(ZONE_COUNT)} = ${fmtFixed(1 / ZONE_COUNT, 3)} punktów; Tunel ma tylko ${fmtFixed(zonesShare(TUNEL), 3)} objętości stref.`,
      },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const ZF_TUNNEL = 1 / ZONE_COUNT / zonesShare(TUNEL);

export const traps: Trap[] = [
  {
    id: 'mapa-z-gory',
    title: 'Liczę z mapy z góry',
    claim: `„Taras to ${fmtPct(mapShare(TARAS))} mapy, więc ${fmtPct(mapShare(TARAS))} sond trafi na Taras.”`,
    body: `Sondy wypełniają objętość obrysu, nie jego podłogę. Udział na mapie równa się szansie tylko dla strefy, która sięga sufitu obrysu. Taras ma ${fmtInt(HEIGHT[TARAS])} m wysokości przy ${fmtInt(BOX_H)} m obrysu, więc dostaje ${share3(volShare(TARAS))} sond, a nie ${share3(mapShare(TARAS))}. Hol (${fmtInt(HEIGHT[HOL])} m): ${share3(mapShare(HOL))} mapy, ale ${share3(volShare(HOL))} objętości. Arena (${fmtInt(HEIGHT[ARENA])} m) ma oba udziały równe: ${share3(volShare(ARENA))}.\n\nPoprawnie: szansa = objętość strefy / objętość obrysu, albo — to samo — udział na mapie × wysokość strefy / wysokość obrysu.`,
    watch: 'Przełącz widok z mapy na widok z boku i porównaj obie kolumny tabeli. Sprawdź, dla której strefy liczby w kolumnach są równe i dlaczego.',
    demo: mapDemo,
    fix: { lessonId: '5.17', text: 'próbkowanie w przestrzeni 3D: po objętości, po powierzchni' },
  },
  {
    id: 'punkt-to-nie-gracz',
    title: 'Losowy punkt to nie losowy gracz',
    claim: `„Arena to ${fmtPct(volShare(ARENA))} objętości obrysu, więc mniej więcej ${fmtPct(volShare(ARENA))} awatarów jest w Arenie.”`,
    body: `Szansa = objętość / objętość działa tylko dla punktu jednostajnie losowego. Awatary takie nie są: chodzą tylko po strefach (nigdy w pustej przestrzeni), trzymają głowę na wysokości od ${fmtNum(EYE[0], 1)} do ${fmtNum(EYE[1], 1)} m i spędzają w strefach różnie dużo czasu — w Arenie najdłużej, w Tunelu najkrócej. Udział Areny wśród próbek pozycji mówi o tym, gdzie gracze spędzają czas, a nie o tym, ile miejsca zajmuje Arena.\n\nDo map gęstości ruchu potrzebna jest normalizacja przez czas ekspozycji — o tym lekcja 12.2.`,
    watch: 'Porównaj kolumny tabeli przy włączonych i wyłączonych pozycjach awatarów. Zobacz udział Areny, wiersz „poza strefami” i wysokość punktów (widok z boku).',
    demo: avatarDemo,
    fix: { lessonId: '12.2', text: 'mapy gęstości z normalizacją przez czas ekspozycji' },
  },
  {
    id: 'najpierw-strefa',
    title: 'Najpierw strefa, potem punkt',
    claim: '„Losuję jedną z sześciu stref, potem punkt w niej — to też losowy punkt w Stacji.”',
    body: `Taki generator daje każdej strefie średnio 1/${fmtInt(ZONE_COUNT)} punktów, niezależnie od jej wielkości. Tunel zajmuje ${share3(zonesShare(TUNEL))} objętości stref, a dostaje ${share3(1 / ZONE_COUNT)} punktów — ${krotnie(ZF_TUNNEL)} za dużo. Arena zajmuje ${share3(zonesShare(ARENA))}, a dostaje tyle samo co Tunel, czyli za mało. Gęstość punktów w małych strefach jest więc dużo większa niż w dużych.\n\nPoprawnie: strefę trzeba losować z szansą proporcjonalną do objętości (objętość strefy / objętość wszystkich stref) albo rzucać punkty w obrys i odrzucać te, które wypadły poza strefy.`,
    watch: 'Przełącz generator i patrz na Tunel. Porównaj kolumny tabeli: przy generatorze „najpierw strefa” każda strefa ma w kolumnie punktów mniej więcej tyle samo.',
    demo: zoneFirstDemo,
    fix: { lessonId: '4.17', text: 'losowe punkty w 3D: jak losować, żeby nie zagęszczać' },
  },
];
