/**
 * Pułapki 12.3: bootstrap po próbkach (zła jednostka) i „wszystko nad progiem mapy ostrożnej jest pewne”.
 * Pokazy płaskie (ortho), ten sam świat co w krokach (ziarno, strumienie).
 */
import { fmtCount, fmtInt, verbFor } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec, Trap } from '../../engine/types';
import { CELLS, INTERVAL_S, N_SESSIONS, SAMPLES, TYPICAL, countAbove, mapStats, spotCells, type MapStats, type Spot } from './model';
import { chartScene, pct2, range2, spotChart, type ChartItem } from './scene';

// ───────────────────────────── 1. bootstrap po próbkach ─────────────────────────────

interface UnitState {
  bySamples: boolean;
  st: MapStats;
  spots: Record<Spot, number>;
}

const unitDemo: Demo<UnitState> = {
  params: [{ id: 'probki', label: 'Losuj próbki zamiast sesji', kind: 'toggle', default: false }],
  init: (env: Env): UnitState => {
    const bySamples = env.params.probki === true, st = mapStats(env.seed, {}, undefined, bySamples ? 'probki' : 'sesje');
    return { bySamples, st, spots: spotCells(st.value) };
  },
  view: (d: UnitState): SceneSpec =>
    spotChart(d.st, d.spots, d.bySamples ? `Bootstrap po ${fmtInt(N_SESSIONS * SAMPLES)} próbkach: rękawy się kurczą, dane te same.` : `Bootstrap po ${fmtInt(N_SESSIONS)} sesjach: rękawy B i D sięgają pod typową komórkę.`),
  readouts: (d: UnitState): Readout[] => [
    { label: 'przedział D', text: range2(d.st.lower[d.spots.D], d.st.upper[d.spots.D]), tag: 'niepewnosc' },
    { label: 'dolna granica D', text: pct2(d.st.lower[d.spots.D]), value: d.st.lower[d.spots.D], strong: true },
    { label: 'przedział B', text: range2(d.st.lower[d.spots.B], d.st.upper[d.spots.B]), tag: 'niepewnosc' },
    { label: 'typowa komórka', text: pct2(TYPICAL), value: TYPICAL, tag: 'prog' },
  ],
};

// ───────────────────────────── 2. 84 komórki naraz ─────────────────────────────

interface ManyState {
  noHot: boolean;
  lower: number[];
  above: number;
  /** Ile światów bez gorących miejsc już sprawdzono (akcja) i w ilu mapa ostrożna miała komórkę nad typową. */
  checked: number;
  falseWorlds: number;
}

/** Liczba światów bez gorących miejsc w odczycie i liczba powtórzeń bootstrapu w każdym (lżej niż w krokach). */
export const WORLDS = 20;
export const WORLD_RESAMPLES = 500;
/** Czy k-ty dodatkowy świat bez gorących miejsc ma na mapie ostrożnej komórkę nad typową. */
const falseWorld = (seed: number, k: number): boolean => countAbove(mapStats(seed * 1000 + k, { hot: false }, WORLD_RESAMPLES).lower, TYPICAL) > 0;

const manyDemo: Demo<ManyState> = {
  params: [{ id: 'bezGoracych', label: 'Świat bez gorących miejsc', kind: 'toggle', default: true }],
  init: (env: Env): ManyState => {
    const noHot = env.params.bezGoracych !== false, st = mapStats(env.seed, noHot ? { hot: false } : {});
    return { noHot, lower: st.lower, above: countAbove(st.lower, TYPICAL), checked: 0, falseWorlds: 0 };
  },
  view: (d: ManyState): SceneSpec => {
    const items: ChartItem[] = d.lower.map((v, c) => ({ key: `c${c}`, value: Math.max(0, v), color: v > TYPICAL ? 'accent' : 'blue' }));
    const top = Math.max(3, Math.ceil((Math.max(...d.lower) * 100) / 3) * 3);
    return chartScene(items, {
      top,
      title: 'dolna granica [%]',
      caption: `Każdy słupek to dolna granica jednej z ${fmtInt(CELLS)} komórek. ${d.noHot ? 'Same sesje tła: żadne miejsce nie jest naprawdę gorące.' : 'Świat z lekcji.'}`,
      lines: [{ value: TYPICAL, text: `typowa ${pct2(TYPICAL)}`, dashed: true }],
    });
  },
  readouts: (d: ManyState): Readout[] => [
    { label: 'komórek z dolną granicą nad typową', text: fmtInt(d.above), value: d.above, tag: 'prog', strong: true },
    { label: 'wszystkich komórek', text: fmtInt(CELLS), value: CELLS },
    ...(d.checked > 0 ? [{ label: 'sprawdzone światy bez gorących miejsc z fałszywą komórką', text: `${fmtInt(d.falseWorlds)} z ${fmtInt(d.checked)}`, tag: 'prog' }] : []),
  ],
  actions: [
    {
      id: 'swiaty',
      label: `Sprawdź ${fmtInt(WORLDS)} światów bez gorących miejsc`,
      *run(d: ManyState, env: Env): Generator<ManyState, ManyState, void> {
        let cur: ManyState = { ...d, checked: 0, falseWorlds: 0 };
        for (let k = 1; k <= WORLDS; k++) {
          cur = { ...cur, checked: k, falseWorlds: cur.falseWorlds + (falseWorld(env.seed, k) ? 1 : 0) };
          if (k < WORLDS) yield cur;
        }
        return cur;
      },
      progress: (d: ManyState): number => d.checked / WORLDS,
    },
  ],
};

export const traps: Trap[] = [
  {
    id: 'bootstrap-po-probkach',
    title: 'Bootstrap po próbkach',
    claim: '„Zrobiłem bootstrap po próbkach. D ma wąski przedział, więc jest pewne.”',
    body: `Kusi, bo bootstrap to bootstrap: losujemy ze zwracaniem i liczymy percentyle. Ale losując ${fmtInt(N_SESSIONS * SAMPLES)} próbek, udajemy ${fmtInt(N_SESSIONS * SAMPLES)} niezależnych graczy. Próbki jednej sesji stoją obok siebie, bo to ten sam gracz co ${fmtInt(INTERVAL_S)} s, więc niosą prawie tę samą informację. Prawdziwych niezależnych jednostek jest ${fmtInt(N_SESSIONS)}: tyle sesji, a każda od innego gracza. Losowanie próbek zwęża przedziały kilkakrotnie i dolna granica D zwykle wychodzi wyraźnie nad typową komórkę, choć D to przypadek w tle. To [[pseudoreplikacja]] (pseudoreplication) w przebraniu bootstrapu.`,
    watch: 'Przełącz „Losuj próbki zamiast sesji”. Rękawy D i B prawie znikają, a dane się nie zmieniły. Porównaj dolną granicę D z typową komórką.',
    demo: unitDemo,
    fix: { lessonId: '12.1', text: 'Jednostka analizy i pseudoreplikacja' },
  },
  {
    id: 'mapa-ostrozna-pewna',
    title: 'Każda komórka nad progiem jest pewna',
    claim: '„Wszystkie komórki nad typową komórką w mapie ostrożnej są pewne.”',
    body: `Kusi, bo dolna granica przedziału 95% chroni każdą komórkę. Ale chroni każdą z osobna. Na mapie ${verbFor(CELLS, 'jest', 'są', 'jest')} ${fmtCount(CELLS, 'komórka', 'komórki', 'komórek')} i każda to osobne sprawdzenie, jak osobny test z ok. 2,5% fałszywych alarmów (sprawdzamy tylko dolny brzeg przedziału 95%, a pod nim zostaje 2,5% map). Nawet gdy nic nie jest naprawdę gorące, co jakiś czas któraś komórka przekroczy granicę przypadkiem. To [[problem wielokrotnych porównań]] (multiple comparisons problem): im więcej komórek oglądamy naraz, tym pewniej któraś „zaświeci” sama z siebie.`,
    watch: `Domyślnie świat bez gorących miejsc, same sesje tła. Komórka z dolną granicą nad typową dostałaby wyróżniony słupek, choć nic tam nie ma. Nie w każdym świecie tak się dzieje. Naciśnij „Sprawdź ${fmtInt(WORLDS)} światów bez gorących miejsc”: odczyt policzy, w ilu z nich mapa ostrożna pokazała choć jedną fałszywą komórkę. Zmień ziarno (pole „Ziarno” pod sceną) i patrz, jak to się zmienia. Wyłącz przełącznik, żeby zobaczyć świat z lekcji.`,
    demo: manyDemo,
    fix: { lessonId: '8.H5', text: 'Poprawka na wiele miejsc naraz' },
  },
];


