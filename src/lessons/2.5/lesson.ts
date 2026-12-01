/**
 * LEKCJA 2.5 „Skąd się bierze ogólny odsetek awarii?” — prawdopodobieństwo całkowite na drzewie z klocków.
 *
 * Układ plików: model.ts (stałe i obliczenia), scene.ts (obraz), lesson.ts (stan, kroki, animacje — ten plik),
 * sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan to faza + surowe dane generatora (klasa sprzętu i awaria każdej sesji) dla składu „teraz” i — od kroku 6 —
 * dla składu „po zmianie”. Liczby we wzorach, podpisach i tekstach są liczone z tych tablic albo ze stałych.
 */
import { mixBlocks, mixLabels, ease, lerp, lerp3 } from '../../engine/anim';
import { fmtCount, fmtFixed, fmtInt, fmtList } from '../../engine/format';
import type { ActorSpec, BlocksSpec, Env, FormulaTerm, Lesson, LineSeries, LiveFormula, PredictTask, SceneSpec, Step, Vec3 } from '../../engine/types';
import type { PerHardware } from '../../world';
import {
  CHANCES,
  HW_NAMES,
  SHARES_AFTER,
  SHARES_NOW,
  SHARE_STEP,
  STEP_ORDER,
  STRONG_FIXED,
  composeShares,
  drawWorld,
  num,
  overall,
  paths,
  simpleMean,
  stepNo,
  tally,
  type StepId,
  type Tally,
  type World,
} from './model';
import { HW_ID, f2, f4, groupPos, layout, pct0, pct2, topPos, treeScene, type TreeShow } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Skład „teraz”: klasa sprzętu (0/1/2) i awaria (1/0) każdej sesji. */
  hw: Uint8Array;
  crash: Uint8Array;
  /** Od kroku 6: skład po zmianie i sesje dla niego (ta sama kolejka generatora). */
  mix: { shares: PerHardware; clipped: boolean; hw: Uint8Array; crash: Uint8Array } | null;
}

export const PREDICT_SIMPLE = '2.5-p-prosta';
export const PREDICT_MIX = '2.5-p-sklad';

function setup(env: Env): State {
  const w = drawWorld(env, SHARES_NOW);
  return { phase: 'pytanie', hw: w.hw, crash: w.crash, mix: null };
}

const baseWorld = (s: State): World => ({ hw: s.hw, crash: s.crash });
const shownWorld = (s: State): World => (s.mix ? { hw: s.mix.hw, crash: s.mix.crash } : baseWorld(s));
const shownShares = (s: State): PerHardware => s.mix?.shares ?? SHARES_NOW;

/** Ułamek awarii z danych (liczba awarii / liczba sesji). */
const rateOf = (t: Tally): number => t.total / t.n;

// ───────────────────────────── odmiany i nazwy ─────────────────────────────

const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');
const awarii = (n: number): string => fmtCount(n, 'awaria', 'awarie', 'awarii');
/** „3,35 punktu procentowego” (zawsze dwa miejsca po przecinku, więc zawsze dopełniacz). */
export const punkty = (x: number): string => `${fmtFixed(x, 2)} punktu procentowego`;
/** Dopełniacz i miejscownik nazw klas: „słabego sprzętu”, „na słabym sprzęcie”. */
export const HW_GEN = ['słabego sprzętu', 'średniego sprzętu', 'mocnego sprzętu'];
export const HW_LOC = ['słabym sprzęcie', 'średnim sprzęcie', 'mocnym sprzęcie'];
const krok = (id: StepId): string => fmtInt(stepNo(id));
/** Skład jako „10% / 40% / 50%”. */
export const mixText = (s: readonly number[]): string => s.map((x) => pct0(x)).join(' / ');

// ───────────────────────────── obraz ─────────────────────────────

const SHOW: Record<Phase, TreeShow & { colored: boolean; dots: boolean; result: boolean }> = {
  pytanie: { colored: false, groups: false, second: false, crashBand: false, dots: false, result: false },
  dashboard: { colored: true, groups: false, second: false, crashBand: false, dots: false, result: true },
  sklad: { colored: true, groups: true, second: false, crashBand: false, dots: false, result: true },
  szanse: { colored: true, groups: true, second: true, crashBand: false, dots: true, result: true },
  zlozenie: { colored: true, groups: true, second: true, crashBand: true, dots: true, result: true },
  wazona: { colored: true, groups: true, second: true, crashBand: true, dots: true, result: true },
  zmiana: { colored: true, groups: true, second: true, crashBand: true, dots: true, result: true },
  odpowiedz: { colored: true, groups: true, second: true, crashBand: true, dots: true, result: true },
};

const CAPTION: Record<Phase, string> = {
  pytanie: 'Każdy klocek to jedna sesja z tygodnia. Na razie wszystkie są szare.',
  dashboard: 'Pomarańczowy klocek: sesja z awarią, niebieski: bez awarii. Z prawej kreska wyniku ogólnego na osi odsetka awarii.',
  sklad: 'Trzy pasy grup sprzętu pod pasem wszystkich sesji. Szerokość pasa odpowiada liczbie sesji w grupie.',
  szanse: 'W każdym pasie grupy awarie stoją z lewej. Z prawej kropki grup: wysokość to odsetek awarii w grupie, pole kropki to udział grupy.',
  zlozenie: 'Na dole pas wszystkich awarii, z cienkimi przerwami między grupami.',
  wazona: 'Wykres z prawej: wynik ogólny leży między kropkami grup, bliżej dużych kropek. Przerywana kreska to średnia prosta.',
  zmiana: 'Inny skład sprzętu, te same szanse w grupach. Przerywana kreska na wykresie to wynik sprzed zmiany.',
  odpowiedz: 'Skład po kampanii: pasy grup inne niż na początku, druga warstwa gałęzi taka sama.',
};

/** Obraz stanu; liczony raz na stan (stany są niezmienne, a obraz nie zależy od env). */
const viewCache = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let v = viewCache.get(s);
  if (!v) {
    v = buildView(s);
    viewCache.set(s, v);
  }
  return v;
}

/**
 * Stan kroku z animacją: obraz po kroku liczymy od razu (do pamięci obrazów), żeby pierwsza klatka
 * animacji nie budowała całej sceny, tylko przenikała gotowe obrazy. Stan zostaje ten sam.
 */
function withView(s: State): State {
  view(s);
  return s;
}

function buildView(s: State): SceneSpec {
  const sh = SHOW[s.phase];
  const w = shownWorld(s);
  const t = tally(w);
  const shares = shownShares(s);
  const before = rateOf(tally(baseWorld(s)));
  const refs =
    s.phase === 'wazona'
      ? [{ key: 'prosta', value: simpleMean(), text: `średnia prosta: ${pct2(simpleMean())}`, tag: 'prosta' }]
      : s.mix
        ? [{ key: 'przed', value: before, text: `przed zmianą: ${pct2(before)}`, tag: 'przed', row: 1 }]
        : [];
  return treeScene({
    world: w,
    tally: t,
    colored: sh.colored,
    show: sh,
    texts: {
      title: sh.colored ? `wszystkie sesje: ${fmtInt(t.n)}, z awarią: ${fmtInt(t.total)}` : `wszystkie sesje z tygodnia: ${fmtInt(t.n)}`,
      shares,
      chances: CHANCES,
    },
    chart: {
      max: 0.3,
      dots: sh.dots ? { shares, chances: CHANCES } : null,
      result: sh.result ? rateOf(t) : null,
      resultLabel: s.mix ? 'po zmianie' : 'ogólnie',
      refs,
    },
    caption: CAPTION[s.phase],
  });
}

// ───────────────────────────── animacje ─────────────────────────────

function mixLines(a: LineSeries[], b: LineSeries[], p: number): LineSeries[] {
  const from = new Map(a.map((x) => [x.key, x]));
  const seen = new Set<string | number>();
  const out: LineSeries[] = [];
  for (const y of b) {
    const x = from.get(y.key);
    if (x && x.points.length === y.points.length) {
      seen.add(y.key);
      out.push({ ...y, points: y.points.map((q, j) => lerp3(x.points[j], q, p)), opacity: lerp(x.opacity ?? 1, y.opacity ?? 1, p) });
    } else out.push({ ...y, opacity: (y.opacity ?? 1) * p });
  }
  for (const x of a) if (!seen.has(x.key)) out.push({ ...x, opacity: (x.opacity ?? 1) * (1 - p) });
  return out;
}

/** Mieszanka dwóch obrazów o tych samych aktorach (klocki, podpisy i linie po kluczach). */
function mixScene(a: SceneSpec, b: SceneSpec, p: number): SceneSpec {
  const actors = b.actors.map((nb): ActorSpec => {
    const na = a.actors.find((x) => x.id === nb.id);
    if (!na || na.kind !== nb.kind || nb.id === 'gora') return nb; // pas wszystkich sesji nie zmienia położeń
    if (nb.kind === 'blocks' && na.kind === 'blocks') return { ...nb, items: mixBlocks(na.items, nb.items, p) };
    if (nb.kind === 'labels' && na.kind === 'labels') return { ...nb, items: mixLabels(na.items, nb.items, p) };
    if (nb.kind === 'lines' && na.kind === 'lines') return { ...nb, series: mixLines(na.series, nb.series, p) };
    return nb;
  });
  return { ...b, actors };
}

/** Obraz startowy animacji: obraz sprzed kroku, w którym nowe klocki stoją tam, skąd mają przyjechać. */
type FromBuilder = (prev: State, next: State) => SceneSpec;

/** Części niezależne od t liczymy raz na parę stanów; w klatkach tylko przenikamy. */
function animated(from: FromBuilder) {
  const cache = new WeakMap<object, { prev: State; a: SceneSpec; b: SceneSpec }>();
  return (prev: State, next: State, t: number): SceneSpec => {
    if (t <= 0) return view(prev);
    if (t >= 1) return view(next);
    let c = cache.get(next);
    if (!c || c.prev !== prev) {
      c = { prev, a: from(prev, next), b: view(next) };
      cache.set(next, c);
    }
    return mixScene(c.a, c.b, ease(t));
  };
}

/** Obraz `next` z innym położeniem startowym klocków; podpisy, linie i wykres jak przed krokiem. */
function startFrom(prev: State, next: State, at: 'groups' | 'crash'): SceneSpec {
  const a = view(prev);
  const b = view(next);
  const w = shownWorld(next);
  const L = layout(w, tally(w));
  const id = at === 'groups' ? 'grupy' : 'awarie';
  // ta sama kolejność co w groupItems / crashItems (scene.ts): grupa po grupie, w grupie od pierwszego miejsca
  const pos: Vec3[] = [];
  L.members.forEach((m, k) => {
    const count = at === 'groups' ? m.length : L.t.crashes[k];
    for (let r = 0; r < count; r++) pos.push(at === 'groups' ? topPos(L, m[r]) : groupPos(L, k, r));
  });
  const actors = a.actors.map((x): ActorSpec => {
    if (x.id !== id) return x;
    const nb = b.actors.find((y) => y.id === id) as BlocksSpec;
    return { ...nb, items: nb.items.map((it, j) => ({ ...it, pos: pos[j] })) };
  });
  return { ...a, actors };
}

// ───────────────────────────── wzory ─────────────────────────────

const shareTerm = (k: number, v: number): FormulaTerm => ({ label: `udział ${HW_GEN[k]}`, value: v, text: f2(v), tag: HW_ID[k] });
const chanceTerm = (k: number, v: number = CHANCES[k]): FormulaTerm => ({ label: `szansa awarii na ${HW_LOC[k]}`, value: v, text: f2(v), tag: `awaria-${HW_ID[k]}` });

/** Prawdopodobieństwo całkowite jako wzór: udział × szansa, zsumowane po grupach. */
export function totalFormula(shares: readonly number[], chances: readonly number[], label: string, tag = 'wynik'): LiveFormula {
  const expr: Array<string | FormulaTerm> = [];
  [0, 1, 2].forEach((k) => {
    if (k > 0) expr.push('+');
    expr.push(shareTerm(k, shares[k]), '×', chanceTerm(k, chances[k]));
  });
  const p = paths(shares, chances);
  const r = p[0] + p[1] + p[2];
  return {
    result: { label, value: r, text: f4(r), tag },
    expr,
    note: `Ścieżki drzewa: ${f4(p[0])} + ${f4(p[1])} + ${f4(p[2])} = ${f4(r)}, czyli ${pct2(r)} sesji.`,
  };
}

const crashesSumFormula = (t: Tally, label: string): LiveFormula => ({
  result: { label, value: t.total, text: fmtInt(t.total), tag: 'awaria' },
  expr: [0, 1, 2].flatMap((k) => [...(k > 0 ? ['+'] : []), { label: `awarie na ${HW_LOC[k]}`, value: t.crashes[k], text: fmtInt(t.crashes[k]), tag: `awaria-${HW_ID[k]}` }]),
});

const rateFormula = (t: Tally, label: string): LiveFormula => ({
  result: { label, value: rateOf(t), text: f4(rateOf(t)), tag: 'awaria' },
  expr: [{ label: 'sesje z awarią', value: t.total, text: fmtInt(t.total), tag: 'awaria' }, '/', { label: 'wszystkie sesje', value: t.n, text: fmtInt(t.n), tag: 'sesje' }],
});

// ───────────────────────────── predykcje ─────────────────────────────

const SIMPLE = simpleMean();
const NOW = overall(SHARES_NOW);
const AFTER = overall(SHARES_AFTER);
const STRONG_ONLY = overall(SHARES_NOW, [CHANCES[0], CHANCES[1], STRONG_FIXED]);
/** Szanse w procentach jako napis „27%, 14% i 7%”. */
const CHANCES_PCT = fmtList(CHANCES.map((c) => pct0(c)));

const predictSimple: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_SIMPLE,
  title: 'średnia z trzech odsetków bez wag',
  prompt: `Szanse awarii w grupach to ${CHANCES_PCT}. **Ile wyjdzie, jeśli uśrednisz te trzy odsetki zwyczajnie, bez wag?** Wpisz wynik w procentach. Potem porównasz go z wynikiem ogólnym.`,
  input: { type: 'number', min: 0, max: 30, step: 0.01, unit: '%', format: (v) => `${fmtFixed(v, 2).replace(/,00$/, '')}%` },
  hints: [
    'Średnia prosta: dodaj trzy liczby i podziel przez to, ile ich jest.',
    `Suma trzech odsetków to ${pct0(CHANCES[0] + CHANCES[1] + CHANCES[2])}.`,
    `${pct0(CHANCES[0] + CHANCES[1] + CHANCES[2])} / ${fmtInt(CHANCES.length)} = ${pct0(SIMPLE)}.`,
  ],
  explanation: 'Średnia prosta traktuje każdą grupę tak samo, niezależnie od tego, ile ma sesji.',
  reveal(answer) {
    const a = Number(answer);
    const miss = Math.abs(a - SIMPLE * 100);
    const verdict = miss <= 0.5 ? 'trafione' : miss <= 2 ? 'blisko' : 'daleko';
    const wroteTotal = Math.abs(a - NOW * 100) < 0.05;
    const comment = wroteTotal
      ? `${pct2(NOW)} to wynik ogólny, a on już ma wagi. Bez wag wychodzi ${pct2(SIMPLE)} — o ${punkty((SIMPLE - NOW) * 100)} więcej. Różnicę robią udziały grup.`
      : verdict === 'trafione'
        ? `Średnia prosta to ${pct2(SIMPLE)}, a wynik ogólny ${pct2(NOW)}. Nie zgadzają się, bo słaby sprzęt z najwyższym odsetkiem to tylko ${pct0(SHARES_NOW[0])} sesji, a średnia prosta liczy go jak jedną trzecią.`
        : `Średnia prosta to (${CHANCES.map((c) => pct0(c)).join(' + ')}) / ${fmtInt(CHANCES.length)} = ${pct2(SIMPLE)}. Wynik ogólny ${pct2(NOW)} jest od niej niższy: liczy się, ile sesji ma każda grupa.`;
    return { truthText: pct0(SIMPLE), verdict, comment };
  },
  samples: { correct: SIMPLE * 100, wrong: NOW * 100 },
};

const MIX_OPTIONS = [
  { id: 'wzrosnie', text: 'wzrośnie' },
  { id: 'spadnie', text: 'spadnie' },
  { id: 'bez-zmian', text: 'nie zmieni się' },
];
const mixTruth = (): string => (AFTER < NOW - 1e-12 ? 'spadnie' : AFTER > NOW + 1e-12 ? 'wzrosnie' : 'bez-zmian');

const predictMix: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_MIX,
  title: 'ogólny odsetek po zmianie składu',
  prompt: `Marketing zmienia skład sprzętu na ${mixText(SHARES_AFTER)} (słaby / średni / mocny). Szanse awarii w każdej grupie zostają takie same. **Co stanie się z ogólnym odsetkiem awarii?**`,
  input: { type: 'choice', options: MIX_OPTIONS },
  hints: [
    'Ogólny odsetek to średnia ważona odsetków grup. Pomyśl, które wagi rosną, a które maleją.',
    'Przybywa mocnego sprzętu, który ma najniższy odsetek awarii, a ubywa słabego, który ma najwyższy.',
    'Waga przesuwa się od grupy z wysokim odsetkiem do grupy z niskim, więc średnia ważona idzie w stronę niskiego odsetka.',
  ],
  explanation: 'Ogólny odsetek zależy od składu, nawet gdy żadna grupa się nie zmienia.',
  reveal(answer) {
    const truth = mixTruth();
    const text = MIX_OPTIONS.find((o) => o.id === truth)!.text;
    const ok = answer === truth;
    const comment = ok
      ? `Tak: ${pct2(NOW)} → ${pct2(AFTER)}. Ani jedna grupa nie stała się stabilniejsza — zmieniły się tylko wagi.`
      : answer === 'bez-zmian'
        ? `Intuicja „grupy się nie zmieniły, więc wynik też nie” pomija wagi. Wynik ogólny to średnia ważona, a wagi się zmieniły: ${pct2(NOW)} → ${pct2(AFTER)}.`
        : `Przybywa sesji z grupy o najniższym odsetku awarii, więc średnia ważona idzie w dół: ${pct2(NOW)} → ${pct2(AFTER)}.`;
    return { truthText: `${text} (${pct2(NOW)} → ${pct2(AFTER)})`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: mixTruth(), wrong: 'bez-zmian' },
};

// ───────────────────────────── kroki ─────────────────────────────

/** Skład z suwaków kroku 6 (w innych krokach silnik podaje wartości domyślne). */
function sliderShares(env: Env): { shares: PerHardware; clipped: boolean } {
  return composeShares(num(env.params.slaby, SHARES_AFTER[0]), num(env.params.mocny, SHARES_AFTER[2]));
}

function withMix(s: State, env: Env, phase: Phase, c: { shares: PerHardware; clipped: boolean }): State {
  const w = drawWorld(env, c.shares);
  return { ...s, phase, mix: { shares: c.shares, clipped: c.clipped, hw: w.hw, crash: w.crash } };
}

const steps: Array<Step<State>> = [
  {
    id: 'dashboard',
    title: 'Liczba z dashboardu',
    what: (s) => {
      const t = tally(baseWorld(s));
      return `Kolorujemy pas wszystkich ${sesji(t.n)} z tygodnia: ${fmtInt(t.total)} z awarią są pomarańczowe, reszta niebieska. Dashboard pokazuje z tego jedną liczbę: ${pct2(rateOf(t))} sesji z awarią. Z prawej ta sama liczba stoi jako kreska wyniku ogólnego na osi odsetka awarii.`;
    },
    why: () =>
      'To jest liczba, którą chcemy zrozumieć. Sama nie mówi, skąd się wzięła: czy awarie rozkładają się równo, czy siedzą w jednej grupie sprzętu. Dlatego w następnym kroku rozbijemy pas według klasy sprzętu.',
    formulas: (s) => [rateFormula(tally(baseWorld(s)), 'szansa awarii')],
    apply: (s) => ({ ...s, phase: 'dashboard' }),
  },
  {
    id: 'sklad',
    title: 'Pierwsze gałęzie: skład',
    what: (s) => {
      const t = tally(baseWorld(s));
      return `Pas wszystkich sesji rozpada się na trzy grupy według klasy sprzętu: ${fmtList([0, 1, 2].map((k) => `${HW_NAMES[k]} ${fmtInt(t.sizes[k])}`))}. Szerokość pasa grupy odpowiada liczbie jej sesji. Gałęzie od góry to pierwszy poziom [[drzewo prawdopodobieństwa|drzewa]]: niosą udziały grup ${fmtList(SHARES_NOW.map((x) => `× ${f2(x)}`))}.`;
    },
    why: () =>
      `Udziały sumują się do 1, bo każda sesja ma dokładnie jedną klasę sprzętu: nikt nie zostaje poza grupami i nikt nie jest w dwóch naraz. Taki układ to [[podział na grupy]] (partition). Drzewo da dobry wynik tylko wtedy, gdy gałęzie tworzą podział. W następnym kroku policzymy awarie osobno w każdej grupie.`,
    formulas: (s) => {
      const t = tally(baseWorld(s));
      return [
        ...[0, 1, 2].map(
          (k): LiveFormula => ({
            result: { label: `sesje na ${HW_LOC[k]}`, value: t.sizes[k], text: fmtInt(t.sizes[k]), tag: HW_ID[k] },
            expr: [{ label: 'wszystkie sesje', value: t.n, text: fmtInt(t.n), tag: 'sesje' }, '×', shareTerm(k, SHARES_NOW[k])],
          }),
        ),
        {
          result: { label: 'suma udziałów', value: SHARES_NOW[0] + SHARES_NOW[1] + SHARES_NOW[2], text: f2(SHARES_NOW[0] + SHARES_NOW[1] + SHARES_NOW[2]) },
          expr: [shareTerm(0, SHARES_NOW[0]), '+', shareTerm(1, SHARES_NOW[1]), '+', shareTerm(2, SHARES_NOW[2])],
        },
      ];
    },
    apply: (s) => withView({ ...s, phase: 'sklad' }),
    animate: { duration: 3, lead: 'Rozdzielamy sesje według klasy sprzętu.', frame: animated((prev, next) => startFrom(prev, next, 'groups')) },
  },
  {
    id: 'szanse',
    title: 'Drugie gałęzie: szanse w grupach',
    what: (s) => {
      const t = tally(baseWorld(s));
      return `W każdym pasie grupy awarie stoją z lewej: ${fmtList([0, 1, 2].map((k) => `${HW_NAMES[k]} sprzęt ${fmtInt(t.crashes[k])} z ${fmtInt(t.sizes[k])}`))}. Druga gałąź każdej grupy niesie szansę awarii w tej grupie: ${fmtList(CHANCES.map((c) => `× ${f2(c)}`))}. Z prawej pojawiły się kropki grup na osi odsetka awarii.`;
    },
    why: () => {
      const p = paths(SHARES_NOW, CHANCES);
      return `Te ${CHANCES_PCT} to szanse warunkowe z lekcji 2.4: [[prawdopodobieństwo warunkowe|szansa awarii pod warunkiem]] klasy sprzętu, liczona tylko wśród sesji tej klasy. Każda ścieżka od góry drzewa do awarii to „i”: na przykład słaby sprzęt i awaria. Jaką część wszystkich sesji stanowi taka ścieżka? Iloczyn jej gałęzi: ${f2(SHARES_NOW[0])} × ${f2(CHANCES[0])} = ${f4(p[0])}. W następnym kroku zbierzemy trzy ścieżki z powrotem w jedną liczbę.`;
    },
    formulas: (s) => {
      const t = tally(baseWorld(s));
      const p = paths(SHARES_NOW, CHANCES);
      return [
        ...[0, 1, 2].map(
          (k): LiveFormula => ({
            result: { label: `awarie na ${HW_LOC[k]}`, value: t.crashes[k], text: fmtInt(t.crashes[k]), tag: `awaria-${HW_ID[k]}` },
            expr: [{ label: `sesje na ${HW_LOC[k]}`, value: t.sizes[k], text: fmtInt(t.sizes[k]), tag: HW_ID[k] }, '×', chanceTerm(k)],
          }),
        ),
        {
          result: { label: 'ścieżka „słaby sprzęt i awaria”', value: p[0], text: f4(p[0]), tag: 'awaria-slaby' },
          expr: [shareTerm(0, SHARES_NOW[0]), '×', chanceTerm(0)],
          note: `Sprawdzenie na klockach: ${fmtInt(t.crashes[0])} / ${fmtInt(t.n)} = ${f4(t.crashes[0] / t.n)}.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'szanse' }),
  },
  {
    id: 'zlozenie',
    title: 'Złożenie z powrotem',
    what: (s) => {
      const t = tally(baseWorld(s));
      return `Awarie zjeżdżają z trzech grup i układają się w jeden pas: ${t.crashes.map((c) => fmtInt(c)).join(' + ')} = ${fmtInt(t.total)}. Cienkie przerwy dzielą pas po grupach. To te same ${awarii(t.total)}, od których zaczęliśmy w kroku ${krok('dashboard')}.`;
    },
    why: () =>
      'Ogólna szansa nie jest osobną liczbą. Jest zbudowana z grup: dodajemy ścieżki drzewa, a każda ścieżka to udział grupy razy szansa awarii w tej grupie. Ta reguła to [[prawdopodobieństwo całkowite]] (law of total probability). Dzięki niej ogólny odsetek da się policzyć z samych udziałów i szans w grupach, bez patrzenia na pojedyncze sesje. W następnym kroku sprawdzimy, jakim rodzajem średniej jest ta suma.',
    formulas: (s) => {
      const t = tally(baseWorld(s));
      return [
        { ...totalFormula(SHARES_NOW, CHANCES, 'szansa awarii'), note: `Ścieżki drzewa: ${paths(SHARES_NOW, CHANCES).map(f4).join(' + ')} = ${f4(NOW)}. Na klockach to samo: ${fmtInt(t.total)} / ${fmtInt(t.n)} = ${f4(rateOf(t))}.` },
        crashesSumFormula(t, 'wszystkie awarie'),
      ];
    },
    apply: (s) => withView({ ...s, phase: 'zlozenie' }),
    animate: { duration: 3, lead: 'Zbieramy awarie ze wszystkich grup w jeden pas.', frame: animated((prev, next) => startFrom(prev, next, 'crash')) },
  },
  {
    id: 'wazona',
    title: 'To jest średnia ważona',
    what: () => {
      const order = [0, 1, 2].sort((a, b) => CHANCES[a] - CHANCES[b]);
      return `Patrzymy na wykres z prawej. Kropki grup stoją na wysokości ich odsetków awarii: ${fmtList(order.map((k) => pct0(CHANCES[k])))}. Pole kropki odpowiada udziałowi grupy. Wynik ogólny ${pct2(NOW)} leży między najniższym a najwyższym odsetkiem, bliżej dużych kropek. Przerywana kreska to średnia prosta z trzech odsetków: ${pct2(SIMPLE)}.`;
    },
    why: () =>
      `Wynik ogólny to średnia odsetków grup, w której każda grupa waży tyle, ile wynosi jej udział. To średnia ważona (weighted average) z lekcji 1.13; wagami są udziały grup. Średnia prosta daje każdej grupie jedną trzecią, tak jakby słabego sprzętu było tyle samo co średniego. Słabego jest tylko ${pct0(SHARES_NOW[0])}, więc jego wysokie ${pct0(CHANCES[0])} waży mniej i wynik ogólny (${pct2(NOW)}) wychodzi niżej niż średnia prosta (${pct2(SIMPLE)}). Skoro wynik zależy od wag, sama zmiana wag musi go przesunąć — to sprawdzimy w następnym kroku.`,
    formulas: () => [
      totalFormula(SHARES_NOW, CHANCES, 'średnia ważona odsetków'),
      {
        result: { label: 'średnia prosta', value: SIMPLE, text: f4(SIMPLE), tag: 'prosta' },
        expr: ['(', chanceTerm(0), '+', chanceTerm(1), '+', chanceTerm(2), ')', '/', { label: 'liczba grup', value: CHANCES.length, text: fmtInt(CHANCES.length) }],
        note: `Średnia prosta to ${pct2(SIMPLE)}, a ogólny odsetek awarii to ${pct2(NOW)}. Bez wag wynik jest zły.`,
      },
    ],
    predict: predictSimple,
    apply: (s) => ({ ...s, phase: 'wazona' }),
  },
  {
    id: 'zmiana',
    title: 'Zmiana składu',
    what: (s) => {
      const m = s.mix!;
      const t = tally(shownWorld(s));
      const t0 = tally(baseWorld(s));
      const band = t.total < t0.total ? 'się skraca' : t.total > t0.total ? 'się wydłuża' : 'ma tę samą długość';
      const clip = m.clipped ? ` Suwaki dawały razem ponad 100%, więc mocny sprzęt dostał tylko resztę: ${pct0(m.shares[2])}.` : '';
      return `Zmieniamy skład sprzętu na ${mixText(m.shares)} (słaby / średni / mocny). Szanse awarii w grupach zostają te same. Pasy grup zmieniają szerokość, a pas wszystkich awarii ${band}${t.total === t0.total ? '' : `: ${awarii(t.total)} zamiast ${fmtInt(t0.total)}`}. Suwakami pod kartą ustawisz inny skład; startują od składu z kampanii marketingu.${clip}`;
    },
    why: (s) => {
      const r = overall(s.mix!.shares);
      const d = r - NOW;
      const fix = NOW - STRONG_ONLY;
      const dir = Math.abs(d) < 1e-9 ? `zostaje na ${pct2(NOW)}` : `${d < 0 ? 'spada' : 'rośnie'} z ${pct2(NOW)} do ${pct2(r)}, czyli o ${punkty(Math.abs(d) * 100)}`;
      const cmp =
        Math.abs(d) < 1e-9
          ? 'Skład wrócił do wyjściowego, więc i wynik ogólny stoi.'
          : Math.abs(d) > fix + 1e-9
            ? 'Sama zmiana składu porusza tu ogólną liczbę mocniej niż prawdziwa poprawa w grupie.'
            : 'Tu zmiana składu jest mniejsza niż efekt prawdziwej poprawy, ale ma zupełnie inną przyczynę: żadna grupa się nie zmieniła.';
      return `Żadna grupa nie zmieniła stabilności, a ogólny odsetek ${dir}. Dla porównania: prawdziwa poprawa mocnego sprzętu z ${pct0(CHANCES[2])} do ${pct0(STRONG_FIXED)} przy starym składzie daje ${pct2(STRONG_ONLY)}, czyli spadek o ${punkty(fix * 100)}. ${cmp} Zmiana ogólnej liczby wynikająca tylko ze zmiany udziałów grup to [[efekt składu]] (composition effect). W ostatnim kroku odpowiemy na pytanie z początku.`;
    },
    formulas: (s) => {
      const r = overall(s.mix!.shares);
      return [
        totalFormula(s.mix!.shares, CHANCES, 'szansa awarii po zmianie składu'),
        {
          ...totalFormula(SHARES_NOW, [CHANCES[0], CHANCES[1], STRONG_FIXED], 'dla porównania: stary skład, mocny sprzęt poprawiony', 'przed'),
          note: `Tylko ostatnia szansa jest inna (${f2(STRONG_FIXED)} zamiast ${f2(CHANCES[2])}). Ścieżki: ${paths(SHARES_NOW, [CHANCES[0], CHANCES[1], STRONG_FIXED]).map(f4).join(' + ')} = ${f4(STRONG_ONLY)}.`,
        },
        {
          result: { label: 'zmiana ogólnego odsetka', value: r - NOW, text: fmtFixed(r - NOW, 4), tag: 'wynik' },
          expr: [
            { label: 'po zmianie składu', value: r, text: f4(r), tag: 'wynik' },
            '−',
            { label: 'przed zmianą', value: NOW, text: f4(NOW), tag: 'przed' },
          ],
        },
      ];
    },
    predict: predictMix,
    controls: ['slaby', 'mocny'],
    apply: (s, env) => withView(withMix(s, env, 'zmiana', sliderShares(env))),
    animate: { duration: 3, lead: 'Zmieniamy skład sprzętu; szanse w grupach zostają bez zmian.', frame: animated((prev) => view(prev)) },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const t = tally(shownWorld(s));
      return `Przy składzie z kampanii (${mixText(SHARES_AFTER)}) i tych samych szansach w grupach w przyszłym miesiącu awarię będzie miało ok. ${pct2(rateOf(t))} sesji: ${fmtInt(t.total)} na ${fmtInt(t.n)}. To spadek o ${punkty((NOW - rateOf(t)) * 100)}. Żadna klasa sprzętu nie stała się przy tym stabilniejsza.`;
    },
    why: () =>
      'Spadek ogólnego odsetka sam niczego nie dowodzi. Zanim ogłosisz, że gra jest stabilniejsza, porównaj szanse awarii w każdej grupie osobno albo przelicz wynik „po” na skład „przed”. Wyrównywanie składu rozwija lekcja 11.11, a rozkład zmiany metryki na część „skład” i część „grupy” — lekcja 11.12.',
    formulas: (s) => {
      const t = tally(shownWorld(s));
      return [
        crashesSumFormula(t, 'awarie po kampanii'),
        rateFormula(t, 'szansa awarii po kampanii'),
        {
          result: { label: 'spadek w punktach procentowych', value: (NOW - rateOf(t)) * 100, text: fmtFixed((NOW - rateOf(t)) * 100, 2), tag: 'wynik' },
          expr: [
            { label: 'odsetek przed (w procentach)', value: NOW * 100, text: fmtFixed(NOW * 100, 2), tag: 'przed' },
            '−',
            { label: 'odsetek po (w procentach)', value: rateOf(t) * 100, text: fmtFixed(rateOf(t) * 100, 2), tag: 'wynik' },
          ],
        },
      ];
    },
    apply: (s, env) => withMix(s, env, 'odpowiedz', { shares: [...SHARES_AFTER], clipped: false }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.5: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (ziarna 1–40): awarie w pasie wszystkich sesji rozłożone najrówniej — w każdej z dziesięciu porcji po 200 sesji jest ich 26–35 (tests/lessons/2.5.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_2_5 = 10;

const lesson: Lesson<State> = {
  id: '2.5',
  title: 'Skąd się bierze ogólny odsetek awarii?',
  part: 2,
  level: 'rdzeń',
  requires: ['2.4'],
  defaultSeed: DEFAULT_SEED_2_5,
  question: (s) => {
    const t = tally(baseWorld(s));
    const groups = [0, 1, 2].map((k) => `${pct0(SHARES_NOW[k])} ${HW_NAMES[k]} (awaria w ${pct0(CHANCES[k])} sesji)`);
    return `W tym tygodniu awarię miało **${fmtInt(t.total)} z ${fmtInt(t.n)}** sesji (${pct2(rateOf(t))}). Sprzęt: ${fmtList(groups)}. Marketing ściąga graczy z mocnym sprzętem: w przyszłym miesiącu skład ma wynosić **${mixText(SHARES_AFTER)}**. Jaki będzie ogólny odsetek awarii, jeśli w żadnej klasie sprzętu nic się nie zmieni — i czy spadek będzie znaczył, że gra stała się stabilniejsza?`;
  },
  params: [
    { id: 'slaby', label: 'Udział słabego sprzętu', help: 'Średni sprzęt dostaje resztę do 100%.', kind: 'slider', default: SHARES_AFTER[0], min: 0, max: 1, step: SHARE_STEP, format: (v) => pct0(v) },
    { id: 'mocny', label: 'Udział mocnego sprzętu', help: 'Gdy razem ze słabym przekracza 100%, dostaje tylko resztę.', kind: 'slider', default: SHARES_AFTER[2], min: 0, max: 1, step: SHARE_STEP, format: (v) => pct0(v) },
  ],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
