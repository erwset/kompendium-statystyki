/**
 * Lekcja 2.4 — piaskownica: udział słabego sprzętu i szansa awarii w każdej grupie, plus przełącznik
 * czterech zapisów tych samych liczb: przestrzeń (3D), kwadrat jednostkowy, tabela 2×2, drzewo.
 *
 * Świat losuje generator ze src/world w trybie dokładnym. Udział sprzętu zmienia się co 10 punktów,
 * a szanse co 1 punkt, więc liczby sesji są zawsze całkowite (np. 300 × 0,29 = 87) i zgadzają się z suwakami.
 */
import { fmtInt, fmtNum } from '../../engine/format';
import type { ActorSpec, Demo, LabelItem, LiveFormula, OverlaySpec, ParamDef, Readout, SceneSpec } from '../../engine/types';
import { CRASH_CHANCE, HARDWARE_SHARES_TWO } from '../../world';
import { CHANCE_STEP, SHARE_SLIDER, countsOf, drawWorld, independentCounts, ratio, twoClassConfig, type Counts, type World } from './model';
import {
  CAM_3D,
  CAM_TOP,
  FRONT,
  SQ,
  boundaryActor,
  floorActor,
  floorRect,
  hardwareSlots,
  p3,
  pct,
  sesji,
  sessionBlocks,
  squareAxes,
  squareLabels,
  xAt,
} from './scene';

export type Record4 = '3d' | 'kwadrat' | 'tabela' | 'drzewo';

export interface SandboxState {
  weakShare: number;
  crashWeak: number;
  crashStrong: number;
  record: Record4;
  world: World;
}

const RECORDS: Array<{ value: Record4; label: string }> = [
  { value: '3d', label: 'klocki w przestrzeni' },
  { value: 'kwadrat', label: 'kwadrat jednostkowy' },
  { value: 'tabela', label: 'tabela 2×2' },
  { value: 'drzewo', label: 'drzewo' },
];

export const SANDBOX_PARAMS: ParamDef[] = [
  { id: 'slaby', label: 'Udział słabego sprzętu', kind: 'slider', default: HARDWARE_SHARES_TWO[0], min: SHARE_SLIDER.min, max: SHARE_SLIDER.max, step: SHARE_SLIDER.step, format: (v) => pct(v) },
  { id: 'awariaSlaby', label: 'Szansa awarii na słabym sprzęcie', kind: 'slider', default: CRASH_CHANCE[0], min: 0, max: 1, step: CHANCE_STEP, format: (v) => pct(v) },
  { id: 'awariaMocny', label: 'Szansa awarii na mocnym sprzęcie', kind: 'slider', default: CRASH_CHANCE[2], min: 0, max: 1, step: CHANCE_STEP, format: (v) => pct(v) },
  { id: 'zapis', label: 'Zapis', kind: 'choice', default: '3d', options: RECORDS },
];

const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

// ───────────────────────────── cztery zapisy ─────────────────────────────

function labels3d(c: Counts): LabelItem[] {
  const u = c.weak / c.n;
  const xW = xAt(u / 2);
  const xS = xAt(u + (1 - u) / 2);
  return [
    { key: 'swiat', pos: [SQ.x0, 0.02, SQ.z0 - 0.45], text: `cały świat: ${sesji(c.n)}`, style: 'title', anchor: 'left', tags: ['wszystkie'] },
    { key: 'tytul-slaby', pos: [xW, 0.02, FRONT + 0.55], text: `słaby: ${sesji(c.weak)}`, style: 'title', anchor: 'top', tags: ['slaby'] },
    { key: 'tytul-mocny', pos: [xS, 0.02, FRONT + 0.55], text: `mocny: ${sesji(c.strong)}`, style: 'title', anchor: 'top', tags: ['mocny'] },
    { key: 'awarie-slaby', pos: [xW, 0.02, FRONT + 1.75], text: `z awarią: ${fmtInt(c.crashWeak)}`, style: 'value', color: 'orange', anchor: 'top', tags: ['awaria-slaby'] },
    { key: 'awarie-mocny', pos: [xS, 0.02, FRONT + 1.75], text: `z awarią: ${fmtInt(c.crashStrong)}`, style: 'value', color: 'orange', anchor: 'top', tags: ['awaria-mocny'] },
  ];
}

function table(c: Counts): OverlaySpec {
  return {
    kind: 'table',
    id: 'tabela',
    title: 'Te same liczby jako tabela 2×2 (liczby sesji)',
    columns: ['awaria', 'bez awarii', 'razem'],
    rows: [
      {
        header: 'słaby sprzęt',
        cells: [
          { text: fmtInt(c.crashWeak), tag: 'awaria-slaby' },
          { text: fmtInt(c.weak - c.crashWeak), tag: 'bez-awarii-slaby' },
          { text: fmtInt(c.weak), tag: 'slaby', strong: true },
        ],
      },
      {
        header: 'mocny sprzęt',
        cells: [
          { text: fmtInt(c.crashStrong), tag: 'awaria-mocny' },
          { text: fmtInt(c.strong - c.crashStrong), tag: 'bez-awarii-mocny' },
          { text: fmtInt(c.strong), tag: 'mocny', strong: true },
        ],
      },
      {
        header: 'razem',
        cells: [
          { text: fmtInt(c.crash), tag: 'awaria', strong: true },
          { text: fmtInt(c.n - c.crash), tag: 'bez-awarii', strong: true },
          { text: fmtInt(c.n), tag: 'wszystkie', strong: true },
        ],
      },
    ],
    placement: 'full',
  };
}

/** Gałąź drzewa: „× 0,27” — szansa warunkowa; przy pustej grupie kreska. */
const edge = (part: number, whole: number): string => (whole > 0 ? `× ${p3(part / whole)}` : '× —');

function tree(c: Counts): OverlaySpec {
  return {
    kind: 'tree',
    id: 'drzewo',
    title: 'Te same liczby jako drzewo: na gałęziach szanse warunkowe, w węzłach liczby sesji',
    root: {
      label: 'wszystkie sesje',
      value: fmtInt(c.n),
      tag: 'wszystkie',
      children: [
        {
          label: 'słaby sprzęt',
          value: fmtInt(c.weak),
          edge: edge(c.weak, c.n),
          tag: 'slaby',
          color: 'neutral',
          children: [
            { label: 'awaria', value: fmtInt(c.crashWeak), edge: edge(c.crashWeak, c.weak), tag: 'awaria-slaby', color: 'orange' },
            { label: 'bez awarii', value: fmtInt(c.weak - c.crashWeak), edge: edge(c.weak - c.crashWeak, c.weak), tag: 'bez-awarii-slaby', color: 'blue' },
          ],
        },
        {
          label: 'mocny sprzęt',
          value: fmtInt(c.strong),
          edge: edge(c.strong, c.n),
          tag: 'mocny',
          color: 'neutral',
          children: [
            { label: 'awaria', value: fmtInt(c.crashStrong), edge: edge(c.crashStrong, c.strong), tag: 'awaria-mocny', color: 'orange' },
            { label: 'bez awarii', value: fmtInt(c.strong - c.crashStrong), edge: edge(c.strong - c.crashStrong, c.strong), tag: 'bez-awarii-mocny', color: 'blue' },
          ],
        },
      ],
    },
    placement: 'full',
  };
}

function squareActors(s: SandboxState, c: Counts): ActorSpec[] {
  const u = c.weak / c.n;
  return [
    floorActor(),
    floorRect('pole-slaby', 0, u, 0, ratio(c.crashWeak, c.weak), 'orange', 0.42, ['awaria-slaby'], true),
    floorRect('pole-mocny', u, 1, 0, ratio(c.crashStrong, c.strong), 'orange', 0.42, ['awaria-mocny'], true),
    boundaryActor(u),
    ...squareAxes(u),
    { kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(s.world, hardwareSlots(s.world, true), { paint: 'crash', flat: 1 }) },
    { kind: 'labels', id: 'podpisy', items: squareLabels(c) },
  ];
}

export const sandbox: Demo<SandboxState> = {
  params: SANDBOX_PARAMS,
  intro:
    'Ty ustawiasz świat: ile jest słabego sprzętu i jak często psuje się każda grupa. Przełącznik „Zapis” pokazuje te same liczby na cztery sposoby: klocki w przestrzeni, [[kwadrat jednostkowy]], [[tabela 2×2|tabelę 2×2]] (contingency table) i [[drzewo prawdopodobieństwa|drzewo]] (probability tree). Sprawdź trzy rzeczy: kiedy większość awarii trafia na sprzęt, który psuje się rzadziej; jak na kwadracie wygląda niezależność; i że w tabeli, drzewie i na kwadracie stoją dokładnie te same liczby.',
  init(env) {
    const weakShare = num(env.params.slaby, HARDWARE_SHARES_TWO[0]);
    const crashWeak = num(env.params.awariaSlaby, CRASH_CHANCE[0]);
    const crashStrong = num(env.params.awariaMocny, CRASH_CHANCE[2]);
    const r = env.params.zapis;
    const record: Record4 = r === 'kwadrat' || r === 'tabela' || r === 'drzewo' ? r : '3d';
    return { weakShare, crashWeak, crashStrong, record, world: drawWorld(env, twoClassConfig(weakShare, crashWeak, crashStrong)) };
  },
  view(s): SceneSpec {
    const c = countsOf(s.world);
    const u = c.weak / c.n;
    switch (s.record) {
      case '3d':
        return {
          camera: CAM_3D,
          actors: [
            floorActor(),
            boundaryActor(u),
            { kind: 'blocks', id: 'sesje', shape: 'box', items: sessionBlocks(s.world, hardwareSlots(s.world, true), { paint: 'crash', flat: 0 }) },
            { kind: 'labels', id: 'podpisy', items: labels3d(c) },
          ],
          caption: `${fmtInt(c.n)} sesji. Pomarańczowe, wyższe klocki: sesje z awarią, z przodu swojego pasa. Obróć scenę myszą albo przełącz zapis.`,
        };
      case 'kwadrat':
        return {
          camera: CAM_TOP,
          actors: squareActors(s, c),
          caption: 'Kwadrat jednostkowy: szerokość pasa = udział grupy, wysokość pomarańczowej części pasa = szansa awarii w grupie, pole pomarańczowego prostokąta = szansa „awaria i ta grupa”.',
        };
      case 'tabela':
        return {
          camera: CAM_TOP,
          actors: squareActors(s, c),
          overlays: [table(c)],
          caption: 'Tabela 2×2: w każdej komórce liczba sesji z danym sprzętem i wynikiem. Szansa warunkowa to komórka podzielona przez sumę wiersza albo kolumny — zależnie od warunku.',
        };
      case 'drzewo':
        return {
          camera: CAM_TOP,
          actors: squareActors(s, c),
          overlays: [tree(c)],
          caption: 'Drzewo: najpierw podział według sprzętu, potem według awarii. Mnożenie liczb na gałęziach od korzenia do liścia daje szansę „i” — pole prostokąta na kwadracie.',
        };
    }
  },
  readouts(s): Readout[] {
    const c = countsOf(s.world);
    const out: Readout[] = [
      { label: 'sesje z awarią: na słabym / na mocnym / razem', text: `${fmtInt(c.crashWeak)} / ${fmtInt(c.crashStrong)} / ${fmtInt(c.crash)}`, tag: 'awaria' },
    ];
    if (c.crash > 0) {
      const share = c.crashStrong / c.crash;
      out.push({ label: 'jaka część awarii jest na mocnym sprzęcie', text: pct(share), value: share, tag: 'awaria-mocny', strong: true });
    } else {
      out.push({ label: 'jaka część awarii jest na mocnym sprzęcie', text: 'awarii nie ma — nie ma czego dzielić' });
    }
    const rW = c.crashWeak / c.weak;
    const rS = c.crashStrong / c.strong;
    if (c.crashStrong > 0) {
      out.push({ label: 'stosunek szans awarii: słaby / mocny', text: fmtNum(rW / rS, 2), value: rW / rS, strong: true });
    } else {
      out.push({ label: 'stosunek szans awarii: słaby / mocny', text: 'na mocnym sprzęcie nie ma awarii — ilorazu nie da się policzyć' });
    }
    out.push({
      label: 'czy awaria i sprzęt są niezależne',
      text: independentCounts(c) ? 'tak: ten sam ułamek awarii w obu grupach' : 'nie: ułamek awarii zależy od sprzętu',
    });
    return out;
  },
  formulas(s): LiveFormula[] {
    const c = countsOf(s.world);
    const cnt = (label: string, value: number, tag: string) => ({ label, value, text: fmtInt(value), tag });
    const shr = (label: string, value: number, tag?: string) => ({ label, value, text: p3(value), ...(tag ? { tag } : {}) });
    const out: LiveFormula[] = [
      { result: shr('szansa awarii pod warunkiem słabego sprzętu', c.crashWeak / c.weak, 'awaria-slaby'), expr: [cnt('sesje (awaria i słaby)', c.crashWeak, 'awaria-slaby'), '/', cnt('sesje na słabym sprzęcie', c.weak, 'slaby')] },
      { result: shr('szansa awarii pod warunkiem mocnego sprzętu', c.crashStrong / c.strong, 'awaria-mocny'), expr: [cnt('sesje (awaria i mocny)', c.crashStrong, 'awaria-mocny'), '/', cnt('sesje na mocnym sprzęcie', c.strong, 'mocny')] },
    ];
    if (c.crash > 0) {
      out.push({
        result: shr('szansa mocnego sprzętu pod warunkiem awarii', c.crashStrong / c.crash, 'awaria-mocny'),
        expr: [cnt('sesje (awaria i mocny)', c.crashStrong, 'awaria-mocny'), '/', cnt('sesje z awarią', c.crash, 'awaria')],
        note: 'Ten sam licznik co we wzorze wyżej, inny mianownik.',
      });
    }
    // iloczyn dwóch pokazanych liczb: szansa awarii ma najwyżej 3 miejsca, udział słabego 1 — iloczyn najwyżej 4
    const pA = c.crash / c.n;
    const pB = c.weak / c.n;
    out.push({
      result: { label: 'szansa (awaria i słaby), gdyby były niezależne', value: pA * pB, text: fmtNum(pA * pB, 4), tag: 'awaria-slaby' },
      expr: [shr('szansa awarii', pA, 'awaria'), '×', shr('szansa słabego sprzętu', pB, 'slaby')],
      note: `W danych: ${fmtInt(c.crashWeak)} / ${fmtInt(c.n)} = ${p3(c.crashWeak / c.n)}. ${independentCounts(c) ? 'Te same liczby — awaria i sprzęt są niezależne.' : 'Inne liczby — awaria zależy od sprzętu, więc mnożenie nie działa.'}`,
    });
    return out;
  },
};
