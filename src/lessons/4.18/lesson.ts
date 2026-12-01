import { ease, lerp3, phase } from '../../engine/anim';
import { makeEnv } from '../../engine/env';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, krotnie, verbFor } from '../../engine/format';
import type { Env, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { radicalInverseDigits } from '../../stats/sequences';
import {
  ARENA, CELLS, CONV_N, HALTON_BASES, probesAcc, probesNom, DEFAULT_OPTIONS, DEFAULT_SEED_X, EXAMPLES, FORK, METHOD_NAME, N_PROBES, RADIUS, RADIUS_MAX, RADIUS_MIN, TYPICAL,
  ballRadius, ballTruth, cellsNom, convergence, coverage, layout, layoutData, randomError, randomPointsFor, stepNo, TYPICAL_RANGE, verdictTypical, volumeOf, volumePerProbe, world,
  type Conv, type Coverage, type LayoutData,
} from './model';
import { AZ, chartScene, hallScene, pct2, type HallView } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  phase: number;
  losowe: LayoutData | null;
  drganie: LayoutData | null;
  halton: LayoutData | null;
  sobol: LayoutData | null;
  poisson: LayoutData | null;
  radius: number;
  conv: Conv | null;
}

const EMPTY: State = { phase: 0, losowe: null, drganie: null, halton: null, sobol: null, poisson: null, radius: RADIUS, conv: null };
const setup = (_env: Env): State => EMPTY;

const m2 = (v: number): string => `${fmtFixed(v, 2)} m`;
const gapText = (c: Coverage): string => (c.minGap === null ? '—' : m2(c.minGap));
const [W, H, D] = ARENA;
const HALL_TEXT = `${fmtNum(W)} × ${fmtNum(H)} × ${fmtNum(D)} m`;
const VOLUME = volumeOf(ARENA), PER_PROBE = volumePerProbe(ARENA, N_PROBES), SIDE = Math.cbrt(PER_PROBE);
const R_BALL = ballRadius(ARENA), TRUTH = ballTruth(ARENA), V_BALL = (4 / 3) * Math.PI * R_BALL ** 3;
const radius = (env: Env): number => Math.min(RADIUS_MAX, Math.max(RADIUS_MIN, Number(env.params.promien) || RADIUS));
const useSobol = (env: Env): boolean => env.params.ciag === 'sobol';

/** Układ pokazywany w danej fazie (kroki 1–4 i odpowiedź). */
function focus(s: State, env: Env): { data: LayoutData | null; cells?: number; disk?: number } {
  switch (s.phase) {
    case 1: return { data: s.losowe };
    case 2: return { data: s.drganie, cells: CELLS };
    case 3: return { data: useSobol(env) ? s.sobol : s.halton };
    case 4: case 6: return { data: s.poisson, disk: s.radius };
    default: return { data: null };
  }
}

const CAPTION: Record<number, string> = {
  0: `Arena ma ${HALL_TEXT}. Obracaj scenę myszą.`,
  1: 'Niebieskie kule to sondy; pomarańczowa kula pokazuje największą dziurę, a pomarańczowa kreska najbliższą parę. Kula może wystawać poza halę: liczy się odległość do najbliższej sondy.',
  2: 'Linie siatki dzielą halę na kratki; w każdej stoi jedna sonda.',
  3: 'Kolejne punkty ciągu wpadają w najpustsze miejsca hali.',
  4: 'Przezroczyste kule wokół sond mają średnicę równą promieniowi dysku i nie zachodzą na siebie.',
  6: 'Dysk Poissona dla mapy; zestawienie wszystkich pięciu rozmieszczeń w tabeli.',
};

const hallFrom = (s: State, env: Env, extra: Partial<HallView> = {}): HallView => {
  const f = focus(s, env);
  return { size: ARENA, pts: f.data?.pts ?? [], cells: f.cells ?? null, disk: f.disk ?? null, cov: f.data?.cov ?? null, caption: CAPTION[s.phase], ...extra };
};

function summaryTable(s: State): OverlaySpec {
  const rows = s.conv!.rows[0];
  const cov: Array<[string, Coverage | null, number | null]> = [
    [METHOD_NAME.losowe, s.losowe!.cov, rows.losowe], [METHOD_NAME.drganie, s.drganie!.cov, rows.drganie], [METHOD_NAME.halton, s.halton!.cov, rows.halton],
    [METHOD_NAME.sobol, s.sobol!.cov, rows.sobol], [METHOD_NAME.poisson, s.poisson!.cov, null],
  ];
  const gaps = cov.map(([, c]) => (c!.minGap === null ? '—' : fmtFixed(c!.minGap, 2)));
  const holes = cov.map(([, c]) => fmtFixed(c!.hole, 2));
  const errs = cov.map(([, , e]) => (e === null ? '—' : fmtFixed(e, 4)));
  const best = (cells: string[], pick: (xs: number[]) => number): Set<string> => {
    const nums = cells.filter((c) => c !== '—').map((c) => Number(c.replace(',', '.')));
    return new Set(nums.filter((v) => v === pick(nums)).map((v) => fmtFixed(v, cells[0].split(',')[1]?.length ?? 2).replace('.', ',')));
  };
  const bestGap = best(gaps, (xs) => Math.max(...xs)), bestHole = best(holes, (xs) => Math.min(...xs)), bestErr = best(errs, (xs) => Math.min(...xs));
  return {
    kind: 'table', id: 'zestawienie', placement: 'full', title: `Pięć rozmieszczeń ${fmtInt(N_PROBES)} sond w Arenie (to losowanie; błąd: wersje przemieszane, ${fmtInt(s.conv!.reps)} powtórzeń)`,
    columns: ['rozmieszczenie', 'najmniejszy odstęp sond [m]', 'największa dziura [m]', `typowy błąd oszacowania przy ${fmtInt(CONV_N[0])} punktach`],
    rows: cov.map(([name], i) => ({ header: name, cells: [
      { text: gaps[i], strong: bestGap.has(gaps[i]) }, { text: holes[i], strong: bestHole.has(holes[i]) }, { text: errs[i], strong: bestErr.has(errs[i]) },
    ] })),
  };
}

function view(s: State, env: Env): SceneSpec {
  if (s.phase === 5 && s.conv) return chartScene(s.conv);
  const spec = hallScene(hallFrom(s, env));
  return s.phase === 6 && s.conv ? { ...spec, overlays: [summaryTable(s)] } : spec;
}

// ───────────────────────────── animacje ─────────────────────────────

/** Sondy „lecą” z poprzedniego układu do nowego (te same numery), dziura i para wymieniają się w skrajach. */
function morph(prev: LayoutData | null, next: LayoutData, t: number, extra: Partial<HallView>): HallView {
  const k = ease(phase(t, 0.15, 0.75));
  const from = prev?.pts;
  const pts = next.pts.map((q, i) => (from?.[i] ? lerp3(from[i], q, k) : q));
  const early = t < 0.5;
  return {
    size: ARENA, pts, grow: from ? 1 : phase(t, 0, 0.5), cov: early && prev ? prev.cov : next.cov,
    holeOpacity: early ? (prev ? 1 - phase(t, 0, 0.15) : 0) : phase(t, 0.8, 1), pairOpacity: early ? (prev ? 1 - phase(t, 0, 0.15) : 0) : phase(t, 0.8, 1), ...extra,
  };
}

const edge = (t: number, a: SceneSpec, b: SceneSpec, mid: () => SceneSpec): SceneSpec => (t <= 0 ? a : t >= 1 ? b : mid());

// ───────────────────────────── formuły ─────────────────────────────

function radicalFormula(index: number, base: number, axis: string): LiveFormula {
  const r = radicalInverseDigits(index, base);
  const expr: LiveFormula['expr'] = [];
  r.digits.forEach((dg, k) => {
    if (k > 0) expr.push('+');
    expr.push({ label: `cyfra ${dg} z wagą 1 / ${fmtInt(base ** (k + 1))}`, value: r.terms[k], text: `${dg} / ${fmtInt(base ** (k + 1))}` });
  });
  return {
    result: { label: `${axis} współrzędna punktu numer ${index}`, value: r.value, text: fmtFixed(r.value, 3), tag: 'odcinek' },
    expr,
    note: `Numer ${index} w bazie ${base} to ${[...r.digits].reverse().join('')}; po odbiciu cyfr za przecinek: 0,${r.digits.join('')}.`,
  };
}
const radicalText = (index: number, base: number): string => {
  const r = radicalInverseDigits(index, base);
  const sum = r.digits.map((dg, k) => `${dg} / ${fmtInt(base ** (k + 1))}`).join(' + ');
  return `numer ${index} w bazie ${base} zapisujemy jako ${[...r.digits].reverse().join('')}, odbijamy cyfry za przecinek (0,${r.digits.join('')}) i liczymy ${sum} = ${fmtFixed(r.value, 3)}`;
};

// ───────────────────────────── predykcje ─────────────────────────────

export const PREDICT_HOLE = '4.18-p-dziura';
export const PREDICT_POINTS = '4.18-p-punkty';
const SAMPLE_HOLE = coverage(layout('losowe', world(makeEnv(DEFAULT_SEED_X, {}), FORK.losowe), DEFAULT_OPTIONS), ARENA).hole;
const HALF_DIAGONAL = (SIDE * Math.sqrt(3)) / 2;

const predictHole: PredictTask = {
  kind: 'predykcja', id: PREDICT_HOLE, title: 'gdzie jest dziura',
  prompt: `Rozstawiamy ${probesAcc(N_PROBES)} czasu klatki w losowych miejscach Areny (${HALL_TEXT}, ${fmtInt(VOLUME)} m³). **Jak daleko od najbliższej sondy będzie najgorzej obsłużony punkt hali?** Ustaw suwak na oko.`,
  input: { type: 'slider', min: 0, max: 6, step: 0.1, format: (v) => `${fmtNum(v, 1)} m` },
  hints: [
    'Najgorzej obsłużony punkt to nie typowy punkt hali, tylko ten, któremu los poskąpił sond.',
    `Na jedną sondę przypada ${fmtNum(VOLUME)} / ${fmtInt(N_PROBES)} = ${fmtNum(PER_PROBE, 3)} m³, czyli sześcian o boku ok. ${fmtNum(SIDE, 2)} m. Przy idealnie równej siatce najgorszy punkt leżałby w rogu takiego sześcianu. Losowe sondy rozkładają się gorzej niż siatka.`,
    `Siatka: przekątna sześcianu o boku ${fmtNum(SIDE, 2)} m to ${fmtNum(SIDE, 2)} × √3 = ${fmtNum(2 * HALF_DIAGONAL, 1)} m, a jej połowa to ${fmtNum(HALF_DIAGONAL, 1)} m. Losowe sondy zostawiają dziury wyraźnie większe, zwłaszcza przy rogach hali, gdzie sondy są tylko z jednej strony: zgadnij liczbę wyraźnie większą od ${fmtNum(HALF_DIAGONAL, 1)} m.`,
  ],
  explanation: `Przy ${fmtInt(N_PROBES)} losowych sondach najgorszy punkt hali leży zwykle ok. ${fmtNum(TYPICAL.losoweHole, 1)} m od najbliższej sondy (średnio z wielu losowań), a nie ok. ${fmtNum(SIDE / 2, 0)}–${fmtNum(SIDE, 0)} m, jak sugeruje sześcian przypadający na sondę. Taki sześcian opisuje siatkę, nie los.`,
  reveal: (answer, state) => {
    const d = (state as State).losowe!.cov.hole, g = Number(answer);
    const named = Math.abs(g - SIDE / 2) <= 0.6 || Math.abs(g - SIDE) <= 0.4; // „bok sześcianu na sondę” (ok. 1–2 m)
    const tv = verdictTypical(g, d, 0.3, 0.8, TYPICAL_RANGE.hole), verdict = named ? 'daleko' : tv.verdict;
    return {
      truthText: m2(d), verdict,
      comment: verdict === 'trafione'
        ? tv.typicalOnly ? `Twój typ zgadza się z typowym wynikiem; to losowanie wypadło ${m2(d)}. Los zostawia dziury znacznie większe niż sześcian przypadający na sondę.` : 'Dobre oko: los zostawia dziury znacznie większe niż sześcian przypadający na sondę.'
        : named ? `Sześcian na sondę (bok ok. ${fmtNum(SIDE, 2)} m) opisuje idealną siatkę. Losowe sondy zostawiają dziury kilka razy większe niż jego połowa.`
        : 'Los zostawia dziury większe, niż podpowiada średnia objętość na sondę; najgorszy punkt to maksimum po całej hali, nie przeciętna.',
    };
  },
  samples: { correct: Math.round(SAMPLE_HOLE * 10) / 10, wrong: 1 },
};

/** Liczba cyfr znaczących liczby pokazanej z 4 miejscami („0,0015” → 2, „0,0219” → 3; co najmniej 1). */
const sigDigits = (x: number): number => Math.max(1, fmtFixed(x, 4).replace(/[^\d]/g, '').replace(/^0+/, '').length);
/** Wynik zaokrąglony do tylu cyfr znaczących, ile ma pokazany błąd (77 355 → 77 000 przy błędzie 0,0015). */
const roundSig = (v: number, err: number): number => {
  if (!Number.isFinite(v) || v <= 0) return v;
  const k = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) + 1 - sigDigits(err)));
  return Math.round(v / k) * k;
};
/** Ile losowych punktów daje podany błąd: odsetek × (1 − odsetek) / (błąd × błąd), z liczb pokazanych z 4 miejscami. */
const fourPlaces = (x: number): number => Number(x.toFixed(4));
const pointsForShown = (err: number): number => (fourPlaces(TRUTH) * fourPlaces(1 - TRUTH)) / (fourPlaces(err) * fourPlaces(err));
const FOUR = CONV_N[2] / CONV_N[1];   // „4 razy więcej punktów”
/** Ile razy więcej losowych punktów daje błąd Sobola: przy najmniejszej i największej liczbie punktów (z pokazanych zaokrągleń). */
export const pointGains = (s: State): [number, number] => [0, 3].map((j) => pointsForShown(s.conv!.rows[j].sobol) / CONV_N[j]) as [number, number];
const ERR_FIRST = randomError(TRUTH, CONV_N[1]), ERR_LAST = randomError(TRUTH, CONV_N[3]);
const POINTS_ANSWER = randomPointsFor(TRUTH, ERR_LAST);

const predictPoints: PredictTask = {
  kind: 'predykcja', id: PREDICT_POINTS, title: 'ile losowych punktów',
  prompt: `Szacujemy, jaka część objętości Areny leży w kuli o promieniu ${fmtNum(R_BALL)} m wokół środka hali: liczymy odsetek losowych punktów, które wpadły do kuli. Z ${fmtInt(CONV_N[1])} losowych punktów typowy błąd tego oszacowania (po wielu powtórzeniach) wynosi ok. ${fmtFixed(ERR_FIRST, 3)}. **Ile losowych punktów trzeba, żeby błąd spadł do ok. ${fmtFixed(ERR_LAST, 4)}?**`,
  input: { type: 'number', min: 1, step: 1, format: (v) => fmtCount(v, 'punkt', 'punkty', 'punktów') },
  hints: [
    'Więcej punktów zmniejsza błąd, ale z malejącym zyskiem: podwojenie liczby punktów daje mniej niż podwojenie dokładności.',
    `Błąd losowych punktów jest proporcjonalny do 1 / pierwiastek z liczby punktów. ${krotnie(FOUR, 0)} więcej punktów (od ${fmtInt(CONV_N[1])} do ${fmtInt(CONV_N[2])}) zmniejsza błąd tylko ${krotnie(Math.sqrt(FOUR), 0)}.`,
    `Błąd ma spaść ${fmtFixed(ERR_FIRST, 3)} / ${fmtFixed(ERR_LAST, 4)} = ${fmtNum(ERR_FIRST / ERR_LAST, 0)} razy, a to wymaga ${fmtNum(ERR_FIRST / ERR_LAST, 0)} × ${fmtNum(ERR_FIRST / ERR_LAST, 0)} = ${fmtInt((ERR_FIRST / ERR_LAST) ** 2)} razy więcej punktów: ${fmtInt(CONV_N[1])} × ${fmtInt((ERR_FIRST / ERR_LAST) ** 2)} = ${fmtInt(POINTS_ANSWER)}.`,
  ],
  explanation: `Błąd losowych punktów maleje jak 1 / pierwiastek z liczby punktów: żeby zmniejszyć go ${fmtNum(ERR_FIRST / ERR_LAST, 0)} razy, trzeba ${fmtInt((ERR_FIRST / ERR_LAST) ** 2)} razy więcej punktów. ${krotnie(FOUR, 0)} więcej punktów zmniejsza błąd tylko ${krotnie(Math.sqrt(FOUR), 0)}.`,
  reveal: (answer, state) => {
    const g = Number(answer), ratio = Math.log(Math.max(g, 1) / POINTS_ANSWER), conv = (state as State).conv!;
    const verdict = Math.abs(ratio) <= Math.log(1.25) ? 'trafione' : Math.abs(g - CONV_N[2]) / CONV_N[2] <= 0.3 ? 'daleko' : Math.abs(ratio) <= Math.log(2) ? 'blisko' : 'daleko';
    const sim = `W tym losowaniu symulacja dała ${fmtFixed(conv.rows[1].losowe, 4)} przy ${fmtInt(CONV_N[1])} punktach i ${fmtFixed(conv.rows[3].losowe, 4)} przy ${fmtInt(CONV_N[3])}.`;
    return {
      truthText: fmtCount(POINTS_ANSWER, 'punkt', 'punkty', 'punktów'), verdict,
      comment: verdict === 'trafione' ? `Tak: błąd mniejszy ${fmtNum(ERR_FIRST / ERR_LAST, 0)} razy kosztuje ${fmtInt((ERR_FIRST / ERR_LAST) ** 2)} razy więcej punktów. ${sim}`
        : Math.abs(g - CONV_N[2]) / CONV_N[2] <= 0.3 ? `${krotnie(FOUR, 0)} więcej punktów (${fmtInt(CONV_N[2])}) zmniejsza błąd tylko ${krotnie(Math.sqrt(FOUR), 0)}, do ok. ${fmtFixed(randomError(TRUTH, CONV_N[2]), 3)}. ${sim}`
        : `Błąd maleje wolniej niż rośnie liczba punktów: o czynnik 1 / pierwiastek z niej. ${sim}`,
    };
  },
  samples: { correct: POINTS_ANSWER, wrong: CONV_N[2] },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'losowo', title: 'Losowo: skupiska i dziury', predict: predictHole,
    what: (s) => {
      const c = s.losowe!.cov;
      return `Rozstawiamy ${probesAcc(N_PROBES)} w losowych miejscach Areny (${HALL_TEXT}, ${fmtInt(VOLUME)} m³). W tym losowaniu dwie sondy stoją ${gapText(c)} od siebie (pomarańczowa kreska), a najgorzej obsłużony punkt hali leży ${m2(c.hole)} od najbliższej sondy (pomarańczowa kula). Obróć scenę: dziura i skupisko leżą w objętości, a rzut z góry (przycisk w Piaskownicy) potrafi je ukryć.`;
    },
    why: `Skupiska i dziury to nie usterka, tylko natura przypadku: punkty rzucone niezależnie od siebie zachowują się jak [[proces poissona|proces Poissona]] (lekcja 3.6). Do mapy chcemy pokrycia bez dziur, a losowanie go nie gwarantuje. W kroku ${stepNo('drganie')} zaczynamy rozkładać punkty równiej.`,
    formulas: () => [{
      result: { label: 'objętość na sondę [m³]', value: PER_PROBE, text: fmtNum(PER_PROBE, 3), tag: 'sonda' },
      expr: [{ label: 'objętość hali [m³]', value: VOLUME, text: fmtNum(VOLUME) }, '/', { label: 'liczba sond', value: N_PROBES, text: fmtInt(N_PROBES) }],
      note: `To sześcian o boku ok. ${fmtNum(SIDE, 2)} m. Przy równym rozmieszczeniu tyle hali obsługiwałaby jedna sonda.`,
    }],
    apply: (s, env) => ({ ...s, phase: 1, losowe: layoutData(layout('losowe', world(env, FORK.losowe), DEFAULT_OPTIONS), ARENA) }),
    animate: {
      duration: 4.5, lead: 'Kamera obiega halę, a sondy pojawiają się w losowych miejscach.',
      frame: (prev, next, t, env) => edge(t, view(prev, env), view(next, env), () => hallScene({
        ...morph(null, next.losowe!, t, {}), az: AZ + 360 * phase(t, 0.1, 0.95), caption: 'Kamera obiega halę.',
      })),
    },
  },
  {
    id: 'drganie', title: 'Warstwowo z drganiem',
    what: (s) => {
      const c = s.drganie!.cov;
      return `Dzielimy halę na ${fmtInt(CELLS)} × ${fmtInt(CELLS)} × ${fmtInt(CELLS)} = ${cellsNom(CELLS ** 3)} (każda ${fmtNum(W / CELLS)} × ${fmtNum(H / CELLS)} × ${fmtNum(D / CELLS)} m) i w każdej stawiamy jedną sondę w losowym miejscu. To [[warstwowo z drganiem]], po angielsku jittered (stratified) sampling. W tym losowaniu największa dziura ma ${m2(c.hole)}, a najbliższa para jest ${gapText(c)} od siebie.`;
    },
    why: `Żadna kratka nie zostaje pusta, a brak regularnego wzoru chroni przed zgraniem z rytmem hali (pułapka 1). Wada: liczba punktów musi być równa liczbie kratek, czyli iloczynowi kratek na trzech osiach (tu ${fmtInt(CELLS)} × ${fmtInt(CELLS)} × ${fmtInt(CELLS)} = ${fmtInt(CELLS ** 3)}), więc jednej sondy nie dołożysz bez przebudowy siatki.`,
    formulas: (s) => {
      const u = Math.round((s.drganie!.pts[0][0] / W) * CELLS * 1000) / 1000, side = W / CELLS, x = 0 * side + u * side;
      return [{
        result: { label: 'położenie pierwszej sondy wzdłuż hali [m]', value: x, text: fmtFixed(x, 2), tag: 'sonda' },
        expr: [{ label: 'numer kratki', value: 0, text: '0' }, '×', { label: 'bok kratki [m]', value: side, text: fmtNum(side) }, '+', { label: 'losowa liczba 0–1', value: u, text: fmtFixed(u, 3) }, '×', { label: 'bok kratki [m]', value: side, text: fmtNum(side) }],
        note: 'Tak liczymy każdą współrzędną każdej sondy: numer kratki na tej osi i losowa liczba od 0 do 1, obie razy bok kratki na tej osi. Pokazana jest sonda z pierwszej kratki.',
      }];
    },
    apply: (s, env) => ({ ...s, phase: 2, drganie: layoutData(layout('drganie', world(env, FORK.drganie), DEFAULT_OPTIONS), ARENA) }),
    animate: {
      duration: 3, lead: 'Dzielimy halę na kratki i przesuwamy sondy do kratek.',
      frame: (prev, next, t, env) => edge(t, view(prev, env), view(next, env), () => hallScene({
        ...morph(prev.losowe, next.drganie!, t, {}), cells: CELLS, cellsOpacity: phase(t, 0, 0.3), caption: 'Linie siatki dzielą halę na kratki.',
      })),
    },
  },
  {
    id: 'halton', title: 'Ciąg Haltona: każdy punkt łata dziurę', controls: ['ciag'],
    what: (s, env) => {
      const h = s.halton!.cov, so = s.sobol!.cov;
      const [a, b] = EXAMPLES;
      return `Punkty ustawiamy celowo równo: to [[ciąg o niskiej rozbieżności]] (low-discrepancy sequence). Jego miarą jest [[rozbieżność]] (discrepancy): największa różnica między odsetkiem punktów w pudełku przy rogu hali a częścią objętości tego pudełka. Współrzędne [[ciąg haltona|ciągu Haltona]] (Halton sequence) to [[odwrotność rodnikowa]] (radical inverse) numeru punktu: ${radicalText(a.index, a.base)}. Druga współrzędna liczy to samo w bazie ${b.base} (${radicalText(b.index, b.base)}), trzecia w bazie ${HALTON_BASES[2]}. Sondy mają numery od 1 do ${fmtInt(N_PROBES)}. W tym układzie największa dziura ma ${m2(h.hole)}, a najbliższa para jest ${gapText(h)} od siebie. [[ciąg sobola|Ciąg Sobola]] (Sobol sequence) to ta sama idea: punkty składa się [[xor|XOR-em]] z tabeli „liczb kierunkowych” (lekcja 4.7); dla numerów od 0 do ${fmtInt(N_PROBES - 1)} dziura wynosi ${m2(so.hole)}. Pokazany jest ${useSobol(env) ? 'ciąg Sobola' : 'ciąg Haltona'}; zmień to suwakiem „Ciąg w hali”.`;
    },
    why: (s, env) => `Na odcinku od 0 do 1 każdy kolejny punkt wpada w jedną z największych luk między dotychczasowymi, więc luki wyrównują się na bieżąco i skupisk nie ma. W hali ciąg wyrównuje odstępy (tu najmniejszy odstęp wynosi ${gapText(focus(s, env).data!.cov)}) i pozwala dokładać kolejne sondy bez przebudowy, czego nie potrafi siatka. Dziura przy ${fmtInt(N_PROBES)} sondach nadal bywa duża, zwłaszcza przy rogach hali, więc do samego pokrycia hali wybierzemy coś innego (krok ${stepNo('poisson')}).`,
    formulas: () => EXAMPLES.map((e, k) => radicalFormula(e.index, e.base, ['pierwsza', 'druga'][k])),
    apply: (s, env) => ({
      ...s, phase: 3,
      halton: layoutData(layout('halton', world(env, FORK.losowe), DEFAULT_OPTIONS), ARENA),
      sobol: layoutData(layout('sobol', world(env, FORK.losowe), DEFAULT_OPTIONS), ARENA),
    }),
    animate: {
      duration: 5, lead: 'Najpierw punkty ciągu na odcinku od 0 do 1, potem w hali.',
      frame: (prev, next, t, env) => edge(t, view(prev, env), view(next, env), () => {
        const data = focus(next, env).data!;
        const fade = 1 - phase(t, 0, 0.12);
        const base: HallView = t < 0.55
          ? { size: ARENA, pts: prev.drganie!.pts, opacity: fade, cov: prev.drganie!.cov, holeOpacity: fade, pairOpacity: fade, cells: CELLS, cellsOpacity: fade }
          : { size: ARENA, pts: data.pts, grow: phase(t, 0.55, 0.9), cov: data.cov, holeOpacity: phase(t, 0.9, 1), pairOpacity: phase(t, 0.9, 1) };
        return hallScene({ ...base, segment: Math.ceil(8 * phase(t, 0.1, 0.5)), segmentOpacity: 1 - phase(t, 0.55, 0.7), caption: t < 0.55 ? 'Przy przedniej krawędzi podłogi: kolejne punkty z odcinka od 0 do 1, numerowane.' : 'To samo w trzech wymiarach.' });
      }),
    },
  },
  {
    id: 'poisson', title: 'Dysk Poissona: szum niebieski', controls: ['promien'],
    what: (s) => {
      const c = s.poisson!.cov, k = s.poisson!.pts.length, r = s.radius;
      const others = [s.losowe!.cov.hole, s.drganie!.cov.hole, s.halton!.cov.hole, s.sobol!.cov.hole];
      const bestOne = k >= N_PROBES && c.hole < Math.min(...others);
      return `Rzucamy losowe punkty i odrzucamy każdy, który leży bliżej niż ${fmtNum(r, 1)} m od już postawionego${k >= N_PROBES ? `, aż ${verbFor(N_PROBES, 'stoi', 'stoją', 'stoi')} ${probesNom(N_PROBES)}` : `, aż hala się zapełniła: przy tym promieniu pomieściła tylko ${probesAcc(k)} z ${fmtInt(N_PROBES)}`}. To [[dysk poissona|dysk Poissona]] (Poisson disk sampling), a jego wynik to [[szum niebieski]] (blue noise): rozmieszczenie bez skupisk i bez regularnego wzoru. W tym losowaniu najmniejszy odstęp sond wynosi ${gapText(c)}, a największa dziura ${m2(c.hole)}${bestOne ? ': najmniej z pięciu rozmieszczeń' : ''}.`;
    },
    why: (s) => `Do mapy i do sond, które nie mogą stać za blisko siebie (zakłócenia, koszt), to zwykle najlepszy wybór. Suwak „Promień dysku Poissona” pokazuje cenę odstępu: im jest większy, tym mniej sond mieści się w hali (teraz ${fmtCount(s.poisson!.pts.length, 'sonda', 'sondy', 'sond')}).`,
    formulas: (s) => [{
      result: { label: 'promień kuli wokół sondy [m]', value: s.radius / 2, text: fmtNum(s.radius / 2, 2), tag: 'sonda' },
      expr: [{ label: 'najmniejszy dozwolony odstęp (promień dysku Poissona) [m]', value: s.radius, text: fmtNum(s.radius, 1) }, '/', { label: 'dwa', value: 2, text: '2' }],
      note: 'Kule o takim promieniu nie zachodzą na siebie: każda sonda ma wokół siebie własne, puste miejsce.',
    }],
    apply: (s, env) => ({
      ...s, phase: 4, radius: radius(env),
      poisson: layoutData(layout('poisson', world(env, FORK.poisson), { ...DEFAULT_OPTIONS, radius: radius(env) }), ARENA),
    }),
    animate: {
      duration: 4, lead: 'Rzucamy punkty i odrzucamy te, które leżą za blisko postawionych.',
      frame: (prev, next, t, env) => edge(t, view(prev, env), view(next, env), () => {
        const old = focus(prev, env).data!, now = next.poisson!;
        const fade = 1 - phase(t, 0, 0.2);
        const base: HallView = t < 0.2
          ? { size: ARENA, pts: old.pts, opacity: fade, cov: old.cov, holeOpacity: fade, pairOpacity: fade }
          : { size: ARENA, pts: now.pts, shown: Math.ceil(now.pts.length * phase(t, 0.2, 0.95)), disk: next.radius, cov: now.cov, holeOpacity: phase(t, 0.95, 1), pairOpacity: phase(t, 0.95, 1) };
        return hallScene({ ...base, caption: 'Sondy pojawiają się w kolejności przyjęcia.' });
      }),
    },
  },
  {
    id: 'zbieganie', title: 'Tempo zbiegania oszacowania', predict: predictPoints,
    what: (s) => `Zmieniamy cel: zamiast pokrycia chcemy [[oszacowanie]] części objętości hali, która leży w zasięgu ${fmtNum(R_BALL)} m od jej środka (kula o objętości ${fmtNum(V_BALL, 1)} m³). Prawda to ${fmtNum(V_BALL, 1)} / ${fmtNum(VOLUME)} = ${pct2(TRUTH)}. Z punktów liczymy odsetek tych, które wpadły do kuli ([[metoda monte carlo]]), i powtarzamy to ${fmtInt(s.conv!.reps)} razy dla każdej liczby punktów. **Typowy błąd oszacowania** to pierwiastek ze średniego kwadratu błędów z tych powtórzeń. Halton i Sobol są tu w wersji [[przemieszanie|przemieszanej]] (scrambling; tu w najprostszej odmianie: losowe przesunięcie całego układu z zawinięciem; więcej w pułapce 2).`,
    why: (s) => {
      const last = s.conv!.rows[3], [gainFirst, gainLast] = pointGains(s);
      return `Losowe punkty leżą na prostej „1 / pierwiastek z liczby punktów”, a oba ciągi spadają stromiej: przy ${fmtInt(CONV_N[3])} punktach błąd Sobola to ${fmtFixed(last.sobol, 4)} wobec ${fmtFixed(last.losowe, 4)} losowych w tym losowaniu. Taki błąd jak Sobol losowe punkty dają dopiero przy ok. ${krotnie(gainLast, 0)} większej liczbie punktów (przy ${fmtInt(CONV_N[0])} punktach: ok. ${krotnie(gainFirst, 0)}). Zysk rośnie z liczbą punktów, ale tu nie sięga rzędów wielkości: „czy punkt leży w kuli” to wielkość nieciągła. Dla gładkich wielkości zysk jest większy, w wielu wymiarach mniejszy (zapowiedź lekcji 5.17 i 5.24).`;
    },
    formulas: (s) => {
      const p = TRUTH, q = 1 - TRUTH, e4 = s.conv!.rows[3].sobol, e3 = s.conv!.rows[2].sobol;
      const p4 = Number(fmtFixed(p, 4).replace(',', '.')), q4 = Number(fmtFixed(q, 4).replace(',', '.')), es4 = Number(fmtFixed(e4, 4).replace(',', '.')), es3 = Number(fmtFixed(e3, 4).replace(',', '.'));
      const need = (p4 * q4) / (es4 * es4);
      const shown = (label: string, v: number, d: number, tag?: string) => ({ label, value: Number(v.toFixed(d)), text: fmtFixed(v, d), ...(tag ? { tag } : {}) });
      return [
        { result: { label: `typowy rozrzut częstości przy ${fmtInt(CONV_N[1])} punktach`, value: ERR_FIRST, text: fmtFixed(ERR_FIRST, 4), tag: 'losowe' },
          expr: ['√(', shown('prawdziwy odsetek', p, 4), '×', shown('(1 − prawdziwy odsetek)', q, 4), '/', { label: 'liczba punktów', value: CONV_N[1], text: fmtInt(CONV_N[1]) }, ')'],
          note: 'Typowy błąd losowych punktów: pierwiastek z (odsetek × (1 − odsetek) / liczba punktów).' },
        { result: { label: `typowy rozrzut częstości przy ${fmtInt(CONV_N[3])} punktach`, value: ERR_LAST, text: fmtFixed(ERR_LAST, 4), tag: 'losowe' },
          expr: ['√(', shown('prawdziwy odsetek', p, 4), '×', shown('(1 − prawdziwy odsetek)', q, 4), '/', { label: 'liczba punktów', value: CONV_N[3], text: fmtInt(CONV_N[3]) }, ')'] },
        { result: { label: `ile razy spada błąd Sobola przy ${krotnie(FOUR, 0)} większej liczbie punktów`, value: es3 / es4, text: fmtNum(es3 / es4, 1), tag: 'sobol' },
          expr: [shown(`błąd Sobola przy ${fmtInt(CONV_N[2])} punktach`, e3, 4, 'sobol'), '/', shown(`błąd Sobola przy ${fmtInt(CONV_N[3])} punktach`, e4, 4, 'sobol')],
          note: `Dla punktów losowych ${krotnie(FOUR, 0)} więcej punktów to tylko ${krotnie(Math.sqrt(FOUR), 0)} mniejszy błąd; tu wyszło ${krotnie(es3 / es4, 1)}.` },
        { result: { label: 'ile losowych punktów daje błąd Sobola', value: need, text: `ok. ${fmtInt(roundSig(need, es4))}`, tag: 'losowe' },
          expr: [shown('prawdziwy odsetek', p4, 4), '×', shown('(1 − prawdziwy odsetek)', q4, 4), '/', '(', shown(`błąd Sobola przy ${fmtInt(CONV_N[3])} punktach`, es4, 4, 'sobol'), '×', shown(`błąd Sobola przy ${fmtInt(CONV_N[3])} punktach`, es4, 4, 'sobol'), ')'],
          note: `Przekształcony wzór dla losowych: liczba punktów = odsetek × (1 − odsetek) / (błąd × błąd). Błąd Sobola znamy tylko do ${fmtCount(sigDigits(es4), 'cyfry znaczącej', 'cyfr znaczących', 'cyfr znaczących')}, więc wynik zaokrąglamy. Losowo trzeba ok. ${fmtInt(roundSig(need, es4))} punktów, żeby dorównać ${fmtInt(CONV_N[3])} punktom Sobola.` },
      ] as LiveFormula[];
    },
    apply: (s, env) => ({ ...s, phase: 5, conv: convergence(env) }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź: wybór zależy od celu',
    what: (s) => {
      const r = s.conv!.rows, last = r[3];
      return `**Do mapy i pokrycia hali** wybieramy dysk Poissona: odstęp sond ≥ ${fmtNum(s.radius, 1)} m, a największa dziura w tym losowaniu ma ${m2(s.poisson!.cov.hole)} wobec ${m2(s.losowe!.cov.hole)} przy losowych sondach. **Do oszacowania średniej po objętości** wybieramy ciąg Sobola albo Haltona: przy ${fmtInt(CONV_N[0])} punktach typowy błąd to ${fmtFixed(r[0].sobol, 4)} (Sobol) wobec ${fmtFixed(r[0].losowe, 4)} (losowe), przy ${fmtInt(CONV_N[3])} punktach ${fmtFixed(last.sobol, 4)} wobec ${fmtFixed(last.losowe, 4)}. W tym losowaniu, żeby dorównać ${fmtInt(CONV_N[0])} punktom Sobola, trzeba ok. ${fmtCountCase(roundSig(pointsForShown(r[0].sobol), r[0].sobol), 'losowej sondy', 'losowych sond')}, a żeby dorównać ${fmtInt(CONV_N[3])} punktom Sobola, ok. ${fmtInt(roundSig(pointsForShown(last.sobol), last.sobol))}. Gdy potrzebna jest niepewność wyniku, używamy wersji przemieszanej i liczymy kilka powtórzeń. Gdy liczy się prostota, wystarczy siatka z drganiem.`;
    },
    why: 'Zamykamy pytanie: nie ma jednego najlepszego rozmieszczenia. Dla mapy liczy się pokrycie bez dziur i bez zbyt bliskich sond, dla średniej tempo zbiegania oszacowania, a dla prostoty to, że punktów nie trzeba liczyć specjalnymi wzorami.',
    formulas: (s) => {
      const ratios = [CONV_N[0], CONV_N[3]].map((n, k) => {
        const row = s.conv!.rows[k === 0 ? 0 : 3], l = Number(row.losowe.toFixed(4)), o = Number(row.sobol.toFixed(4));
        return {
          result: { label: `ile razy błąd Sobola jest mniejszy przy ${fmtInt(n)} punktach`, value: l / o, text: fmtNum(l / o, 1), tag: 'sobol' },
          expr: [{ label: `błąd losowych przy ${fmtInt(n)} punktach`, value: l, text: fmtFixed(l, 4), tag: 'losowe' }, '/', { label: `błąd Sobola przy ${fmtInt(n)} punktach`, value: o, text: fmtFixed(o, 4), tag: 'sobol' }],
          ...(k === 0 ? { note: 'Im więcej punktów, tym większa przewaga ciągu o niskiej rozbieżności.' } : {}),
        } as LiveFormula;
      });
      const o = fourPlaces(s.conv!.rows[0].sobol), need = pointsForShown(o);
      const err = { label: `błąd Sobola przy ${fmtInt(CONV_N[0])} punktach`, value: o, text: fmtFixed(o, 4), tag: 'sobol' };
      const needF: LiveFormula = {
        result: { label: `ile losowych sond daje błąd Sobola z ${fmtInt(CONV_N[0])} punktów`, value: need, text: `ok. ${fmtInt(roundSig(need, o))}`, tag: 'losowe' },
        expr: [{ label: 'odsetek', value: fourPlaces(TRUTH), text: fmtFixed(TRUTH, 4) }, '×', { label: '(1 − odsetek)', value: fourPlaces(1 - TRUTH), text: fmtFixed(1 - TRUTH, 4) }, '/', '(', err, '×', err, ')'],
        note: `To odpowiedź na drugą część pytania lekcji (w tym losowaniu; błąd Sobola zależy od ziarna).`,
      };
      return [...ratios, needF];
    },
    apply: (s) => ({ ...s, phase: 6 }),
  },
];

const lesson: Lesson<State> = {
  id: '4.18', title: `Jak rozstawić ${probesAcc(N_PROBES)} w Arenie, żeby nie było dziur?`, part: 4, level: 'pogłębienie', requires: ['4.17'], defaultSeed: DEFAULT_SEED_X,
  question: `Zespół wydajności rozstawia ${probesAcc(N_PROBES)} czasu klatki w Arenie (${HALL_TEXT}, ${fmtInt(VOLUME)} m³): chce z nich zrobić mapę i oszacować średni czas klatki po całej objętości. Losowe położenia dają skupiska i dziury. Jakie rozmieszczenie wybrać do mapy, a jakie do oszacowania średniej? I ile sond trzeba by rozstawić losowo, żeby oszacowanie było tak dokładne, jak przy najlepszym ułożeniu ${fmtInt(N_PROBES)} punktów?`,
  params: [
    { id: 'ciag', label: 'Ciąg w hali', help: 'Który ciąg o niskiej rozbieżności pokazać w hali.', kind: 'choice', default: 'halton', options: [{ value: 'halton', label: 'Halton' }, { value: 'sobol', label: 'Sobol' }] },
    { id: 'promien', label: 'Promień dysku Poissona', help: 'Najmniejszy dozwolony odstęp sond; przy większym mieści się mniej sond.', kind: 'slider', default: RADIUS, min: RADIUS_MIN, max: RADIUS_MAX, step: 0.1, format: (v) => `${fmtNum(v, 1)} m` },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
