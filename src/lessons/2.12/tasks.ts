/**
 * Lekcja 2.12 — pięć zadań ze specyfikacji: 1 liczbowe (Galeria), 2 liczbowe główne (ile punktów),
 * 3 predykcja (Hol, ze sceną), 4 wybór (generator „najpierw strefa”), 5 kolejność (Monte Carlo krok po kroku).
 * Klucze liczone ze stałych geometrii Stacji i z reguły „4 razy więcej punktów → błąd 2 razy mniejszy”.
 */
import { fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CameraSpec, Demo, LiveFormula, Readout, Task } from '../../engine/types';
import {
  ARENA,
  BOX,
  BOX_H,
  BOX_SIZE,
  BOX_VOL,
  BOXES,
  COVER,
  ERR1000_PP,
  FUNNEL_N,
  WORLDS,
  GALERIA,
  HEIGHT,
  HOL,
  NAMES,
  NEED_EXACT,
  NEED_ROUGH,
  S_TASK,
  TARAS,
  TARGET_ERR,
  TUNEL,
  VOL,
  ZONES_VOL,
  ZONE_COUNT,
  guessVerdict,
  mapShare,
  pointsInBox,
  volShare,
  zoneCounts,
  zonesOf,
  zonesShare,
} from './model';
import { CAM_3D, CAM_SIDE, floorActor, outlineActor, pointItems, pointsActor, ppText, punktow, share3, speakersActor, swiatow, zoneLabels, zonesActor, boxHeightLabel, type ViewKind } from './scene';

// ───────────────────────────── zadanie 1: Galeria ─────────────────────────────

const G = BOXES[GALERIA];
const G_DIMS = [G.max[0] - G.min[0], G.max[1] - G.min[1], G.max[2] - G.min[2]];
const Z1 = volShare(GALERIA);

// ───────────────────────────── zadanie 2: ile punktów ─────────────────────────────

/** Krotność, o jaką ma zmaleć błąd (2,6 / 1). */
const Z2_K = ERR1000_PP / (TARGET_ERR * 100);
/** Akceptowany przedział: od 95% dokładnego rachunku do 105% wyniku reguły, zaokrąglone do setek. */
const Z2_LO = Math.floor((0.95 * NEED_EXACT) / 100) * 100;
const Z2_HI = Math.ceil((1.05 * NEED_ROUGH) / 100) * 100;
const Z2_MID = (Z2_LO + Z2_HI) / 2;
/** Pomyłki: proporcjonalnie (bez kwadratu) i pierwiastek zamiast kwadratu. */
const Z2_PROP = FUNNEL_N[0] * Z2_K;
const Z2_SQRT = FUNNEL_N[0] * Math.sqrt(Z2_K);

// ───────────────────────────── zadanie 3: Hol (predykcja ze sceną) ─────────────────────────────

const Z3_N = 10_000;
const Z3_TOP: CameraSpec = { mode: 'persp', position: [0, 70, 0.05], target: [0, 0, 0], fov: 21, viewWidth: 23, orbit: false };

export interface Z3State {
  view: ViewKind;
  pts: Float64Array;
}

const z3Hits = (s: Z3State): number => zoneCounts(zonesOf(s.pts))[HOL];

const z3Demo: Demo<Z3State> = {
  params: [
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'top',
      options: [
        { value: 'top', label: 'z góry (mapa)' },
        { value: 'side', label: 'z boku' },
        { value: '3d', label: 'przestrzenny' },
      ],
    },
  ],
  intro: `Hol na pomarańczowo. Scena rzuca ${punktow(Z3_N)} w obrys i liczy, ile trafiło do Holu.`,
  init(env) {
    const v = env.params.widok;
    return { view: v === 'side' || v === '3d' ? v : 'top', pts: pointsInBox(Z3_N, BOX, env.rng(S_TASK)) };
  },
  view(s) {
    const zones = zonesOf(s.pts);
    const labels = [...zoneLabels(s.view, HOL, s.view === 'side' ? [HOL] : undefined), ...(s.view === 'side' ? [boxHeightLabel()] : [])];
    return {
      camera: s.view === 'top' ? Z3_TOP : s.view === 'side' ? CAM_SIDE : CAM_3D,
      actors: [
        floorActor(),
        outlineActor(),
        zonesActor(HOL),
        speakersActor(false),
        pointsActor(pointItems(s.pts, Z3_N, (i) => (zones[i] === HOL ? 'traf' : zones[i] < 0 ? 'poza' : 'inna'))),
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Pomarańczowe punkty trafiły do Holu, niebieskie do innych stref, szare w pustą przestrzeń.`,
    };
  },
  readouts(s): Readout[] {
    const k = z3Hits(s);
    return [
      { label: 'punkty w Holu', text: `${fmtInt(k)} z ${fmtInt(Z3_N)}`, tag: 'traf' },
      { label: 'częstość z punktów', text: fmtPct(k / Z3_N, 1), value: k / Z3_N, strong: true },
      { label: 'szansa z objętości', text: fmtPct(volShare(HOL), 1), value: volShare(HOL) },
    ];
  },
  formulas(): LiveFormula[] {
    return [
      {
        result: { label: 'szansa trafienia do Holu', value: volShare(HOL), text: fmtFixed(volShare(HOL), 3), tag: 'badana' },
        expr: [
          { label: 'objętość Holu', value: VOL[HOL], text: fmtInt(VOL[HOL]), tag: 'badana' },
          '/',
          { label: 'objętość obrysu', value: BOX_VOL, text: fmtInt(BOX_VOL) },
        ],
      },
      {
        result: { label: 'to samo z mapy i wysokości', value: volShare(HOL), text: fmtFixed(volShare(HOL), 3), tag: 'badana' },
        expr: [
          { label: 'udział na mapie', value: mapShare(HOL), text: fmtNum(mapShare(HOL), 3) },
          '×',
          { label: 'wysokość Holu', value: HEIGHT[HOL], text: fmtInt(HEIGHT[HOL]) },
          '/',
          { label: 'wysokość obrysu', value: BOX_H, text: fmtInt(BOX_H) },
        ],
      },
    ];
  },
};

// ───────────────────────────── zadanie 4: najpierw strefa ─────────────────────────────

/** Nadreprezentacja strefy przy generatorze „najpierw strefa” = (1/6) / udział w objętości stref. */
const over = (k: number): number => 1 / ZONE_COUNT / zonesShare(k);
const ONE_SIXTH = 1 / ZONE_COUNT;

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '2.12-z1',
    title: 'Sonda w Galerii',
    prompt: `Galeria ma ${fmtInt(G_DIMS[0])} × ${fmtInt(G_DIMS[1])} × ${fmtInt(G_DIMS[2])} m. Obrys Stacji to ${fmtInt(BOX_SIZE[0])} × ${fmtInt(BOX_SIZE[1])} × ${fmtInt(BOX_SIZE[2])} m. **Jaka jest szansa, że sonda postawiona w losowym miejscu obrysu trafi do Galerii?** Wpisz ułamek albo procent.`,
    answer: Z1,
    tolerance: 0.001,
    answerText: `${fmtNum(Z1, 3)} (czyli ${fmtPct(Z1, 1)})`,
    mistakes: [
      { value: mapShare(GALERIA), tolerance: 0.002, message: 'To udział Galerii na mapie z góry: pole podłogi przez pole obrysu. Sonda może wylądować na każdej wysokości, a Galeria nie sięga sufitu obrysu.' },
      { value: zonesShare(GALERIA), tolerance: 0.002, message: 'Podzieliłeś przez objętość samych stref. Sonda ląduje w całym obrysie, także w pustej przestrzeni między strefami.' },
    ],
    solution: [
      `objętość Galerii = ${fmtInt(G_DIMS[0])} × ${fmtInt(G_DIMS[1])} × ${fmtInt(G_DIMS[2])} = ${fmtInt(VOL[GALERIA])} m³`,
      `objętość obrysu = ${fmtInt(BOX_SIZE[0])} × ${fmtInt(BOX_SIZE[1])} × ${fmtInt(BOX_SIZE[2])} = ${fmtInt(BOX_VOL)} m³`,
      `szansa = objętość Galerii / objętość obrysu = ${fmtInt(VOL[GALERIA])} / ${fmtInt(BOX_VOL)} = ${fmtNum(Z1, 3)}`,
    ],
    hints: [
      'Szansa trafienia losowego punktu w strefę = objętość strefy / objętość całego obrysu.',
      `${fmtInt(G_DIMS[0])} × ${fmtInt(G_DIMS[1])} × ${fmtInt(G_DIMS[2])} = ${fmtInt(VOL[GALERIA])}, a ${fmtInt(BOX_SIZE[0])} × ${fmtInt(BOX_SIZE[1])} × ${fmtInt(BOX_SIZE[2])} = ${fmtInt(BOX_VOL)}.`,
      `szansa = ${fmtInt(VOL[GALERIA])} / ${fmtInt(BOX_VOL)} = ${fmtNum(Z1, 3)}, czyli ${fmtPct(Z1, 1)}.`,
    ],
    explanation: `Galeria zajmuje ${fmtNum(mapShare(GALERIA), 3)} mapy, ale ma ${fmtInt(HEIGHT[GALERIA])} m wysokości przy ${fmtInt(BOX_H)} m obrysu, więc dostaje tylko część tego udziału: ${fmtNum(mapShare(GALERIA), 3)} × ${fmtInt(HEIGHT[GALERIA])} / ${fmtInt(BOX_H)} = ${fmtNum(Z1, 3)}. Mianownikiem jest cały obrys (${fmtInt(BOX_VOL)} m³), a nie same strefy (${fmtInt(ZONES_VOL)} m³), bo sonda może wylądować także między strefami.`,
    samples: { correct: fmtNum(Z1, 3), wrong: fmtNum(mapShare(GALERIA), 3) },
  },
  {
    kind: 'liczbowe',
    id: '2.12-z2',
    title: 'Ile punktów na mniejszy błąd',
    prompt: `Szacujesz udział Areny rzucaniem punktów. Przy ${punktachText(FUNNEL_N[0])} wynik mieści się w ${fmtInt(COVER.k)} z ${fmtInt(COVER.of)} powtórzeń w ±${ppText(ERR1000_PP)} od prawdy. **Ile punktów potrzeba, żeby ${fmtInt(COVER.k)} z ${fmtInt(COVER.of)} powtórzeń mieściło się w ±${fmtCountCase(TARGET_ERR * 100, 'punkcie procentowym', 'punktach procentowych')}?**`,
    answer: Z2_MID,
    tolerance: (Z2_HI - Z2_LO) / 2,
    answerText: `ok. ${fmtInt(Math.round(NEED_ROUGH / 100) * 100)} (${fmtInt(FUNNEL_N[0])} × ${fmtNum(ERR1000_PP, 1)} × ${fmtNum(ERR1000_PP, 1)} = ${fmtInt(NEED_ROUGH)}; dokładny rachunek ${fmtInt(NEED_EXACT)}; przyjmujemy od ${fmtInt(Z2_LO)} do ${fmtInt(Z2_HI)})`,
    mistakes: [
      { value: Z2_PROP, tolerance: 150, message: 'Punktów przybyło tyle razy, ile ma zmaleć błąd. Ale błąd maleje jak pierwiastek z liczby punktów: krotność trzeba podnieść do kwadratu.' },
      { value: Z2_SQRT, tolerance: 100, message: 'Wziąłeś pierwiastek z krotności zamiast jej kwadratu — odwrotnie. Więcej punktów zmniejsza błąd wolno, więc punktów potrzeba dużo więcej.' },
    ],
    solution: [
      `ile razy ma zmaleć błąd = ${fmtNum(ERR1000_PP, 1)} / ${fmtInt(TARGET_ERR * 100)} = ${fmtNum(Z2_K, 1)}`,
      `błąd maleje jak pierwiastek z liczby punktów, więc punktów potrzeba ${fmtNum(Z2_K, 1)} × ${fmtNum(Z2_K, 1)} = ${fmtNum(Z2_K * Z2_K, 2)} raza więcej`,
      `potrzebne punkty = ${fmtInt(FUNNEL_N[0])} × ${fmtNum(Z2_K * Z2_K, 2)} = ${fmtInt(NEED_ROUGH)}, czyli ok. ${fmtInt(Math.round(NEED_ROUGH / 100) * 100)}`,
    ],
    hints: [
      `Przypomnij lejek z lekcji 2.1: ${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej punktów → błąd ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))} razy mniejszy.`,
      `Błąd ma zmaleć ${krotnie(Z2_K)}, więc liczbę punktów trzeba pomnożyć przez ${fmtNum(Z2_K, 1)} × ${fmtNum(Z2_K, 1)}.`,
      `${fmtNum(Z2_K, 1)} × ${fmtNum(Z2_K, 1)} = ${fmtNum(Z2_K * Z2_K, 2)}. potrzebne punkty = ${fmtInt(FUNNEL_N[0])} × ${fmtNum(Z2_K * Z2_K, 2)} = ${fmtInt(NEED_ROUGH)}.`,
    ],
    explanation: `Reguła „${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej punktów → błąd ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))} razy mniejszy” w ogólnej postaci: potrzebne punkty = obecne punkty × (obecny błąd / żądany błąd)². Bez zaokrąglania ${fmtNum(ERR1000_PP, 1)} wychodzi ${fmtInt(NEED_EXACT)}. Zmniejszenie błędu ${krotnie(Z2_K)} kosztuje ${krotnie(Z2_K * Z2_K)} więcej losowania.`,
    samples: { correct: String(Math.round(NEED_ROUGH / 100) * 100), wrong: String(Math.round(Z2_PROP)) },
  },
  {
    kind: 'predykcja',
    id: '2.12-z3',
    title: 'Ile sond trafi do Holu',
    prompt: `Hol zajmuje **${fmtPct(mapShare(HOL))} mapy Stacji** z góry i ma **${fmtInt(HEIGHT[HOL])} m wysokości** przy ${fmtInt(BOX_H)} m obrysu. **Jaka część losowych sond trafi do Holu?**`,
    input: { type: 'slider', min: 0, max: 30, step: 1, format: (v) => `${fmtNum(v, 1)}%` },
    hints: [
      'Udział na mapie dotyczy podłogi. Sondy lądują na każdej wysokości obrysu.',
      `Hol wypełnia ${fmtInt(HEIGHT[HOL])} z ${fmtInt(BOX_H)} m wysokości nad swoją podłogą.`,
      `szansa = udział na mapie × wysokość Holu / wysokość obrysu = ${fmtNum(mapShare(HOL), 3)} × ${fmtInt(HEIGHT[HOL])} / ${fmtInt(BOX_H)} = ${fmtFixed(volShare(HOL), 3)}.`,
    ],
    explanation: `Szansa = objętość Holu / objętość obrysu = ${fmtInt(VOL[HOL])} / ${fmtInt(BOX_VOL)} = ${fmtFixed(volShare(HOL), 3)}. To samo daje udział mapy razy udział wysokości: ${fmtPct(mapShare(HOL))} × ${fmtInt(HEIGHT[HOL])}/${fmtInt(BOX_H)} = ${fmtPct(volShare(HOL), 1)}.`,
    reveal(answer, state) {
      const g = Number(answer);
      const s = state as Z3State;
      const k = z3Hits(s);
      const truth = volShare(HOL);
      const verdict = guessVerdict(g, truth);
      const fromMap = Math.abs(g - mapShare(HOL) * 100) < 0.5;
      const comment = `${fmtPct(mapShare(HOL))} × ${fmtInt(HEIGHT[HOL])}/${fmtInt(BOX_H)} = ${fmtPct(truth, 1)} — pole mapy razy udział wysokości. ${
        verdict === 'trafione' ? 'Trafione.' : fromMap ? `${fmtPct(mapShare(HOL))} to sam udział na mapie: pominięta wysokość.` : 'Porównaj swój typ z rachunkiem.'
      } Scena rzuciła ${punktow(Z3_N)}: do Holu trafiło ${fmtInt(k)}, czyli ${fmtPct(k / Z3_N, 1)}.`;
      return { truthText: `${fmtPct(truth, 1)} (${fmtInt(VOL[HOL])} / ${fmtInt(BOX_VOL)} m³)`, verdict, comment };
    },
    demo: z3Demo,
    samples: { correct: Math.round(volShare(HOL) * 100), wrong: Math.round(mapShare(HOL) * 100) },
  },
  {
    kind: 'wybor',
    id: '2.12-z4',
    title: 'Która strefa dostaje za dużo',
    prompt: `Generator najpierw losuje jedną z ${fmtInt(ZONE_COUNT)} stref (każdą z szansą 1/${fmtInt(ZONE_COUNT)}), potem punkt jednostajnie w niej. **Która strefa jest najbardziej nadreprezentowana względem swojego prawdziwego udziału w objętości stref?**`,
    options: [
      {
        id: 'tunel',
        text: 'Tunel',
        correct: true,
        why: `Tunel ma ${fmtInt(VOL[TUNEL])} z ${fmtInt(ZONES_VOL)} m³ stref, czyli ${share3(zonesShare(TUNEL))}, a dostaje ${share3(ONE_SIXTH)} punktów — ${krotnie(over(TUNEL))} za dużo.`,
      },
      {
        id: 'arena',
        text: 'Arena',
        correct: false,
        why: `Kusi, bo Arena jest największa i najbardziej rzuca się w oczy. Ale generator daje jej tylko ${share3(ONE_SIXTH)} punktów, a zajmuje ${share3(zonesShare(ARENA))} objętości stref — jest niedoreprezentowana.`,
      },
      {
        id: 'taras',
        text: 'Taras',
        correct: false,
        why: `Kusi, bo Taras jest mały i rzeczywiście dostaje za dużo: ${share3(ONE_SIXTH)} zamiast ${share3(zonesShare(TARAS))}, czyli ${krotnie(over(TARAS))}. Ale to nie jest największy nadmiar — policz ten sam stosunek dla pozostałych stref.`,
      },
      {
        id: 'zadna',
        text: 'Żadna — losowanie jest równe.',
        correct: false,
        why: 'Kusi, bo każda strefa ma tę samą szansę i brzmi to sprawiedliwie. Ale równa szansa dla stref to nie równa szansa dla metrów sześciennych: strefy mają różne objętości, więc w małej strefie punkty leżą gęściej.',
      },
    ],
    hints: [
      `Porównaj 1/${fmtInt(ZONE_COUNT)} z udziałem każdej strefy w objętości stref: objętość strefy / ${fmtInt(ZONES_VOL)}.`,
      `nadreprezentacja = (1/${fmtInt(ZONE_COUNT)}) / udział w objętości stref. Największa wychodzi dla strefy o najmniejszej objętości.`,
      `Udziały: ${NAMES.map((n, k) => `${n} ${share3(zonesShare(k))}`).join(', ')}. Generator daje każdej ${share3(ONE_SIXTH)}. Tunel: ${share3(ONE_SIXTH)} zamiast ${share3(zonesShare(TUNEL))}, czyli ${krotnie(over(TUNEL))} za dużo. Taras: ${share3(ONE_SIXTH)} zamiast ${share3(zonesShare(TARAS))}, czyli ${krotnie(over(TARAS))}. Arena: ${share3(ONE_SIXTH)} zamiast ${share3(zonesShare(ARENA))} — za mało. Najbardziej nadreprezentowany jest Tunel.`,
    ],
    explanation: `Generator „najpierw strefa” daje każdej strefie średnio ${share3(ONE_SIXTH)} punktów. Najmniejsza strefa dostaje najwięcej ponad swój udział: Tunel ${krotnie(over(TUNEL))} za dużo. Poprawny generator losuje strefę z szansą objętość strefy / ${fmtInt(ZONES_VOL)} albo rzuca punkty w obrys i odrzuca te poza strefami.`,
    samples: { correct: ['tunel'], wrong: ['arena'] },
  },
  {
    kind: 'kolejnosc',
    id: '2.12-z5',
    title: 'Monte Carlo krok po kroku',
    prompt: '**Ułóż kroki szacowania objętości obszaru metodą Monte Carlo** w kolejności wykonywania.',
    items: [
      { id: 'obrys', text: 'Otocz obszar bryłą o znanej objętości (obrys).', why: 'Punkty trzeba gdzieś rzucać, a na końcu częstość mnożymy przez objętość tej bryły — musi być znana.' },
      { id: 'losuj', text: 'Losuj n punktów jednostajnie w obrysie.', why: 'Tylko przy punkcie jednostajnie losowym szansa trafienia równa się stosunkowi objętości.' },
      { id: 'test', text: 'Dla każdego punktu sprawdź, czy leży w obszarze.', why: 'To jedyne, czego metoda wymaga od obszaru: testu „w środku czy nie”. Wzór na objętość jest zbędny.' },
      { id: 'czestosc', text: 'Policz częstość trafień: trafienia / n.', why: 'Częstość przybliża szansę trafienia, czyli objętość obszaru / objętość obrysu.' },
      { id: 'mnoz', text: 'Pomnóż częstość przez objętość obrysu.', why: 'Odwracamy stosunek: objętość obszaru = szansa × objętość obrysu.' },
      { id: 'dokladnosc', text: `Oceń dokładność: powtórz kilka razy albo zwiększ n (${fmtInt(FUNNEL_N[1] / FUNNEL_N[0])} razy więcej punktów → błąd ${fmtInt(Math.sqrt(FUNNEL_N[1] / FUNNEL_N[0]))} razy mniejszy).`, why: 'Jeden szacunek nie mówi, ile jest wart; rozrzut między powtórzeniami pokazuje błąd.' },
    ],
    hints: [
      'Zacznij od tego, co musi istnieć, zanim rzucisz pierwszy punkt.',
      'Rzucanie, sprawdzanie i liczenie idą w tej kolejności; mnożenie przez objętość jest dopiero po policzeniu częstości.',
      'Kolejność: obrys → losowanie n punktów → test każdego punktu → częstość → mnożenie przez objętość obrysu → ocena dokładności.',
    ],
    explanation: `Tak robiliśmy w krokach lekcji: obrys Stacji (albo Arena dla zasięgu głośników), punkty jednostajne, test „w strefie” lub „w zasięgu”, częstość, mnożenie przez objętość, a na końcu ${swiatow(WORLDS)} i lejek, żeby wiedzieć, ile szacunek jest wart.`,
    samples: { correct: ['obrys', 'losuj', 'test', 'czestosc', 'mnoz', 'dokladnosc'], wrong: ['losuj', 'obrys', 'test', 'czestosc', 'mnoz', 'dokladnosc'] },
  },
];

/** „1 000 punktach”. */
function punktachText(n: number): string {
  return `${fmtInt(n)} ${n === 1 ? 'punkcie' : 'punktach'}`;
}

/** Do testów: przedział akceptowany w zadaniu 2 i pomyłki. */
export const Z2 = { lo: Z2_LO, hi: Z2_HI, prop: Z2_PROP, sqrt: Z2_SQRT };
