/**
 * Lekcja 2.2 — pułapki, każda z pokazem na siatce wyników (scena płaska):
 *   1. strefy zamiast punktów — pary stref nie są jednakowo prawdopodobne (5 / 25 zamiast 8 / 36),
 *   2. kolejność się nie liczy — 21 par bez kolejności to nie 21 równych wyników,
 *   3. punkt zajęty zmienia świat — znika przekątna, 2 / 30 zamiast 8 / 36.
 */
import { fmtFixed, fmtFraction, fmtInt, fmtList } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { BlockItem, Demo, LabelItem, LiveFormula, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  DIAG,
  HOL,
  HOL_N,
  N,
  OCC_SAME,
  POINTS,
  P_SAME,
  SAME,
  SIM_PAIRS,
  SIM_SD,
  SPACE,
  START_ZONES,
  STREAM_TRAP,
  drawSpawnPairs,
  tallyPairs,
  zoneName,
  zonePairBlocks,
} from './model';
import { blocksActor, bottomLabel, cellItem, cellKey, eventColor, eventTag, gridGeo, pointHeaders, titleLabel, zoneHeaders, zonePairLabels, type Mode } from './scene';

const AREA = SCENE_AREA.pulapki;
const GEO_Z = gridGeo(POINTS, AREA, { zoneGaps: true });
const GEO = gridGeo(POINTS, AREA);
const H = zoneName(HOL);
const Z2 = START_ZONES[1];
const ZONE_N = START_ZONES.length;
const GRID_TITLE = 'wiersz: punkt startowy A · kolumna: punkt startowy B';
const ALL: Array<[number, number]> = [];
for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) ALL.push([a, b]);
const sameColor = (a: number, b: number) => eventColor('ta-sama', POINTS, a, b);
const sameTag = (a: number, b: number) => eventTag('ta-sama', POINTS, a, b);

function flat(geo: typeof GEO, items: BlockItem[], labels: LabelItem[], caption: string): SceneSpec {
  return { camera: geo.cam, actors: [blocksActor('wyniki', items), { kind: 'labels', id: 'podpisy', items: labels }], caption };
}

const ratioFormula = (label: string, m: number, mLabel: string, a: number, aLabel: string, tag = 'pasuje'): LiveFormula => ({
  result: { label, value: m / a, text: fmtFixed(m / a, 3), tag },
  expr: [{ label: mLabel, value: m, text: fmtInt(m), tag }, '/', { label: aLabel, value: a, text: fmtInt(a), tag: 'wynik' }],
});

// ───────────────────────────── 1. strefy zamiast punktów ─────────────────────────────

interface ZonesState {
  mode: Mode;
  sim: Uint8Array;
}

const zonesDemo: Demo<ZonesState> = {
  params: [
    {
      id: 'widok',
      label: 'Licz',
      kind: 'choice',
      default: 'punkty',
      options: [
        { value: 'punkty', label: 'po punktach' },
        { value: 'strefy', label: 'po strefach' },
      ],
    },
  ],
  intro: `Ta sama siatka ${fmtInt(N)} × ${fmtInt(N)} widziana na dwa sposoby. Po strefach klocki jednej pary stref stykają się w prostokąt — liczba w środku mówi, ile ma klocków. Obok rachunków częstość z ${fmtInt(SIM_PAIRS)} wylosowanych par.`,
  init(env) {
    return { mode: env.params.widok === 'strefy' ? 'strefy' : 'punkty', sim: drawSpawnPairs(env, STREAM_TRAP, SIM_PAIRS) };
  },
  view(s) {
    const items = ALL.map(([a, b]) => cellItem(GEO_Z, POINTS, a, b, s.mode, { color: sameColor(a, b), tags: [sameTag(a, b), `para-${POINTS[a].zone}-${POINTS[b].zone}`] }));
    if (s.mode === 'strefy') {
      return flat(
        GEO_Z,
        items,
        [titleLabel(GEO_Z, 'wiersz: strefa A · kolumna: strefa B'), ...zoneHeaders(GEO_Z, POINTS), ...zonePairLabels(GEO_Z, POINTS), bottomLabel(GEO_Z, `po strefach: ${fmtInt(ZONE_N)} / ${fmtInt(ZONE_N * ZONE_N)} = ${fmtFixed(1 / ZONE_N, 3)}`)],
        'Pomarańczowe prostokąty: ta sama strefa. Liczba w prostokącie to jego klocki — pola są różne.',
      );
    }
    return flat(GEO_Z, items, [titleLabel(GEO_Z, GRID_TITLE), ...pointHeaders(GEO_Z, POINTS), bottomLabel(GEO_Z, `po punktach: ${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} = ${fmtFixed(P_SAME, 3)}`)], 'Pomarańczowe klocki: oba awatary w tej samej strefie.');
  },
  readouts(s): Readout[] {
    const t = tallyPairs(s.sim, POINTS, 'ta-sama');
    return [
      { label: 'po strefach (pary stref jak równe wyniki)', text: fmtFixed(1 / ZONE_N, 3), value: 1 / ZONE_N },
      { label: 'po punktach (pary punktów)', text: fmtFixed(P_SAME, 3), value: P_SAME, tag: 'pasuje', strong: true },
      { label: `częstość z ${fmtInt(SIM_PAIRS)} losowań`, text: fmtFixed(t.match / t.all, 3), value: t.match / t.all },
    ];
  },
  formulas(s): LiveFormula[] {
    const t = tallyPairs(s.sim, POINTS, 'ta-sama');
    return [
      ratioFormula('szansa liczona po strefach', ZONE_N, 'pary stref na przekątnej', ZONE_N * ZONE_N, 'wszystkie pary stref'),
      ratioFormula('szansa liczona po punktach', SAME.match, 'pasujące wyniki', SAME.all, 'wszystkie wyniki'),
      ratioFormula('częstość z losowania', t.match, 'pary w tej samej strefie', t.all, 'wylosowane pary'),
    ];
  },
};

// ───────────────────────────── 2. kolejność się nie liczy ─────────────────────────────

interface OrderState {
  unordered: boolean;
}

/** Pola bez kolejności: przekątna i pola pod nią. Pasujące: przekątna i pary różnych punktów tej samej strefy. */
const FIELDS = (N * (N + 1)) / 2;
const OFF_MATCH = (SAME.match - DIAG) / 2;
const FIELD_MATCH = DIAG + OFF_MATCH;
/** Na ile sposobów zdarza się pole: ten sam punkt — jeden, dwa różne punkty — dwa (A tu, B tam albo odwrotnie). */
const WAY_SAME = 1;
const WAY_DIFF = 2;
const TWICE = `× ${fmtInt(WAY_DIFF)}`;

const orderDemo: Demo<OrderState> = {
  params: [{ id: 'bez', label: 'Pary bez kolejności', kind: 'toggle', default: false }],
  intro: `Po włączeniu przełącznika siatka składa się wzdłuż przekątnej: klocek (B, A) ląduje na klocku (A, B). Zostaje ${fmtInt(FIELDS)} pól. Pole z podpisem „${TWICE}” zbiera dwa klocki, pole na przekątnej — jeden.`,
  init(env) {
    return { unordered: env.params.bez === true };
  },
  view(s) {
    const items = ALL.map(([a, b]) => {
      const upper = b > a;
      return cellItem(GEO, POINTS, a, b, 'punkty', {
        color: sameColor(a, b),
        tags: [sameTag(a, b), a === b ? 'przekatna' : 'poza-przekatna'],
        ...(s.unordered && upper ? { pos: GEO.cell(b, a, 'punkty'), opacity: 0 } : {}),
      });
    });
    const twice: LabelItem[] = s.unordered
      ? ALL.filter(([a, b]) => b < a).map(([a, b]) => {
          const [x, y] = GEO.cell(a, b, 'punkty');
          return { key: `x2-${cellKey(a, b)}`, pos: [x, y, 0.4], text: TWICE, style: 'muted', tags: ['poza-przekatna'] };
        })
      : [];
    const bottom = s.unordered
      ? bottomLabel(GEO, `pola bez kolejności: ${fmtInt(FIELD_MATCH)} / ${fmtInt(FIELDS)} = ${fmtFixed(FIELD_MATCH / FIELDS, 3)}`)
      : bottomLabel(GEO, `pary uporządkowane: ${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} = ${fmtFixed(P_SAME, 3)}`);
    return flat(GEO, items, [titleLabel(GEO, GRID_TITLE), ...pointHeaders(GEO, POINTS), ...twice, bottom], s.unordered ? `Siatka złożona wzdłuż przekątnej. Pole „${TWICE}” to dwa klocki: (A, B) i (B, A).` : 'Pełna siatka par uporządkowanych: każdy klocek to jeden wynik.');
  },
  readouts(s): Readout[] {
    return [
      { label: 'pola bez kolejności jak równe wyniki', text: `${fmtInt(FIELD_MATCH)} / ${fmtInt(FIELDS)} ≈ ${fmtFixed(FIELD_MATCH / FIELDS, 3)}`, strong: s.unordered },
      { label: 'pary uporządkowane', text: `${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} ≈ ${fmtFixed(P_SAME, 3)}`, tag: 'pasuje', strong: !s.unordered },
    ];
  },
  formulas(): LiveFormula[] {
    return [
      ratioFormula('szansa z pól bez kolejności (błędnie)', FIELD_MATCH, 'pasujące pola', FIELDS, 'wszystkie pola'),
      {
        result: { label: 'szansa z wagami pól', value: P_SAME, text: fmtFixed(P_SAME, 3), tag: 'pasuje' },
        expr: [
          '(',
          { label: 'pasujące pola na przekątnej', value: DIAG, text: fmtInt(DIAG), tag: 'przekatna' },
          '×',
          { label: 'jeden sposób', value: WAY_SAME, text: fmtInt(WAY_SAME) },
          '+',
          { label: 'pasujące pola poza przekątną', value: OFF_MATCH, text: fmtInt(OFF_MATCH), tag: 'poza-przekatna' },
          '×',
          { label: 'dwa sposoby', value: WAY_DIFF, text: fmtInt(WAY_DIFF) },
          ')',
          '/',
          { label: 'wszystkie wyniki', value: SPACE.all, text: fmtInt(SPACE.all), tag: 'wynik' },
        ],
        note: 'Para dwóch różnych punktów zdarza się na dwa sposoby (A tu, B tam albo odwrotnie), para tego samego punktu — na jeden.',
      },
    ];
  },
};

// ───────────────────────────── 3. punkt zajęty ─────────────────────────────

interface OccState {
  occupied: boolean;
}

const occDemo: Demo<OccState> = {
  params: [{ id: 'zajety', label: 'Drugi awatar nie może zająć punktu pierwszego', kind: 'toggle', default: false }],
  intro: `Włącz zajętość: klocki przekątnej (ten sam punkt) znikają. Zostaje ${fmtInt(OCC_SAME.all)} wyników, nadal jednakowo prawdopodobnych.`,
  init(env) {
    return { occupied: env.params.zajety === true };
  },
  view(s) {
    const items = ALL.map(([a, b]) => cellItem(GEO, POINTS, a, b, 'punkty', { color: sameColor(a, b), tags: [sameTag(a, b), ...(a === b ? ['przekatna'] : [])], ...(s.occupied && a === b ? { size: GEO.pitch * 0.05, opacity: 0 } : {}) }));
    const c = s.occupied ? OCC_SAME : SAME;
    return flat(GEO, items, [titleLabel(GEO, GRID_TITLE), ...pointHeaders(GEO, POINTS), bottomLabel(GEO, `ta sama strefa: ${fmtInt(c.match)} / ${fmtInt(c.all)} = ${fmtFixed(c.match / c.all, 3)}`)], s.occupied ? 'Przekątna zniknęła. Pomarańczowe zostały tylko pary różnych punktów tej samej strefy.' : 'Pełna siatka: pomarańczowe — ta sama strefa.');
  },
  readouts(s): Readout[] {
    const c = s.occupied ? OCC_SAME : SAME;
    return [
      { label: 'liczba wszystkich wyników', text: fmtInt(c.all), value: c.all, tag: 'wynik' },
      { label: 'pasujące wyniki', text: fmtInt(c.match), value: c.match, tag: 'pasuje' },
      { label: 'szansa tej samej strefy', text: fmtFixed(c.match / c.all, 3), value: c.match / c.all, strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const c = s.occupied ? OCC_SAME : SAME;
    const out: LiveFormula[] = [ratioFormula('szansa tej samej strefy', c.match, 'pasujące wyniki', c.all, 'wszystkie wyniki')];
    if (s.occupied) {
      out.push({
        result: { label: 'wszystkie wyniki', value: OCC_SAME.all, text: fmtInt(OCC_SAME.all), tag: 'wynik' },
        expr: [{ label: 'punkty awatara A', value: N, text: fmtInt(N) }, '×', { label: 'wolne punkty dla B', value: N - 1, text: fmtInt(N - 1) }],
      });
    }
    return out;
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const HOLxHOL = zonePairBlocks(POINTS, HOL, HOL);
const HOLxZ2 = zonePairBlocks(POINTS, HOL, Z2);
const Z2xZ2 = zonePairBlocks(POINTS, Z2, Z2);
const HOL_LABELS = fmtList(POINTS.filter((p) => p.zone === HOL).map((p) => p.label));
const EX = POINTS[0].label;
const EX2 = POINTS[POINTS.findIndex((p) => p.zone === Z2)].label;

export const traps: Trap[] = [
  {
    id: 'strefy',
    title: 'Strefy zamiast punktów',
    claim: `„Stref ze startami jest ${fmtInt(ZONE_N)}, więc szansa, że oba awatary trafią do tej samej, to ${fmtFraction(1, ZONE_N)}.”`,
    body: `${fmtInt(ZONE_N)} stref to ${fmtInt(ZONE_N)} możliwych odpowiedzi na pytanie „gdzie jest A”, ale nie ${fmtInt(ZONE_N)} równie możliwych. W strefie ${H} są ${fmtInt(HOL_N)} punkty, więc A trafia tam z szansą ${fmtFraction(HOL_N, N)}, a do strefy ${zoneName(Z2)} — z szansą ${fmtFraction(1, N)}. Pary stref dziedziczą tę nierówność: ${H} × ${H} to ${fmtInt(HOLxHOL)} z ${fmtInt(SPACE.all)} wyników, ${H} × ${zoneName(Z2)} — ${fmtInt(HOLxZ2)}, ${zoneName(Z2)} × ${zoneName(Z2)} — ${fmtInt(Z2xZ2)}.\n\nWzór „pasujące / wszystkie” wolno stosować tylko do wyników jednakowo prawdopodobnych. Tu są nimi pary punktów: ${fmtInt(SAME.match)} / ${fmtInt(SAME.all)} ≈ ${fmtFixed(P_SAME, 3)}, a nie ${fmtInt(ZONE_N)} / ${fmtInt(ZONE_N * ZONE_N)} = ${fmtFixed(1 / ZONE_N, 3)}.`,
    watch: `Przełącz na „po strefach” i porównaj pola prostokątów na przekątnej. Potem spójrz na częstość z ${fmtInt(SIM_PAIRS)} losowań: jej typowy rozrzut to ±${fmtFixed(SIM_SD / SIM_PAIRS, 3)}, więc zwykle leży przy ${fmtFixed(P_SAME, 3)}, daleko od ${fmtFixed(1 / ZONE_N, 3)}.`,
    demo: zonesDemo,
    fix: { lessonId: '3.7', text: 'Rozkład wielomianowy: kategorie o różnych szansach' },
  },
  {
    id: 'kolejnosc',
    title: 'Kolejność się nie liczy',
    claim: `„Para (${EX}, ${EX2}) to to samo co (${EX2}, ${EX}), więc par jest ${fmtInt(FIELDS)}, a pasujących ${fmtInt(FIELD_MATCH)} — szansa ${fmtFraction(FIELD_MATCH, FIELDS)}.”`,
    body: `Pary bez kolejności nie są jednakowo prawdopodobne. Para dwóch różnych punktów zdarza się na dwa sposoby: A w pierwszym, B w drugim albo odwrotnie. Para tego samego punktu — tylko na jeden. Kto liczy ${fmtInt(FIELDS)} pól jak równe wyniki, daje polom przekątnej tę samą wagę co pozostałym, choć zdarzają się dwa razy rzadziej.\n\nPoprawnie: (${fmtInt(DIAG)} × ${fmtInt(WAY_SAME)} + ${fmtInt(OFF_MATCH)} × ${fmtInt(WAY_DIFF)}) / ${fmtInt(SPACE.all)} = ${fmtFraction(SAME.match, SAME.all)} ≈ ${fmtFixed(P_SAME, 3)}. Prościej od razu liczyć pary uporządkowane na pełnej siatce: tam każdy klocek waży tyle samo.`,
    watch: `Włącz „pary bez kolejności”: siatka składa się wzdłuż przekątnej. Porównaj, ile klocków zbiera pole z podpisem „${TWICE}”, a ile pole na przekątnej, i zestaw oba odczyty.`,
    demo: orderDemo,
    fix: { lessonId: '2.8', text: 'Liczenie możliwości: z kolejnością i bez' },
  },
  {
    id: 'zajety',
    title: 'Punkt zajęty zmienia świat',
    claim: `„Serwer nie wpuszcza dwóch awatarów w ten sam punkt, ale to nic nie zmienia — dalej ${fmtFraction(SAME.match, SAME.all)}.”`,
    body: `Zmienia, bo zmienia się przestrzeń wyników. Znika przekątna: zostaje ${fmtInt(N)} × ${fmtInt(N - 1)} = ${fmtInt(OCC_SAME.all)} wyników (B wybiera z wolnych punktów), nadal jednakowo prawdopodobnych. Z ${fmtInt(SAME.match)} pasujących zostają tylko pary różnych punktów strefy ${H}: (${HOL_LABELS}) w obu kolejnościach, razem ${fmtInt(OCC_SAME.match)}.\n\nSzansa spada z ${fmtFixed(P_SAME, 3)} do ${fmtFraction(OCC_SAME.match, OCC_SAME.all)} ≈ ${fmtFixed(OCC_SAME.match / OCC_SAME.all, 3)}. Każda reguła serwera, która zabrania jakichś par, zmienia listę wyników — trzeba ją wypisać od nowa.`,
    watch: 'Włącz zajętość i patrz, jak znika przekątna. Porównaj liczbę wyników i liczbę pasujących przed i po.',
    demo: occDemo,
    fix: { lessonId: '3.4', text: 'Losowanie bez zwracania z małej puli' },
  },
];
