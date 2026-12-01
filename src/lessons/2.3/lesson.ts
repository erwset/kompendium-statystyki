/**
 * LEKCJA 2.3 „Reguły: nie, lub, i” — pola na kwadracie jednostkowym.
 *
 * Układ plików lekcji:
 *   model.ts   — stałe dnia, układ kwadratu, flagi sesji z generatora, granice z samych odsetków,
 *   scene.ts   — klocki kwadratu, obwódka części wspólnej, pasek wyniku, podpisy,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — hasła słownika tej lekcji.
 *
 * Stan = faza + położenie prostokąta błędu + surowe flagi sesji (1/0). Liczby we wzorach i tekstach są liczone
 * z flag; scena układa klocki według pól i przypisuje do nich sesje tej samej kategorii (opis po najechaniu).
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct, verbFor } from '../../engine/format';
import { lerp, phase } from '../../engine/anim';
import type { Env, FormulaTerm, LabelItem, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  CLIP_COLS,
  COLS,
  C_DATA,
  C_DISJOINT,
  C_MAX,
  DAY,
  RANGE_HIT,
  RANGE_INPUT,
  RANGE_NEAR,
  ROWS,
  STEP_ORDER,
  STREAM_MAIN,
  UNION_HIT,
  UNION_NEAR,
  bounds,
  drawDay,
  flagCounts,
  layoutAt,
  layoutCounts,
  overlapAt,
  sessionForBlock,
  stepNo,
  type Category,
  type Counts,
  type DayFlags,
  type StepId,
} from './model';
import { BAR_LABEL_X, DAY_TITLE, barTop, buildScene, eventSegments, sesji, sz, type BarSegment, type EventTag, type Reveal } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  /** Pierwsza kolumna prostokąta błędu. */
  c: number;
  /** Flagi sesji świata, w którym część wspólna pasuje do położenia prostokąta. */
  day: DayFlags;
}

export const PREDICT_UNION = '2.3-p-lub';
export const PREDICT_AND = '2.3-p-i';

/** Świat dla położenia c: te same przycięcia, błędy rozdane tak, żeby część wspólna pasowała do pola. */
const dayAt = (env: Env, c: number): DayFlags => drawDay(env.rng(STREAM_MAIN), overlapAt(c));

function setup(env: Env): State {
  return { phase: 'pytanie', c: C_DATA, day: dayAt(env, C_DATA) };
}

function sliderC(env: Env): number {
  const v = env.params.c;
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(C_MAX, Math.max(0, Math.round(v))) : C_DATA;
}

export const countsOf = (s: State): Counts => flagCounts(s.day);
const share = (n: number, c: Counts): number => n / c.all;
const krok = (id: StepId): string => fmtInt(stepNo(id));
/** Biernik przy kolumnach: „15 kolumn”, „3 kolumny”, „1 kolumnę”. */
const kolumn = (n: number): string => fmtCount(n, 'kolumnę', 'kolumny', 'kolumn');

// ───────────────────────────── obraz ─────────────────────────────

const REVEAL: Record<Phase, Reveal> = {
  pytanie: 'nic',
  kwadrat: 'nic',
  przyciecie: 'przyciecie',
  nie: 'przyciecie',
  rozlaczne: 'oba',
  lub: 'oba',
  i: 'oba',
  czyste: 'oba',
  granica: 'oba',
};

const EVENT: Record<Phase, EventTag | 'wszystkie' | null> = {
  pytanie: null,
  kwadrat: 'wszystkie',
  przyciecie: 'przyciecie',
  nie: 'nie-przyciecie',
  rozlaczne: 'lub',
  lub: 'lub',
  i: 'oba',
  czyste: 'zadne',
  granica: 'lub',
};

const build = buildScene;

/** Trzy segmenty paska o stałych kluczach: część z przycięciem, bez przycięcia, kawałek „ponad” (granica sumy). */
function segmentsFor(ev: EventTag | 'wszystkie' | null, c: Counts, extra = 0): BarSegment[] {
  const base = ev === null ? eventSegments('wszystkie', c).map((s) => ({ ...s, n: 0 })) : eventSegments(ev, c);
  return [...base, { key: 'pasek-granica', n: extra, color: 'accent', opacity: 0.45, tags: ['lub', 'oba'], info: `${sesji(extra)} policzone drugi raz` }];
}

function caption(s: State, c: Counts): string {
  switch (s.phase) {
    case 'pytanie':
      return `${sesji(c.all)} jednego dnia jako szare klocki. Nic jeszcze nie jest zaznaczone.`;
    case 'kwadrat':
      return 'Cały kwadrat to cały dzień, czyli pole 1. Pasek z prawej ma pełną długość — też pole 1.';
    case 'przyciecie':
      return 'Pomarańczowy pas z lewej: sesje z przycięciem. Pasek z prawej: pole pasa.';
    case 'nie':
      return 'Wyróżniona niebieska część: sesje bez przycięcia, czyli reszta kwadratu.';
    case 'rozlaczne':
      return 'Prostokąt lampek (błędy) leży całkiem poza pomarańczowym pasem. Wyróżnione: pas i prostokąt razem.';
    case 'lub':
      return 'Część prostokąta lampek leży w pomarańczowym pasie (obwódka). Wyróżnione: wszystkie sesje z przycięciem lub błędem.';
    case 'i':
      return 'Wyróżnione: sesje z oboma problemami (w obwódce). Pasek pokazuje ich pole.';
    case 'czyste':
      return 'Wyróżnione: niebieskie klocki bez lampki, czyli sesje bez żadnego problemu.';
    case 'granica':
      return 'Pasek: sesje „lub” i nad nimi przezroczysty kawałek — tyle dodałoby samo dodawanie szans.';
  }
}

function view(s: State, _env: Env): SceneSpec {
  const c = countsOf(s);
  const L = layoutAt(s.c);
  const reveal = REVEAL[s.phase];
  const ev = EVENT[s.phase];
  const map = sessionForBlock(L, s.day);
  const extra = s.phase === 'granica' ? c.both : 0;
  const segments = segmentsFor(ev, c, extra);
  const n = ev === null ? null : segments[0].n + segments[1].n;
  const extraLabels: LabelItem[] = [];
  if (s.phase === 'granica') {
    extraLabels.push({ key: 'granica', pos: [BAR_LABEL_X, 0.1, barTop(c.clip + c.err) - 0.4], text: `granica: ${fmtInt(c.clip + c.err)}`, style: 'normal', color: 'accent', anchor: 'left', tags: ['oba'], keepLit: true });
  }
  return build({
    L,
    reveal,
    sessionOf: (b) => map[b],
    emphasize: ev === null || ev === 'wszystkie' ? null : [ev],
    segments,
    barN: n,
    barTags: ev === null || ev === 'wszystkie' ? ['sesje'] : [ev],
    title: s.phase === 'pytanie' ? `${sesji(c.all)} jednego dnia` : DAY_TITLE,
    caption: caption(s, c),
    extraLabels,
  });
}

// ───────────────────────────── animacje ─────────────────────────────

/** Liczby z pól dla położenia c (klatki animacji nie losują sesji). */
const countsCache = new Map<number, Counts>();
function countsAt(c: number): Counts {
  let v = countsCache.get(c);
  if (!v) {
    v = layoutCounts(layoutAt(c));
    countsCache.set(c, v);
  }
  return v;
}

/**
 * Krok 5: prostokąt wraca z kolumny 15 na kolumnę z danych; pasek liczy dwie warstwy (pas + cały prostokąt),
 * a część wspólna, liczona w nich dwa razy, miga i na końcu „opada” (znika z paska).
 */
function unionFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const MOVE = 0.3;
  const BLINK = 0.7;
  const c = Math.round(lerp(prev.c, next.c, phase(t, 0, MOVE)));
  const k = countsAt(c);
  const drop = phase(t, BLINK, 1);
  const double = Math.round(k.both * (1 - drop));
  const blinking = t > MOVE && t < BLINK && Math.sin(((t - MOVE) / (BLINK - MOVE)) * Math.PI * 4) > 0;
  const segments: BarSegment[] = [
    { key: 'pasek-a', n: k.clip, color: 'orange', tags: ['lub'] },
    { key: 'pasek-b', n: k.err - k.both, color: 'blue', tags: ['lub'] },
    { key: 'pasek-granica', n: double, color: 'accent', opacity: 0.45, tags: ['lub', 'oba'] },
  ];
  return build({
    L: layoutAt(c),
    reveal: 'oba',
    ...(blinking ? { color: (cat: Category) => (cat === 'oba' ? ('accent' as const) : undefined) } : {}),
    emphasize: ['lub'],
    segments,
    barN: k.union + double,
    barTags: ['lub'],
    title: DAY_TITLE,
    caption: t < BLINK ? 'Warstwa przycięć i na niej warstwa błędów: sesje w obwódce są w obu warstwach naraz.' : 'Druga warstwa części wspólnej opada: każdą sesję liczymy raz.',
  });
}

/** Krok 6: prostokąt jeździ po kwadracie (od miejsca z danych do lewej krawędzi, potem poza pas i do suwaka). */
function sweepFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev, env);
  if (t >= 1) return view(next, env);
  const stops = [prev.c, 0, C_DISJOINT, next.c];
  const lens = stops.slice(1).map((v, i) => Math.abs(v - stops[i]) || 1);
  const total = lens.reduce((a, b) => a + b, 0);
  let acc = 0;
  let c = next.c;
  for (let i = 0; i < lens.length; i++) {
    const a = acc / total;
    const b = (acc + lens[i]) / total;
    if (t <= b) {
      c = Math.round(lerp(stops[i], stops[i + 1], (t - a) / (b - a)));
      break;
    }
    acc += lens[i];
  }
  const k = countsAt(c);
  return build({
    L: layoutAt(c),
    reveal: 'oba',
    emphasize: ['oba'],
    segments: segmentsFor('oba', k),
    barN: k.both,
    barTags: ['oba'],
    title: DAY_TITLE,
    caption: 'Prostokąt błędów jedzie po kwadracie. Pas przycięcia i liczba lampek stoją w miejscu, zmienia się tylko część wspólna.',
  });
}

// ───────────────────────────── wzory ─────────────────────────────

const allTerm = (c: Counts): FormulaTerm => ({ label: 'wszystkie sesje', value: c.all, text: fmtInt(c.all), tag: 'sesje' });
const clipTerm = (c: Counts): FormulaTerm => ({ label: 'szansa przycięcia', value: share(c.clip, c), text: sz(share(c.clip, c)), tag: 'przyciecie' });
const errTerm = (c: Counts): FormulaTerm => ({ label: 'szansa błędu', value: share(c.err, c), text: sz(share(c.err, c)), tag: 'blad' });
const bothTerm = (c: Counts): FormulaTerm => ({ label: 'szansa obu', value: share(c.both, c), text: sz(share(c.both, c)), tag: 'oba' });
const unionTerm = (c: Counts, label = 'szansa (przycięcie lub błąd)'): FormulaTerm => ({ label, value: share(c.union, c), text: sz(share(c.union, c)), tag: 'lub' });
const countTerm = (label: string, n: number, tag: string): FormulaTerm => ({ label, value: n, text: fmtInt(n), tag });

function shareFormula(label: string, n: number, nLabel: string, tag: string, c: Counts): LiveFormula {
  return {
    result: { label, value: share(n, c), text: sz(share(n, c)), tag },
    expr: [countTerm(nLabel, n, tag), '/', allTerm(c)],
  };
}

/** „lub” z reguły dodawania (wartość z flag — zgadza się z rachunkiem, bo szanse są wielokrotnościami 0,01). */
function additionFormula(c: Counts): LiveFormula {
  return {
    result: unionTerm(c),
    expr: [clipTerm(c), '+', errTerm(c), '−', bothTerm(c)],
    note: `To ${sesji(c.union)}: ${fmtInt(c.clip)} + ${fmtInt(c.err)} − ${fmtInt(c.both)} = ${fmtInt(c.union)}.`,
  };
}

// ───────────────────────────── predykcje ─────────────────────────────

const predictUnion: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_UNION,
  title: 'ile sesji miało błąd lub przycięcie',
  prompt: 'Prostokąt błędów wraca na miejsce z raportu: część lampek wpada w pomarańczowy pas. **Ile sesji miało błąd lub przycięcie?** Podaj liczbę sesji.',
  input: { type: 'number', min: 0, max: DAY.sessions, step: 1, unit: 'sesji', format: (v) => sesji(v) },
  hints: [
    'Policz klocki, które są pomarańczowe albo mają lampkę. Każdy klocek liczy się raz, nawet jeśli spełnia oba warunki.',
    'Pytanie podaje trzy liczby: przycięcia, błędy i sesje z oboma problemami. Sesje z oboma są i w pasie, i w prostokącie.',
    `sesje „lub” = przycięcia + błędy − sesje z oboma problemami = ${fmtInt(DAY.clips)} + ${fmtInt(DAY.errors)} − ${fmtInt(DAY.both)} = ${fmtInt(DAY.clips + DAY.errors - DAY.both)}.`,
  ],
  explanation: 'Sesje z oboma problemami siedzą w obu liczbach naraz. Po dodaniu przycięć i błędów trzeba je raz odjąć.',
  reveal(answer, state) {
    const c = countsOf(state as State);
    const a = Math.round(Number(answer));
    const miss = Math.abs(a - c.union);
    const verdict = miss <= UNION_HIT ? 'trafione' : miss <= UNION_NEAR ? 'blisko' : 'daleko';
    let comment: string;
    if (miss <= UNION_HIT) comment = `Tak: ${fmtInt(c.clip)} + ${fmtInt(c.err)} − ${fmtInt(c.both)} = ${fmtInt(c.union)}. Sesje z oboma problemami policzone raz.`;
    else if (Math.abs(a - (c.clip + c.err)) <= UNION_HIT)
      comment = `${fmtInt(c.clip + c.err)} to przycięcia plus błędy — tyle wyszło w kroku ${krok('rozlaczne')}, gdy prostokąt leżał poza pasem. Teraz ${sesji(c.both)} ${verbFor(c.both, 'stoi', 'stoją', 'stoi')} w obu warstwach naraz i dodawanie liczy je dwa razy.`;
    else if (a < c.clip) comment = `Mniej niż samych przycięć (${fmtInt(c.clip)}) być nie może: każda sesja z przycięciem należy do zdarzenia „lub”.`;
    else if (a > c.clip + c.err) comment = `Więcej niż przycięcia i błędy razem (${fmtInt(c.clip + c.err)}) być nie może: dodawanie daje najwyżej tyle.`;
    else comment = `Wynik leży między ${fmtInt(c.clip)} a ${fmtInt(c.clip + c.err)}, ale dokładnie: ${fmtInt(c.clip)} + ${fmtInt(c.err)} − ${fmtInt(c.both)} = ${fmtInt(c.union)}.`;
    return { truthText: sesji(c.union), verdict, comment };
  },
  samples: { correct: DAY.clips + DAY.errors - DAY.both, wrong: DAY.clips + DAY.errors },
};

const predictAnd: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_AND,
  title: 'w jakim zakresie leży szansa obu problemów',
  prompt: `Załóż, że raport podaje tylko szansę przycięcia i szansę błędu, bez części wspólnej. **W jakim zakresie może leżeć szansa, że sesja miała oba problemy?** Ustaw oba końce zakresu.`,
  input: { type: 'range', min: RANGE_INPUT.min, max: RANGE_INPUT.max, step: RANGE_INPUT.step, format: (v) => fmtPct(v, 1) },
  hints: [
    'Pomyśl o prostokącie lampek, który może leżeć w dowolnym miejscu kwadratu. Gdzie musi leżeć, żeby część wspólna była największa, a gdzie — żeby była najmniejsza?',
    'Część wspólna nie może mieć więcej sesji niż mniejsze z dwóch zdarzeń. A gdy prostokąt leży całkiem poza pasem, wspólnych sesji nie ma.',
    'Najmniej: prostokąt poza pasem, czyli 0. Najwięcej: cały prostokąt w pasie, czyli tyle, ile wynosi szansa błędu.',
  ],
  explanation: 'Z tych dwóch odsetków wynika tutaj tylko przedział: od 0 (zdarzenia rozłączne) do mniejszej z dwóch szans (jedno zdarzenie zawiera się w drugim). Konkretną wartość trzeba zmierzyć.',
  reveal(answer, state) {
    const c = countsOf(state as State);
    const b = bounds(share(c.clip, c), share(c.err, c));
    const [lo, hi] = Array.isArray(answer) ? [Number(answer[0]), Number(answer[1])] : [Number(answer), Number(answer)];
    const prod = share(c.clip, c) * share(c.err, c);
    const exact = Math.abs(lo - b.andLo) <= RANGE_HIT + 1e-9 && Math.abs(hi - b.andHi) <= RANGE_HIT + 1e-9;
    const near = lo <= b.andLo + RANGE_NEAR + 1e-9 && hi >= b.andHi - RANGE_NEAR - 1e-9;
    const verdict = exact ? 'trafione' : near ? 'blisko' : 'daleko';
    let comment: string;
    if (exact) comment = `Tak. Najmniej ${fmtPct(b.andLo)}, gdy prostokąt leży poza pasem; najwięcej ${fmtPct(b.andHi)}, gdy cały leży w pasie. Raport mówi ${fmtPct(share(c.both, c))} — to trzeba było zmierzyć.`;
    else if (hi - lo < RANGE_HIT && Math.abs(lo - prod) <= RANGE_HIT)
      comment = `${fmtPct(prod, 1)} to iloczyn ${sz(share(c.clip, c))} × ${sz(share(c.err, c))}. Tak wychodzi tylko w świecie, w którym problemy nie mają ze sobą związku. Suwak w tym kroku pokazuje, że część wspólna może wynosić od ${fmtPct(b.andLo)} do ${fmtPct(b.andHi)}.`;
    else if (hi > b.andHi + RANGE_HIT) comment = `Górny koniec za wysoko: więcej niż ${fmtPct(b.andHi)} sesji nie może mieć obu problemów, bo błąd ma tylko ${fmtPct(share(c.err, c))}.`;
    else comment = `Zakres jest za wąski. Przesuwaj prostokąt suwakiem: część wspólna idzie od ${fmtPct(b.andLo)} (poza pasem) do ${fmtPct(b.andHi)} (cały w pasie).`;
    return { truthText: `od ${fmtPct(b.andLo)} do ${fmtPct(b.andHi)}`, verdict, comment };
  },
  samples: { correct: [0, DAY.errors / DAY.sessions], wrong: [(DAY.clips * DAY.errors) / DAY.sessions ** 2, (DAY.clips * DAY.errors) / DAY.sessions ** 2] },
};

// ───────────────────────────── kroki ─────────────────────────────

const pct = (n: number, c: Counts): string => fmtPct(share(n, c));

const steps: Array<Step<State>> = [
  {
    id: 'kwadrat',
    title: 'Cały dzień jako kwadrat',
    what: (s) => {
      const c = countsOf(s);
      return `Każdy klocek to jedna sesja z raportu: ${fmtInt(c.all)} klocków w ${fmtInt(COLS)} kolumnach i ${fmtInt(ROWS)} rzędach. Cały kwadrat to cały dzień. Pasek z prawej ma pełną długość — też cały dzień. Szansę [[zdarzenie|zdarzenia]] (event) czytamy odtąd jako pole: szansa zdarzenia = sesje, w których zaszło / wszystkie sesje = pole zdarzenia na kwadracie.`;
    },
    why: (s) => {
      const c = countsOf(s);
      return `Zamiast liczyć procenty, porównujemy pola. Cały kwadrat ma pole 1 — to [[kwadrat jednostkowy]] (unit square). Jeden klocek ma pole 1 / ${fmtInt(c.all)}, więc pole zdarzenia to liczba jego sesji podzielona przez ${fmtInt(c.all)}. Położenie klocka nic nie znaczy, liczy się tylko, ile klocków zajmuje zdarzenie. W następnym kroku zaznaczymy pierwsze zdarzenie z pytania.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      return [{ result: { label: 'pole całego kwadratu', value: 1, text: '1', tag: 'sesje' }, expr: [allTerm(c), '/', allTerm(c)], note: 'Wszystkie sesje dnia podzielone przez wszystkie sesje dnia: cały dzień to szansa 1.' }];
    },
    apply: (s) => ({ ...s, phase: 'kwadrat' }),
  },
  {
    id: 'przyciecie',
    title: 'Przycięcie',
    what: (s) => {
      const c = countsOf(s);
      return `Zaznaczamy sesje z przycięciem przy wejściu do Tunelu: ${sesji(c.clip)}. Zajmują ${kolumn(c.clip / ROWS)} z lewej — ten pas robi się pomarańczowy, reszta kwadratu niebieska. Pasek z prawej skraca się do pola pasa.`;
    },
    why: (s) => {
      const c = countsOf(s);
      return `To pierwsze zdarzenie z pytania, zapisane jako pole: ${fmtInt(c.clip)} z ${fmtInt(c.all)} klocków to ${sz(share(c.clip, c))} kwadratu. Szansa i pole to ta sama liczba. Następny krok zajmie się resztą kwadratu, czyli sesjami bez przycięcia.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      return [shareFormula('szansa przycięcia', c.clip, 'sesje z przycięciem', 'przyciecie', c)];
    },
    apply: (s) => ({ ...s, phase: 'przyciecie' }),
  },
  {
    id: 'nie',
    title: '„Nie”',
    what: (s) => {
      const c = countsOf(s);
      return `Wyróżniamy niebieską część kwadratu: sesje bez przycięcia, ${sesji(c.all - c.clip)}. To [[zdarzenie przeciwne]] (complement): wszystko, co zostaje z kwadratu po zabraniu zdarzenia. Jego pole to reszta do 1.`;
    },
    why: () =>
      'Reszta do jedności to najtańszy rachunek: zamiast liczyć sesje bez przycięcia, odejmujesz od 1 to, co już znasz. Wróci w lekcji 2.6, gdzie „co najmniej raz” liczy się przez „ani razu”. Teraz dokładamy drugie zdarzenie z pytania — błąd.',
    formulas: (s) => {
      const c = countsOf(s);
      const no = share(c.all - c.clip, c);
      return [
        {
          result: { label: 'szansa braku przycięcia', value: no, text: sz(no), tag: 'nie-przyciecie' },
          expr: ['1', '−', clipTerm(c)],
          note: `To ${sesji(c.all - c.clip)}.`,
        },
        {
          result: { label: 'sesje bez przycięcia', value: c.all - c.clip, text: fmtInt(c.all - c.clip), tag: 'nie-przyciecie' },
          expr: [allTerm(c), '−', countTerm('sesje z przycięciem', c.clip, 'przyciecie')],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'nie' }),
  },
  {
    id: 'rozlaczne',
    title: '„Lub”, gdy zdarzenia się nie nakładają',
    what: (s) => {
      const c = countsOf(s);
      return `Załóżmy na chwilę, że żadna sesja nie miała obu problemów. Prostokąt sesji z błędem (${fmtInt(c.err)} lampek) kładziemy całkiem poza pomarańczowym pasem, od kolumny ${fmtInt(s.c)}. Wyróżniamy sesje z przycięciem lub błędem: pas i prostokąt razem, ${sesji(c.union)}.`;
    },
    why: () =>
      `Takie zdarzenia to [[zdarzenia rozłączne]] (disjoint events): nie mają ani jednej wspólnej sesji. Wtedy pola po prostu się dodają, bo każdy klocek liczymy raz. To jest warunek, przy którym dodawanie odsetków jest uczciwe. W prawdziwym raporcie ${fmtCount(DAY.both, 'sesja miała', 'sesje miały', 'sesji miało')} oba problemy — następny krok pokazuje, co to zmienia.`,
    formulas: (s) => {
      const c = countsOf(s);
      return [
        { result: unionTerm(c), expr: [clipTerm(c), '+', errTerm(c)], note: `To ${sesji(c.union)}: ${fmtInt(c.clip)} + ${fmtInt(c.err)} = ${fmtInt(c.union)}.` },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'rozlaczne', c: C_DISJOINT, day: dayAt(env, C_DISJOINT) }),
  },
  {
    id: 'lub',
    title: '„Lub” w prawdziwych danych',
    what: (s) => {
      const c = countsOf(s);
      return `Prostokąt wraca na miejsce z danych, od kolumny ${fmtInt(s.c)}: ${sesji(c.both)} z błędem ${verbFor(c.both, 'leży', 'leżą', 'leży')} w pomarańczowym pasie (obwódka). Liczymy sesje z przycięciem lub błędem dwiema warstwami: najpierw pas, na nim prostokąt. Sesje w obwódce są w obu warstwach naraz, więc jedną z tych warstw zdejmujemy. Zostaje ${sesji(c.union)}.`;
    },
    why: (s) => {
      const c = countsOf(s);
      return `Sesje z oboma problemami to [[część wspólna]] (intersection), a zdarzenie „przycięcie lub błąd” to [[suma zdarzeń]] (union). Dodając dwie szanse, część wspólną liczysz dwa razy — raz w przycięciach, raz w błędach — więc raz ją odejmujesz. To [[reguła dodawania]] (addition rule). Szansę części wspólnej (${sz(share(c.both, c))}) wzięliśmy z raportu. Następny krok sprawdza, czy dałoby się ją wyliczyć z dwóch pozostałych liczb.`;
    },
    formulas: (s) => [additionFormula(countsOf(s))],
    predict: predictUnion,
    apply: (s, env) => ({ ...s, phase: 'lub', c: C_DATA, day: dayAt(env, C_DATA) }),
    animate: {
      duration: 5,
      frame: unionFrame,
      lead: 'Przesuwamy prostokąt błędów na miejsce z raportu i liczymy sesje „lub” dwiema warstwami: najpierw pas przycięć, na nim prostokąt błędów.',
    },
  },
  {
    id: 'i',
    title: '„I” nie wynika z dwóch liczb',
    what: (s) => {
      const c = countsOf(s);
      const where =
        c.both === c.err
          ? 'Prostokąt leży cały w pasie: każda sesja z błędem ma też przycięcie, więc wspólnych jest najwięcej, ile się da.'
          : c.both === 0
            ? 'Prostokąt leży poza pasem: wspólnych sesji nie ma wcale.'
            : 'Prostokąt leży częściowo w pasie.';
      return `Przesuwaj suwak położenia prostokąta. Przycięć zawsze jest ${fmtInt(c.clip)}, błędów ${fmtInt(c.err)}. Zmienia się tylko część wspólna — teraz ${sesji(c.both)} — a z nią szansa „lub”: ${sz(share(c.union, c))}. ${where}`;
    },
    why: (s) => {
      const c = countsOf(s);
      const a = share(c.clip, c);
      const b = share(c.err, c);
      const bd = bounds(a, b);
      return `Dwie liczby z raportu, ${fmtPct(a)} i ${fmtPct(b)}, pasują do każdego położenia prostokąta. Część wspólna może więc mieć od ${fmtInt(bd.andLo * c.all)} do ${sesji(bd.andHi * c.all)}: szansa obu nie przekracza mniejszej z dwóch szans, a szansa „lub” nie spada poniżej większej. Szansę „i” trzeba **zmierzyć w danych** — w tym raporcie to ${sesji(DAY.both)}. Iloczyn ${sz(a)} × ${sz(b)} = ${fmtFixed(a * b, 3)} (${sesji(a * b * c.all)}) to tylko jeden z możliwych światów: ten, w którym problemy nie mają ze sobą związku. Ten świat opisuje lekcja 2.4.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      const a = share(c.clip, c);
      const b = share(c.err, c);
      return [
        shareFormula('szansa obu', c.both, 'sesje z oboma problemami', 'oba', c),
        { result: unionTerm(c), expr: [clipTerm(c), '+', errTerm(c), '−', bothTerm(c)] },
        { result: { label: 'najwyżej tyle może wynosić szansa obu', value: Math.min(a, b), text: sz(Math.min(a, b)), tag: 'oba' }, expr: ['mniejsza z dwóch:', clipTerm(c), 'i', errTerm(c)] },
        { result: { label: 'co najmniej tyle wynosi szansa „lub”', value: Math.max(a, b), text: sz(Math.max(a, b)), tag: 'lub' }, expr: ['większa z dwóch:', clipTerm(c), 'i', errTerm(c)] },
      ];
    },
    predict: predictAnd,
    controls: ['c'],
    apply: (s, env) => {
      const c = sliderC(env);
      return { ...s, phase: 'i', c, day: dayAt(env, c) };
    },
    animate: {
      duration: 5,
      frame: sweepFrame,
      lead: 'Przesuwamy prostokąt błędów po kwadracie: najpierw w lewo, potem całkiem poza pas. Patrz na obwódkę i na pasek.',
    },
  },
  {
    id: 'czyste',
    title: 'Sesje czyste — odpowiedź',
    what: (s) => {
      const c = countsOf(s);
      return `Prostokąt wraca na kolumnę ${fmtInt(s.c)}. Wyróżniamy niebieskie klocki bez lampki: sesje bez przycięcia i bez błędu, ${sesji(c.none)}. To zdarzenie przeciwne do „lub”.`;
    },
    why: (s) => {
      const c = countsOf(s);
      return `Odpowiedź dla kierownika: jakikolwiek problem ${verbFor(c.union, 'miała', 'miały', 'miało')} ${sesji(c.union)}, czyli ${sz(share(c.union, c))} wszystkich; całkiem ${verbFor(c.none, 'czysta była', 'czyste były', 'czystych było')} ${sesji(c.none)}, czyli ${sz(share(c.none, c))}. Czyste liczymy przez „nie” od „lub”, tak jak w kroku ${krok('nie')} sesje bez przycięcia. Sprawdzenie wprost: ${fmtInt(c.all)} − ${fmtInt(c.union)} = ${fmtInt(c.none)}. Został jeszcze przypadek, w którym raport w ogóle nie podaje części wspólnej.`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      const none = share(c.none, c);
      return [
        { result: { label: 'szansa (ani przycięcia, ani błędu)', value: none, text: sz(none), tag: 'zadne' }, expr: ['1', '−', unionTerm(c)], note: `To ${sesji(c.none)}.` },
        { result: countTerm('sesje czyste', c.none, 'zadne'), expr: [allTerm(c), '−', countTerm('sesje z przycięciem lub błędem', c.union, 'lub')] },
      ];
    },
    apply: (s, env) => ({ ...s, phase: 'czyste', c: C_DATA, day: dayAt(env, C_DATA) }),
  },
  {
    id: 'granica',
    title: 'Gdy części wspólnej nie znasz: górna granica',
    what: (s) => {
      const c = countsOf(s);
      return `Raport bez kolumny „oba”: znamy tylko ${pct(c.clip, c)} przycięć i ${pct(c.err, c)} błędów. Na pasku nad sesjami „lub” stoi przezroczysty kawałek: tyle dodałoby samo dodawanie szans — ${sesji(c.clip + c.err)} zamiast ${sesji(c.union)}.`;
    },
    why: (s) => {
      const c = countsOf(s);
      const sum = share(c.clip + c.err, c);
      return `Suma dwóch szans to [[granica sumy]] (union bound): szansa „lub” nigdy jej nie przekracza, bo dodawanie może tylko policzyć część wspólną za dużo razy. Takie „najwyżej ${sz(sum)}” jest zawsze prawdziwe, ale bywa mocno zawyżone — tu o ${sz(share(c.both, c))}, czyli o całą część wspólną. Przydaje się, gdy danych o części wspólnej brak. Na tym samym pomyśle stoi poprawka Bonferroniego przy wielu testach naraz (lekcja 7.8).`;
    },
    formulas: (s) => {
      const c = countsOf(s);
      const sum = share(c.clip + c.err, c);
      return [
        {
          result: { label: 'górna granica szansy (przycięcie lub błąd)', value: sum, text: sz(sum), tag: 'oba' },
          expr: [clipTerm(c), '+', errTerm(c)],
          note: `Prawdziwa szansa z raportu: ${sz(share(c.union, c))}. Różnica ${sz(sum)} − ${sz(share(c.union, c))} = ${sz(sum - share(c.union, c))} to szansa obu.`,
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'granica' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 2.3: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/**
 * Liczby lekcji nie zależą od ziarna (tryb dokładny). Ziarno wybiera tylko, które sesje mają flagi
 * (opis klocka po najechaniu). Ziarno 1 = domyślne silnika; test „przebieg domyślny” sprawdza liczby.
 */
export const DEFAULT_SEED_2_3 = 1;

const lesson: Lesson<State> = {
  id: '2.3',
  title: 'Ile sesji miało jakikolwiek problem?',
  part: 2,
  level: 'rdzeń',
  requires: ['2.2'],
  defaultSeed: DEFAULT_SEED_2_3,
  question: (s) => {
    const c = countsOf(s);
    return `Raport dobowy: **${sesji(c.all)}**. **${pct(c.clip, c)}** z nich miało przycięcie przy wejściu do Tunelu, **${pct(c.err, c)}** — błąd (wpis \`error\` w logu), a **${pct(c.both, c)}** jedno i drugie. Kierownik pyta: „Jaka część sesji miała błąd lub przycięcie — i jaka była całkiem czysta?”`;
  },
  params: [
    {
      id: 'c',
      label: 'Położenie prostokąta błędu',
      help: `Pierwsza kolumna prostokąta sesji z błędem (kolumny liczone od 0 z lewej). Pas przycięcia zajmuje kolumny od 0 do ${fmtInt(CLIP_COLS - 1)}.`,
      kind: 'slider',
      default: C_DATA,
      min: 0,
      max: C_MAX,
      step: 1,
      format: (v) => `kolumna ${fmtInt(v)}`,
    },
  ],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;
