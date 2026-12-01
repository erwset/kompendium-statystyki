/**
 * Lekcja 4.5 — Dlaczego LCG zawodzi: płaszczyzny. Trójki kolejnych liczb RANDU w sześcianie 6 × 6 × 6 m
 * leżą na 15 płaszczyznach; rzuty na ściany tego nie pokazują, obrót bryły — tak. Liczby RANDU nie zależą
 * od ziarna (ziarno RANDU = 1); od `env.seed` zależą tylko trójki PCG32 w kroku 7.
 */
import { ease, lerp } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtList, fmtNum } from '../../engine/format';
import type { Env, Lesson, LiveFormula, ParamDef, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import {
  A, ANGLE_STEP, DEFAULT_VIEW, EDGE, EDGE_AZ, EDGE_AZ_GRID, H_LEN, H_SUMSQ, HIST_BINS, M, MAX_DEV, MINSTD, N_BIG, N_TRIPLES,
  RANDU_LAT, SIX, SPACING_M, SPHERE_GAP_M, SPHERE_VOL, SQUARE, TEST_R, CUBE_VOL, TWO32, deviationDeg, expectedInSphere,
  histCounts, latticeFor, pcgWords, planeValues, randuStates, randuTriples, sondesInSphere, stepNo, unitTriples,
} from './model';
import { sandbox } from './sandbox';
import {
  ORIGIN, axisTitles, cubeActors, dotsActor, orthoCam, perspCam, planesActor, screenRight, shadowActors, shifted, sphereActor,
} from './scene';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  /** Słowa PCG32 (3 002 kolejne liczby) — od kroku 7; zależą od ziarna. */
  pcg: number[];
}

// ───────────────────────────── dane stałe ─────────────────────────────

const STATES = randuStates(N_TRIPLES + 2);
export const RANDU_T: Vec3[] = randuTriples();
/** Ile pierwszych sond wyróżnić w kroku 1 i ile stanów pokazać w tabeli. */
const FIRST = 4;
const TABLE_ROWS = 6;
/** Przykład zależności: stany nr 4, 5, 6 (1 769 499, 7 077 969 → 26 542 323). */
const EX = { first: STATES[3], second: STATES[4], next: STATES[5] };
const H = RANDU_LAT.h;
const PLANES = RANDU_LAT.planes;
const LO = H.reduce((s, v) => s + Math.min(v, 0), 0);
const HI = H.reduce((s, v) => s + Math.max(v, 0), 0);
const PV = planeValues(H);
const HIST = histCounts(RANDU_T.map((t) => t[0]));
const IN_N = sondesInSphere(N_TRIPLES);
const IN_BIG = sondesInSphere(N_BIG);
const MINSTD_LAT = latticeFor(MINSTD.multiplier, MINSTD.modulus);

const pcgCache = new WeakMap<readonly number[], Vec3[]>();
export function pcgTriples(words: readonly number[]): Vec3[] {
  let t = pcgCache.get(words);
  if (!t) {
    t = unitTriples(words, TWO32);
    pcgCache.set(words, t);
  }
  return t;
}

// ───────────────────────────── parametry kamery ─────────────────────────────

const deg = (v: number): string => `${fmtNum(v, 1)}°`;
export const params: ParamDef[] = [
  { id: 'az', label: 'Azymut kamery', help: 'Obrót wokół pionu, od osi drugiej liczby w stronę pierwszej.', kind: 'slider', default: EDGE_AZ_GRID, min: 0, max: 360, step: ANGLE_STEP, format: deg },
  { id: 'el', label: 'Elewacja kamery', help: '0° — patrzymy poziomo, 90° — z góry.', kind: 'slider', default: 0, min: -90, max: 90, step: ANGLE_STEP, format: deg },
];
const angles = (env: Env): { az: number; el: number } => ({ az: Number(env.params.az ?? EDGE_AZ_GRID), el: Number(env.params.el ?? 0) });

// ───────────────────────────── obrazy ─────────────────────────────

const tableShift = (az: number): Vec3 => shifted(ORIGIN, screenRight(az), 3.2);

function firstTable(): SceneSpec['overlays'] {
  return [{
    kind: 'table', id: 'stany', title: 'Pierwsze stany RANDU', columns: ['stan', 'liczba 0–1'],
    rows: STATES.slice(0, TABLE_ROWS).map((x, i) => ({ header: `nr ${i + 1}`, cells: [{ text: fmtInt(x) }, { text: fmtFixed(x / M, 6) }] })),
  }];
}

function histTable(): SceneSpec['overlays'] {
  return [{
    kind: 'table', id: 'histogram', title: 'Pierwsza liczba w koszykach', columns: ['sond'],
    rows: HIST.map((c, i) => ({ header: `${fmtNum(i / HIST_BINS, 1)}–${fmtNum((i + 1) / HIST_BINS, 1)}`, cells: [{ text: fmtInt(c) }] })),
  }];
}

function relationTable(): SceneSpec['overlays'] {
  return [{
    kind: 'table', id: 'zaleznosc', title: 'Zależność na przykładzie', columns: ['liczba'],
    rows: [
      { header: 'pierwsza', cells: [{ text: fmtInt(EX.first) }] },
      { header: 'druga', cells: [{ text: fmtInt(EX.second) }] },
      { header: '6 × druga − 9 × pierwsza', cells: [{ text: fmtInt(SIX * EX.second - 9 * EX.first), strong: true }] },
      { header: 'następny stan z przepisu', cells: [{ text: fmtInt(EX.next), strong: true }] },
    ],
  }];
}

/** Obraz kroków 4–6 i 8 (jeden sześcian RANDU, kamera ortho). */
function planesView(az: number, el: number, opts: { planes?: number; sphere?: number; table?: boolean } = {}): SceneSpec {
  const target = opts.table ? tableShift(az) : ORIGIN;
  const actors = [
    ...cubeActors('randu'),
    dotsActor('sondy', RANDU_T),
    planesActor('plaszczyzny', H, ORIGIN, opts.planes ?? 0.75),
    axisTitles('randu', az, el),
  ];
  if (opts.sphere !== undefined) actors.push(sphereActor(ORIGIN, opts.sphere));
  return { camera: orthoCam(az, el, target, opts.table ? 19.5 : 13), actors, overlays: opts.table ? relationTable() : undefined,
    caption: 'Pomarańczowe obwody to płaszczyzny, na których leżą wszystkie sondy.' };
}

/** Krok 7: dwa sześciany obok siebie, wspólna kamera. */
function twinView(az: number, el: number, words: readonly number[]): SceneSpec {
  const r = screenRight(az);
  const c2 = shifted(ORIGIN, r, 10);
  const top = EDGE / 2 + 0.9;
  return {
    camera: orthoCam(az, el, shifted(ORIGIN, r, 5), 23.5),
    actors: [
      ...cubeActors('randu'), dotsActor('sondy', RANDU_T), planesActor('plaszczyzny', H),
      ...cubeActors('pcg', c2), dotsActor('sondy-pcg', pcgTriples(words), c2),
      { kind: 'labels', id: 'nazwy', items: [
        { key: 'randu', pos: [0, top, 0], text: 'RANDU', style: 'title', color: 'orange' },
        { key: 'pcg', pos: [c2[0], top, c2[2]], text: 'PCG32', style: 'title', color: 'blue' },
      ] },
    ],
    caption: 'Lewy sześcian: RANDU; prawy: generator kompendium PCG32. Kamera wspólna.',
  };
}

function cloudView(phase: number): SceneSpec {
  const { az, el } = DEFAULT_VIEW;
  const actors = [...cubeActors('randu'), dotsActor('sondy', RANDU_T), axisTitles('randu', az, el)];
  if (phase === 1) actors.push(dotsActor('pierwsze', RANDU_T.slice(0, FIRST), ORIGIN, 'accent', 0.3));
  if (phase === 2) actors.push(...shadowActors(RANDU_T));
  const table = phase === 1 || phase === 2;
  return {
    camera: perspCam(az, el, phase === 3, table ? tableShift(az) : ORIGIN, table ? 19.5 : 13),
    actors,
    overlays: phase === 1 ? firstTable() : phase === 2 ? histTable() : undefined,
    caption: phase === 1 ? 'Wyróżnione cztery pierwsze sondy — wszystkie przy narożniku, bo ziarno 1 jest małe.'
      : phase === 2 ? 'Szare punkty na ścianach to rzuty sond: pary liczb.'
      : phase === 3 ? 'Chmura sond z ukosa. Obracaj ją myszą.' : `Sondy RANDU w sześcianie ${fmtInt(EDGE)} × ${fmtInt(EDGE)} × ${fmtInt(EDGE)} m, widok z ukosa.`,
  };
}

function view(s: State, env: Env): SceneSpec {
  const { az, el } = angles(env);
  if (s.phase <= 3) return cloudView(s.phase);
  if (s.phase === 4) return planesView(az, el);
  if (s.phase === 5) return planesView(az, el, { table: true });
  if (s.phase === 6) return planesView(az, el, { sphere: 1 });
  return twinView(az, el, s.pcg);
}

// ───────────────────────────── teksty i wzory ─────────────────────────────

const devText = (env: Env): string => {
  const { az, el } = angles(env);
  const d = deviationDeg(az, el, H);
  return `Ustawienie kamery: azymut ${deg(az)}, elewacja ${deg(el)}; kierunek patrzenia odchyla się od płaszczyzn o ${fmtFixed(d, 1)}°.`;
};
const layersVisible = (env: Env): boolean => {
  const { az, el } = angles(env);
  return Math.round(deviationDeg(az, el, H) * 10) / 10 <= MAX_DEV;
};

const nextFormula = (): LiveFormula => ({
  result: { label: 'nowy stan', value: STATES[3], text: fmtInt(STATES[3]) },
  expr: [{ label: 'mnożnik', value: A, text: fmtInt(A) }, '×', { label: 'stan', value: STATES[2], text: fmtInt(STATES[2]) }, 'modulo', { label: 'zakres', value: M, text: fmtInt(M) }],
  note: 'Iloczyn przekracza zakres, więc zostaje reszta z dzielenia — jak na zegarze z lekcji 4.3.',
});

const relationFormula = (): LiveFormula => ({
  result: { label: 'trzecia liczba', value: EX.next, text: fmtInt(EX.next) },
  expr: [`${SIX} ×`, { label: 'druga liczba', value: EX.second, text: fmtInt(EX.second) }, `− 9 ×`, { label: 'pierwsza liczba', value: EX.first, text: fmtInt(EX.first) }],
  note: `Wynik mieści się na zegarze ${fmtInt(M)}, więc modulo niczego nie zmienia. Gdy wyjdzie poza zegar, dodajemy albo odejmujemy ${fmtInt(M)}.`,
});

const planesFormula = (): LiveFormula => ({
  result: { label: 'liczba płaszczyzn', value: PLANES, text: fmtInt(PLANES), tag: 'plaszczyzny' },
  expr: [...H.flatMap((v, i) => [...(i ? ['+'] : []), { label: `współczynnik przy ${['pierwszej', 'drugiej', 'trzeciej'][i]} liczbie (bez znaku)`, value: Math.abs(v), text: fmtInt(Math.abs(v)) }]), '−', '1'],
  note: `Wyrażenie leży ściśle między ${fmtInt(LO)} a ${fmtInt(HI)}; liczb całkowitych w środku jest ${fmtInt(HI)} − (${fmtInt(LO)}) − 1.`,
});

const LEN2 = Math.round(H_LEN * 100) / 100;
const spacingFormula = (): LiveFormula => ({
  result: { label: 'odstęp płaszczyzn [m]', value: EDGE / LEN2, text: fmtFixed(EDGE / LEN2, 2), tag: 'plaszczyzny' },
  expr: [{ label: 'krawędź [m]', value: EDGE, text: fmtInt(EDGE) }, '/', { label: `pierwiastek z ${fmtInt(H_SUMSQ)}`, value: LEN2, text: fmtFixed(LEN2, 2) }],
});

const expectedFormula = (): LiveFormula => ({
  result: { label: 'spodziewane sondy w kuli', value: Math.round(expectedInSphere(N_BIG) * 10) / 10, text: fmtFixed(expectedInSphere(N_BIG), 1), tag: 'kula' },
  expr: [{ label: 'liczba sond', value: N_BIG, text: fmtInt(N_BIG) }, '×', { label: 'objętość kuli [m³]', value: SPHERE_VOL, text: fmtFixed(SPHERE_VOL, 5), tag: 'kula' }, '/', { label: 'objętość sześcianu [m³]', value: CUBE_VOL, text: fmtInt(CUBE_VOL) }],
  note: `Objętość kuli = 4 / 3 × 3,1416 × ${fmtNum(TEST_R)} × ${fmtNum(TEST_R)} × ${fmtNum(TEST_R)} ≈ ${fmtFixed(SPHERE_VOL, 5)} m³. W kuli jest naprawdę ${fmtInt(IN_BIG)}.`,
});

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_CLOUD = '4.5-p-chmura';
export const PREDICT_LAYERS = '4.5-p-warstwy';

const predictCloud: PredictTask = {
  kind: 'predykcja', id: PREDICT_CLOUD, title: 'czy chmura zdradzi wadę',
  prompt: 'Za chwilę zostanie sama chmura sond, którą można obracać. **Czy z tej chmury da się wyczytać, że generator jest wadliwy?**',
  input: { type: 'choice', options: [
    { id: 'nie', text: 'nie, wygląda losowo' },
    { id: 'obrot', text: 'tak, przy odpowiednim obrocie' },
    { id: 'wiecej', text: 'tylko przy większej liczbie punktów' },
  ] },
  hints: ['Rzuty patrzyły tylko wzdłuż krawędzi sześcianu.', 'Coś ułożonego ukośnie może wyglądać na rozsypane, póki nie spojrzysz z właściwej strony.', 'Odpowiedź: tak, przy odpowiednim obrocie.'],
  explanation: 'Wada siedzi w trójkach i widać ją tylko wtedy, gdy patrzymy niemal dokładnie wzdłuż płaszczyzn; z ukosa i wzdłuż krawędzi chmura wygląda równo.',
  reveal: (answer) => {
    if (answer === 'obrot') return { truthText: 'tak, przy odpowiednim obrocie', verdict: 'trafione', comment: 'Zgadza się. W następnym kroku kamera znajdzie ten kierunek.' };
    if (answer === 'wiecej') return { truthText: 'tak, przy odpowiednim obrocie', verdict: 'daleko', comment: 'Więcej punktów nie pomoże: wada jest już w tych sondach, trzeba tylko spojrzeć z właściwej strony.' };
    return { truthText: 'tak, przy odpowiednim obrocie', verdict: 'daleko', comment: 'Z tego kąta chmura rzeczywiście wygląda losowo. Ale gdy spojrzysz niemal dokładnie wzdłuż płaszczyzn, rozpada się na warstwy — zobaczysz to w następnym kroku.' };
  },
  samples: { correct: 'obrot', wrong: 'nie' },
};

export function layersVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - PLANES);
  if (d === 0) return 'trafione';
  return d <= 3 ? 'blisko' : 'daleko';
}

const predictLayers: PredictTask = {
  kind: 'predykcja', id: PREDICT_LAYERS, title: 'ile warstw',
  prompt: 'Kamera przejedzie do widoku poziomego pod innym azymutem. **Ile warstw zobaczymy?** Wpisz liczbę od 1 (jedna bryła, bez warstw) do 100.',
  input: { type: 'number', min: 1, max: 100, step: 1, format: (v) => fmtInt(v) },
  hints: ['Generator ma bardzo prosty przepis — warstw nie będzie tysiące.', 'Liczba warstw wynika z małych liczb ukrytych w mnożniku.', `Warstw jest ${fmtInt(PLANES)}; skąd ta liczba — w kroku ${stepNo('dlaczego')}.`],
  explanation: `Sondy leżą na ${fmtInt(PLANES)} płaszczyznach.`,
  reveal: (answer) => {
    const g = Number(answer);
    const verdict = layersVerdict(g);
    const comment = verdict === 'trafione' ? `Dokładnie tyle. Dlaczego akurat tyle — policzymy w kroku ${stepNo('dlaczego')}.`
      : g <= 1 ? 'Warstwy są, i to wyraźne: chmura z ukosa tylko je ukrywała.'
      : g > PLANES ? 'Mniej: płaszczyzn jest tylko kilkanaście, a odstępy między nimi przekraczają pół metra.'
      : 'Więcej, ale niedużo — policz kreski na scenie.';
    return { truthText: fmtInt(PLANES), verdict, comment };
  },
  samples: { correct: PLANES, wrong: 40 },
};

// ───────────────────────────── kroki ─────────────────────────────

const setup = (): State => ({ phase: 0, pcg: [] });
const at = (phase: number) => (s: State): State => ({ ...s, phase });

const steps: Array<Step<State>> = [
  {
    id: 'randu', title: 'RANDU: przepis bez przyrostu',
    what: `Bierzemy przepis [[generator liniowy kongruencyjny|generatora liniowego kongruencyjnego]] z lekcji 4.4 bez przyrostu: nowy stan = (${fmtInt(A)} × stan) modulo ${fmtInt(M)}. To [[randu|RANDU]] — generator z biblioteki IBM z lat 60., szeroko używany jeszcze w latach 70. Z ziarna 1 wychodzą stany ${fmtList(STATES.slice(0, FIRST).map((x) => fmtInt(x)))}… Każdy stan dzielimy przez ${fmtInt(M)} i dostajemy liczbę od 0 do 1.

Sonda bierze trzy kolejne liczby jako pozycję: pierwszą wzdłuż jednej krawędzi podłogi, drugą wzdłuż drugiej, trzecią w pionie. Sonda nr 1 dostaje liczby nr 1–3, sonda nr 2 liczby nr 2–4 i tak dalej: z ${fmtInt(N_TRIPLES + 2)} liczb mamy ${fmtInt(N_TRIPLES)} sond.`,
    why: 'To prawdziwy, historyczny generator, a jego wadę opisano dokładnie. Na nim zobaczymy, co może pójść źle w LCG, choć ma on bardzo długi okres.',
    formulas: () => [nextFormula()],
    apply: at(1),
  },
  {
    id: 'rzuty', title: 'Każdy rzut wygląda dobrze',
    what: `Rzucamy sondy na trzy ściany: na podłogę (pierwsza i druga liczba), na ścianę z boku (druga i trzecia) i na ścianę z tyłu (pierwsza i trzecia). Każdy rzut to para liczb i każdy jest równo zasiany. Tabela liczy pierwszą liczbę ${fmtInt(N_TRIPLES)} sond w ${fmtInt(HIST_BINS)} koszykach: od ${fmtInt(Math.min(...HIST))} do ${fmtInt(Math.max(...HIST))} w koszyku, przy ${fmtInt(N_TRIPLES / HIST_BINS)} spodziewanych.`,
    formulas: () => [{
      result: { label: 'spodziewane sondy w koszyku', value: N_TRIPLES / HIST_BINS, text: fmtInt(N_TRIPLES / HIST_BINS) },
      expr: [{ label: 'liczba sond', value: N_TRIPLES, text: fmtInt(N_TRIPLES) }, '/', { label: 'liczba koszyków', value: HIST_BINS, text: fmtInt(HIST_BINS) }],
      note: `W tabeli od ${fmtInt(Math.min(...HIST))} do ${fmtInt(Math.max(...HIST))} — tyle, ile daje zwykły los.`,
    }],
    why: 'Zwykłe sprawdziany — histogram jednej liczby, mapa par — nic tu nie wykażą. Jeśli wada jest, siedzi w trójkach: trzeba obejrzeć całą bryłę.',
    apply: at(2),
  },
  {
    id: 'chmura', title: 'Chmura w sześcianie', predict: predictCloud,
    what: `Zostaje sama chmura ${fmtInt(N_TRIPLES)} sond w sześcianie ${fmtInt(EDGE)} × ${fmtInt(EDGE)} × ${fmtInt(EDGE)} m, oglądana z ukosa (azymut ${deg(DEFAULT_VIEW.az)}, elewacja ${deg(DEFAULT_VIEW.el)}). Obróć ją myszą i poszukaj czegoś podejrzanego.`,
    why: 'Z tego kąta chmura wygląda na jednolitą. Za chwilę sprawdzimy, czy da się ją ustawić tak, żeby zdradziła więcej.',
    apply: at(3),
  },
  {
    id: 'plaszczyzny', title: 'Obrót: warstwy', predict: predictLayers, controls: ['az', 'el'],
    what: (_s, env) => `${devText(env)} ${layersVisible(env)
      ? `Patrzymy wzdłuż płaszczyzn, bez perspektywy: chmura składa się w ${fmtInt(PLANES)} kresek. Każda kreska to płaszczyzna widziana na kant (pomarańczowe obwody).`
      : 'Pod tym kątem warstwy się rozmywają — pomarańczowe obwody płaszczyzn widać ukosem.'} Dokładny kierunek wzdłuż płaszczyzn to azymut ${deg(EDGE_AZ)} przy elewacji 0°; suwak chodzi co ${fmtNum(ANGLE_STEP, 1)}°.

To [[struktura kratowa]] (lattice structure): punkty zbudowane z kolejnych liczb leżą na niewielu równoległych płaszczyznach. Suwakami azymutu i elewacji zgub warstwy i znajdź je znowu.`,
    why: 'Wadę widać gołym okiem, ale tylko wtedy, gdy patrzymy niemal dokładnie wzdłuż płaszczyzn. Dlatego przegapiły ją rzuty z kroku 2: patrzyły wzdłuż krawędzi sześcianu, a płaszczyzny stoją ukośnie.',
    apply: at(4),
    animate: {
      duration: 2.5,
      lead: 'Kamera przejeżdża do widoku poziomego i wyłącza perspektywę.',
      frame: (prev, next, t, env) => {
        if (t <= 0) return view(prev, env);
        if (t >= 1) return view(next, env);
        const p = ease(t);
        const { az, el } = angles(env);
        return planesView(lerp(DEFAULT_VIEW.az, az, p), lerp(DEFAULT_VIEW.el, el, p), { planes: 0.75 * p });
      },
    },
  },
  {
    id: 'dlaczego', title: 'Dlaczego: przepis zastosowany dwa razy',
    what: `Dwa kroki przepisu to mnożenie przez ${fmtInt(A)} dwa razy: ${fmtInt(A)} × ${fmtInt(A)} = ${fmtInt(SQUARE.value)}. To ${fmtInt(SQUARE.turns)} pełne obiegi zegara i reszta: ${fmtInt(SQUARE.turns)} × ${fmtInt(M)} + ${fmtInt(SQUARE.rest)} = ${fmtInt(SQUARE.value)}. Reszta to ${fmtInt(SIX)} × ${fmtInt(A)} − 9 = ${fmtInt(SQUARE.rest)}. Trzecia liczba to pierwsza pomnożona dwa razy przez ${fmtInt(A)}. Na zegarze to to samo co pomnożenie jej przez ${fmtInt(SQUARE.rest)}, czyli przez ${fmtInt(SIX)} × ${fmtInt(A)} − 9. Zatem trzecia = ${fmtInt(SIX)} × (${fmtInt(A)} × pierwsza) − 9 × pierwsza = ${fmtInt(SIX)} × druga − 9 × pierwsza (modulo ${fmtInt(M)}).

Na przykładzie (tabela): ${fmtInt(SIX)} × ${fmtInt(EX.second)} = ${fmtInt(SIX * EX.second)}, a 9 × ${fmtInt(EX.first)} = ${fmtInt(9 * EX.first)}. Różnica: ${fmtInt(SIX * EX.second)} − ${fmtInt(9 * EX.first)} = ${fmtInt(EX.next)} — dokładnie następny stan.

Po podzieleniu przez ${fmtInt(M)}: 9 × pierwsza − ${fmtInt(SIX)} × druga + trzecia daje zawsze liczbę całkowitą. Liczba 0–1 z RANDU nigdy nie jest równa 1 (stan jest zawsze mniejszy od ${fmtInt(M)}), więc wynik leży ściśle między ${fmtInt(LO)} a ${fmtInt(HI)}: wartości ${fmtInt(LO)} i ${fmtInt(HI)} wymagałyby liczby równej 1. Zostaje ${fmtInt(PV.length)} liczb od ${fmtInt(PV[0])} do ${fmtInt(PV[PV.length - 1])} — każda to jedna płaszczyzna.`,
    why: 'Zależność wynika z samego mnożnika, nie z ziarna: zachodzi dla każdej trójki z każdego ziarna. Wada jest wbudowana w RANDU.',
    formulas: () => [relationFormula(), planesFormula()],
    apply: at(5),
  },
  {
    id: 'sondy', title: 'Co to znaczy dla sond',
    what: `Odstęp płaszczyzn mierzymy prostopadle do nich: odstęp = krawędź / √(9 × 9 + ${fmtInt(SIX)} × ${fmtInt(SIX)} + 1 × 1) = ${fmtInt(EDGE)} m / √${fmtInt(H_SUMSQ)} ≈ ${fmtInt(EDGE)} m / ${fmtFixed(H_LEN, 2)} ≈ ${fmtFixed(SPACING_M, 2)} m. Między sąsiednimi płaszczyznami są pasy grubości ponad pół metra, w których nie stanie żadna sonda — niezależnie od tego, ile ich wylosujemy.

Pomarańczowa kula testowa o promieniu ${fmtNum(TEST_R)} m stoi w pół drogi między dwiema płaszczyznami: jej środek jest ${fmtFixed(SPHERE_GAP_M, 2)} m od każdej z nich. W kuli jest ${fmtInt(IN_N)} z ${fmtInt(N_TRIPLES)} sond i ${fmtInt(IN_BIG)} z ${fmtInt(N_BIG)} sond, choć przy równym rozsianiu spodziewalibyśmy się ok. ${fmtFixed(expectedInSphere(N_TRIPLES), 1)} i ok. ${fmtFixed(expectedInSphere(N_BIG), 1)}.`,
    why: 'Pomiar, który ma objąć całą halę, ominie te pasy — tak samo [[metoda monte carlo|metoda Monte Carlo]] z lekcji 2.12 liczona na RANDU. Wyniki wyjdą przekłamane; wrócimy do tego w lekcjach 5.17 i 5.24.',
    formulas: () => [spacingFormula(), expectedFormula()],
    apply: at(6),
  },
  {
    id: 'pcg', title: 'Porównanie z PCG32', controls: ['az', 'el'],
    what: (_s, env) => `Obok stoi drugi sześcian: ${fmtInt(N_TRIPLES)} trójek z generatora kompendium PCG32 (ziarno ${fmtInt(env.seed)}). Obie bryły ogląda ta sama kamera. ${devText(env)} ${layersVisible(env) ? `Po lewej RANDU składa się w ${fmtInt(PLANES)} kresek` : 'Po lewej warstwy RANDU są pod tym kątem rozmyte'}; po prawej — jednolita chmura pod tym kątem i pod każdym innym. Sprawdź suwakami.`,
    why: 'PCG32 też ma w środku LCG, ale miesza jego wynik, zanim go odda — to temat lekcji 4.11. Struktura kratowa wewnętrznego LCG nie przedostaje się do liczb.',
    apply: (s, env) => ({ ...s, phase: 7, pcg: pcgWords(env, N_TRIPLES + 2) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: `Sondy z RANDU nie pokrywają hali: leżą na ${fmtInt(PLANES)} płaszczyznach co ok. ${fmtFixed(SPACING_M, 2)} m. Każdy LCG ma taką strukturę, ale dobre mnożniki dają setki albo tysiące płaszczyzn tak gęstych, że ich nie widać: minstd (${fmtInt(MINSTD.multiplier)} × stan modulo ${fmtInt(MINSTD.modulus)}) ma ich ok. ${fmtInt(MINSTD_LAT?.planes ?? 0)}, co ok. ${fmtNum((MINSTD_LAT?.spacing ?? 0) * EDGE * 100, 0)} cm. RANDU ma ich wyjątkowo mało. PCG32 płaszczyzn nie pokazuje.`,
    why: 'W praktyce: nie używać RANDU ani gołego LCG do rozmieszczania punktów w przestrzeni. Współczesne generatory mieszają wynik (lekcja 4.11), a testy generatorów (lekcja 4.19) sprawdzają właśnie trójki.',
    apply: at(8),
  },
];

const lesson: Lesson<State> = {
  id: '4.5',
  title: 'Czy sondy z RANDU naprawdę wypełniają halę?',
  part: 4,
  level: 'rdzeń',
  requires: ['4.4'],
  defaultSeed: 1,
  question: `Stary symulator rozmieszczał sondy czasu klatki w sześciennym fragmencie Areny (${fmtInt(EDGE)} × ${fmtInt(EDGE)} × ${fmtInt(EDGE)} m). Każda sonda dostawała pozycję z **trzech kolejnych liczb** generatora [[randu|RANDU]]: biblioteki IBM z lat 60., w której nowy stan = ${fmtInt(A)} × stan modulo ${fmtInt(M)}. Na mapach z góry, z boku i z przodu sondy wyglądają na równo rozsiane. Czy naprawdę pokrywają całą objętość — i czy dzisiejszy generator kompendium (PCG32) ma ten sam problem?`,
  params,
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
