/**
 * LEKCJA 6.13 „Błędy na godzinę gry: ile naprawdę wiemy?” — niepewność ilorazu dwóch losowych sum
 * (docs/specs/6.13.md).
 *
 * Układ plików: model.ts (stałe, dane, przedziały), scene.ts (obraz), lesson.ts (stan, kroki, animacje — ten
 * plik), sandbox.ts, traps.ts, tasks.ts, sheet.ts, glossary.ts.
 *
 * Stan = faza + surowe dane: tydzień (błędy i godziny 60 graczy), wynik bootstrapu po graczach (10 000 losowań)
 * i 100 nowych tygodni z generatora (trzy przedziały każdego). Sumy, przedziały, reszty i podpisy liczone są
 * z tych tablic.
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct, krotnie, verbFor } from '../../engine/format';
import { normalSf } from '../../stats/dist';
import type { Env, Lesson, LiveFormula, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  ANCHOR,
  B,
  HOURS_SIGMA,
  LEVEL,
  PLAYERS,
  PREV_RATE,
  SHAPE,
  STEP_ORDER,
  STREAM_BOOT,
  STREAM_DATA,
  STREAM_WEEKS,
  TOP_K,
  TRUE_RATE,
  WEEKS,
  WEEK_B,
  Z95,
  analyze,
  bootOf,
  coverage,
  deltaShown,
  dispersionShown,
  drawWeek,
  firstDraws,
  hitCount,
  orderByDen,
  shown,
  topResidual,
  type Analysis,
  type Boot,
  type Coverage,
  type Iv,
  type StepId,
  type Week,
} from './model';
import { STEP_DOMAIN, bledow, bottom, compose, godz, graczy, ivText, players, rate, razy, tygodni, zLosowan, type RowId, type RowSpec } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  week: Week;
  /** Bootstrap po graczach (od kroku 4). */
  boot: Boot | null;
  /** 100 nowych tygodni z generatora (od kroku 4). */
  cover: Coverage | null;
}

export const PREDICT_COVER = '6.13-p-pokrycie';

function memo<V>(cache: Map<string, V>, key: string, make: () => V): V {
  let v = cache.get(key);
  if (v === undefined) {
    v = make();
    if (cache.size > 24) cache.clear();
    cache.set(key, v);
  }
  return v;
}

const cache = { week: new Map<string, Week>(), boot: new Map<string, Boot>(), draws: new Map<string, Uint16Array>() };

export const weekOf = (env: Env): Week => memo(cache.week, String(env.seed), () => drawWeek(env.rng(STREAM_DATA)));
export const bootOfEnv = (env: Env): Boot => memo(cache.boot, String(env.seed), () => bootOf(weekOf(env), env.rng(STREAM_BOOT)));
export const coverOfEnv = (env: Env): Coverage => coverage(env.seed, () => env.rng(STREAM_WEEKS), 'bledy', PLAYERS, SHAPE, HOURS_SIGMA, WEEK_B);
/** Numery graczy w pierwszych losowaniach bootstrapu (ten sam ciąg co ratioBootstrap). */
const DRAWS_SHOWN = 8;
const drawsOf = (env: Env): Uint16Array => memo(cache.draws, String(env.seed), () => firstDraws(env.rng(STREAM_BOOT), PLAYERS, DRAWS_SHOWN));

function setup(env: Env): State {
  return { phase: 'pytanie', week: weekOf(env), boot: null, cover: null };
}

// ───────────────────────────── wartości pochodne ─────────────────────────────

const A = (s: State): Analysis => analyze(s.week);
const P = (s: State): Iv => A(s).poisson!;
const D = (s: State) => deltaShown(A(s));
const ivShown = (iv: Iv): Iv => ({ lo: shown(iv.lo, 3), hi: shown(iv.hi, 3) });
const width = (iv: Iv): number => shown(shown(iv.hi, 3) - shown(iv.lo, 3), 3);
const PREV = fmtFixed(PREV_RATE, 2);
const LEVEL_PCT = `${fmtInt(LEVEL)}%`;

/** Gracz z największą liczbą błędów (remis: dłuższy czas gry, potem niższy numer) i najkrótszy czas gry. */
function extremes(w: Week): { maxErr: number; minH: number } {
  let maxErr = 0;
  let minH = Infinity;
  for (let i = 0; i < w.num.length; i++) {
    maxErr = Math.max(maxErr, w.num[i]);
    minH = Math.min(minH, w.den[i]);
  }
  return { maxErr, minH };
}

/** Pierwsze losowanie bootstrapu: sumy wylosowanych błędów i godzin (godziny na dziesiątych częściach). */
function firstDraw(s: State, env: Env): { e: number; h: number } {
  const d = drawsOf(env);
  let e = 0;
  let h = 0;
  for (let k = 0; k < PLAYERS; k++) {
    e += s.week.num[d[k]];
    h += Math.round(s.week.den[d[k]] * 10);
  }
  return { e, h: h / 10 };
}

/** Gdzie leży 0,30 względem przedziału. */
const where = (iv: Iv): 'w' | 'nad' | 'pod' => (PREV_RATE < iv.lo ? 'nad' : PREV_RATE > iv.hi ? 'pod' : 'w');

// ───────────────────────────── obraz ─────────────────────────────

const UNIT = { count: bledow, den: (x: number) => godz(x), who: 'gracz' };

function rowsFor(s: State): Partial<Record<RowId, RowSpec>> {
  const rows: Partial<Record<RowId, RowSpec>> = {};
  const ph = s.phase;
  if (ph === 'pytanie' || ph === 'iloraz') return rows;
  rows.poisson = { iv: P(s), text: `Poisson (lekcja 6.6): ${ivText(P(s))}` };
  if (s.boot) rows.boot = { iv: s.boot, text: `bootstrap po graczach: ${ivText(s.boot)}` };
  if (ph === 'delta' || ph === 'odpowiedz') rows.delta = { iv: D(s), text: `metoda delta: ${ivText(D(s))}` };
  return rows;
}

function caption(s: State): string {
  switch (s.phase) {
    case 'pytanie':
    case 'iloraz':
      return `Kolumna = gracz. Pomarańczowe kropki: jego błędy; niebieski słupek: tyle błędów, ile miałby przy wspólnym tempie (rośnie z czasem gry). Pionowa szara kreska na dole: ${PREV} z poprzedniego tygodnia.`;
    case 'poisson':
      return 'Szary pasek na dole: przedział z Poissona, policzony tak, jakby każdy błąd był osobną obserwacją.';
    case 'kto':
      return 'Kropki ponad kreską na szczycie słupka: gracz ma więcej błędów, niż daje wspólne tempo. Kilku graczy ma ich bardzo dużo, wielu — żadnego.';
    case 'bootstrap':
      return `Pomarańczowy histogram: tempo z ${zLosowan(B)} graczy. Przerywana kreska: prawdziwe tempo, które zna tylko generator.`;
    case 'delta':
      return 'Na górze reszty: słupek w górę (pomarańczowy) — gracz ma więcej błędów niż przy wspólnym tempie, w dół (niebieski) — mniej. Na dole trzeci przedział: metoda delta.';
    default:
      return 'Trzy przedziały z tych samych danych: szary z Poissona, pomarańczowe z bootstrapu po graczach i z metody delta.';
  }
}

interface Override {
  histCount?: number;
  hits?: ArrayLike<number> | null;
  caption?: string;
}

function view(s: State, o: Override = {}): SceneSpec {
  const a = A(s);
  const top = players({
    week: s.week,
    order: orderByDen(s.week),
    R: a.R,
    mode: s.phase === 'delta' ? 'reszty' : 'kropki',
    unit: UNIT,
    hits: o.hits ?? null,
    title: s.phase === 'delta' ? `reszty ${graczy(PLAYERS)}: błędy − tempo × godziny` : `${graczy(PLAYERS)}: błędy i oczekiwane przy wspólnym tempie`,
  });
  const truthShown = s.boot !== null;
  const bt = bottom({
    domain: STEP_DOMAIN,
    axisTitle: 'błędy na godzinę gry',
    rows: rowsFor(s),
    truth: truthShown ? { value: TRUE_RATE, text: `prawdziwe tempo ${rate(TRUE_RATE)} (zna je generator)` } : null,
    prev: { value: PREV_RATE, text: `${PREV}: tydzień wcześniej` },
    hist: s.boot ? { values: s.boot.dist, count: o.histCount ?? B } : null,
  });
  return compose({
    tlo: top.tlo,
    slupki: top.slupki,
    kropki: top.kropki,
    hist: bt.hist,
    osPion: top.osPion,
    osDol: bt.osDol,
    lines: [...top.lines, ...(bt.lines ?? [])],
    labels: [...top.labels, ...(bt.labels ?? [])],
    caption: o.caption ?? caption(s),
    ...(s.phase === 'kto' ? { emphasize: ['bledy', 'oczekiwane'] } : {}),
  });
}

// ───────────────────────────── animacja bootstrapu ─────────────────────────────

const grow = (t: number): number => Math.min(B, Math.floor(B * t * t));

function bootFrame(prev: State, next: State, t: number, env: Env): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const d = drawsOf(env);
  const j = Math.min(DRAWS_SHOWN - 1, Math.floor(t * DRAWS_SHOWN));
  const hits = new Uint8Array(PLAYERS);
  for (let k = 0; k < PLAYERS; k++) hits[d[j * PLAYERS + k]]++;
  return view(next, {
    histCount: grow(t),
    hits,
    caption: `Losowanie nr ${fmtInt(j + 1)}: podświetleni gracze weszli do losowania z błędami i godzinami (ciemniej — wylosowani kilka razy). Histogram na dole rośnie.`,
  });
}

// ───────────────────────────── wzory ─────────────────────────────

function widthFormula(label: string, iv: Iv, tag: string): LiveFormula {
  const lo = shown(iv.lo, 3);
  const hi = shown(iv.hi, 3);
  return {
    result: { label, value: width(iv), text: fmtFixed(width(iv), 3), tag },
    expr: [{ label: 'górna granica', value: hi, text: fmtFixed(hi, 3), tag }, '−', { label: 'dolna granica', value: lo, text: fmtFixed(lo, 3), tag }],
  };
}

function ratioFormula(label: string, top: Iv, topLabel: string, topTag: string, bot: Iv, botLabel: string, botTag: string): LiveFormula {
  const q = width(top) / width(bot);
  return {
    result: { label, value: q, text: fmtFixed(q, 2) },
    expr: [{ label: topLabel, value: width(top), text: fmtFixed(width(top), 3), tag: topTag }, '/', { label: botLabel, value: width(bot), text: fmtFixed(width(bot), 3), tag: botTag }],
  };
}

function coverFormula(label: string, hits: number, tag: string): LiveFormula {
  return {
    result: { label, value: hits / WEEKS, text: fmtPct(hits / WEEKS), tag },
    expr: [{ label: 'tygodnie, w których przedział objął prawdziwe tempo', value: hits, text: fmtInt(hits), tag }, '/', { label: 'wszystkie tygodnie z generatora', value: WEEKS, text: fmtInt(WEEKS) }],
  };
}

// ───────────────────────────── predykcja ─────────────────────────────

const HINT_REACH = shown(Z95 / ANCHOR.widthRatio, 2);
const HINT_CHANCE = 1 - 2 * normalSf(HINT_REACH);

const predictCover: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_COVER,
  title: 'Ile tygodni trafi Poisson',
  prompt: `Generator zna prawdziwe tempo i zrobi ${tygodni(WEEKS)} takich jak ten: ${graczy(PLAYERS)} o różnym sprzęcie i różnym czasie gry. W każdym tygodniu raport liczy przedział z Poissona.\n\n**W ilu tygodniach na ${fmtInt(WEEKS)} przedział Poissona obejmie prawdziwe tempo?**`,
  input: { type: 'number', min: 0, max: WEEKS, step: 1, format: (v) => `${fmtInt(v)} na ${fmtInt(WEEKS)}` },
  hints: [
    `Przedział ${LEVEL_PCT} obiecuje ${fmtInt(LEVEL)} trafień na ${fmtInt(WEEKS)} tylko wtedy, gdy jego założenia są spełnione. Które założenie Poissona łamią kolumny na scenie?`,
    'Poisson liczy szerokość z samej liczby błędów, jakby każdy błąd był osobnym losowaniem. Wskaźnik rozproszenia mówi, ile razy większy jest prawdziwy rozrzut liczby błędów niż ten, który zakłada Poisson.',
    `Przy takich graczach przedział Poissona jest średnio ok. ${krotnie(ANCHOR.widthRatio, 1)} za wąski. Zamiast ${fmtFixed(Z95, 2)} prawdziwego odchylenia sięga w każdą stronę ok. ${fmtFixed(Z95, 2)} / ${fmtFixed(ANCHOR.widthRatio, 1)} = ${fmtFixed(HINT_REACH, 2)} odchylenia. Tempo z tygodnia wypada bliżej prawdy niż ${fmtFixed(HINT_REACH, 2)} odchylenia z szansą ok. ${fmtPct(HINT_CHANCE)} — tyle tygodni na ${fmtInt(WEEKS)} trafi.`,
  ],
  explanation: `Przedział Poissona trafia średnio ok. ${fmtInt(ANCHOR.poisson)} razy na ${fmtInt(WEEKS)}, choć obiecuje ${fmtInt(LEVEL)}: jest ok. ${krotnie(ANCHOR.widthRatio, 1)} za wąski, bo traktuje każdy błąd jak niezależną obserwację. Odpowiedź „${fmtInt(LEVEL)}” to wiara w napis na przedziale zamiast w jego założenia.`,
  reveal(answer, state) {
    const s = state as State;
    const h = hitCount(s.cover!, 'poisson');
    const v = Number(answer);
    const verdict = (v >= 45 && v <= 72) || Math.abs(v - h) <= 8 ? 'trafione' : (v >= 35 && v < 45) || (v > 72 && v < 85) ? 'blisko' : 'daleko';
    const note =
      v >= 85
        ? ` ${fmtInt(LEVEL)} na ${fmtInt(WEEKS)} obiecuje przepis, którego założenie — błędy niezależne, wspólne tempo — tu nie zachodzi.`
        : verdict === 'trafione' && (h < 45 || h > 72)
          ? ' Typ zgodny z rachunkiem; w tym pokazie los wypadł dalej od średniej.'
          : '';
    return {
      truthText: `${fmtInt(h)} na ${fmtInt(WEEKS)}`,
      verdict,
      comment: `W tym pokazie przedział Poissona objął prawdziwe tempo w ${fmtInt(h)} ${h === 1 ? 'tygodniu' : 'tygodniach'} na ${fmtInt(WEEKS)}; średnio przy takich graczach ok. ${fmtInt(ANCHOR.poisson)}. Bootstrap po graczach w tych samych tygodniach: ${fmtInt(hitCount(s.cover!, 'boot'))}.${note}`,
    };
  },
  samples: { correct: 60, wrong: 95 },
};

// ───────────────────────────── teksty zależne od losowania ─────────────────────────────

function prevSentence(iv: Iv): string {
  const w = where(iv);
  if (w === 'nad') return `${PREV} z poprzedniego tygodnia leży poniżej tego przedziału`;
  if (w === 'pod') return `${PREV} z poprzedniego tygodnia leży powyżej tego przedziału`;
  return `${PREV} z poprzedniego tygodnia leży w tym przedziale`;
}

function dispersionWords(d: number): string {
  if (d >= 1.5) return `wyraźnie ponad 1 — to [[nadmierna zmienność]] (overdispersion) z lekcji 3.5`;
  if (d > 1.1) return 'trochę ponad 1 — w tym tygodniu gracze wypadli podobniej niż zwykle';
  return 'blisko 1 — w tym tygodniu wyjątkowo nie widać nadmiernej zmienności, choć gracze różnią się tempem';
}

function zerosText(z: number): string {
  if (z === 0) return 'każdy gracz ma co najmniej jeden błąd';
  return `${graczy(z)} ${verbFor(z, 'nie ma', 'nie mają', 'nie ma')} ani jednego`;
}

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'iloraz',
    title: 'Iloraz sum',
    what: (s) => {
      const a = A(s);
      return `Raport dzieli sumę błędów klienta przez sumę godzin gry wszystkich ${graczy(PLAYERS)}: ${bledow(a.E)} w ${godz(a.H)} daje [[tempo]] ${rate(a.R)} błędu na godzinę. Na scenie każdy gracz to jedna kolumna; pomarańczowe kropki to jego błędy.`;
    },
    why: (s) =>
      `To liczba, której niepewność chcemy poznać. Losowe są tu obie części ilorazu: w innym tygodniu wyszłaby inna liczba błędów (${fmtInt(A(s).E)}) i inna suma godzin (${godz(A(s).H)}), bo grają inni gracze i grają inaczej długo. Najpierw zobaczymy, jak tę niepewność liczy raport.`,
    formulas: (s) => {
      const a = A(s);
      return [
        {
          result: { label: 'tempo błędów (na godzinę)', value: a.R, text: rate(a.R), tag: 'bledy' },
          expr: [{ label: 'suma błędów', value: a.E, text: fmtInt(a.E), tag: 'bledy' }, '/', { label: 'suma godzin gry', value: a.H, text: fmtFixed(a.H, 1), tag: 'godziny' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'iloraz' }),
  },
  {
    id: 'poisson',
    title: 'Przedział z Poissona',
    what: (s) => {
      const a = A(s);
      return `Raport liczy przedział jak w lekcji 6.6: [[przedział dokładny dla tempa]] przy ${fmtCountCase(a.E, 'błędzie', 'błędach')} w ${godz(a.H)} to ${ivText(P(s))} błędu na godzinę (szary pasek na dole). Przepis zakłada, że wszystkie ${bledow(a.E)} padają niezależnie, ze wspólnym tempem dla wszystkich graczy. Wtedy [[błąd standardowy]] tempa to pierwiastek z liczby błędów podzielony przez sumę godzin — rachunek obok.`;
    },
    why: (s) =>
      `Tak liczy raport, a ${prevSentence(P(s))}${where(P(s)) === 'w' ? '.' : ' — stąd wniosek o zmianie tempa.'} Przedział jest tak dobry jak jego założenie. W następnym kroku sprawdzamy, czy błędy naprawdę padają po równo u wszystkich graczy.`,
    formulas: (s) => {
      const a = A(s);
      const root = shown(Math.sqrt(a.E), 2);
      const se = shown(root / shown(a.H, 1), 4);
      return [
        {
          result: { label: 'błąd standardowy tempa według Poissona', value: se, text: fmtFixed(se, 4), tag: 'poisson' },
          expr: [{ label: 'pierwiastek z liczby błędów', value: root, text: fmtFixed(root, 2), tag: 'bledy' }, '/', { label: 'suma godzin gry', value: a.H, text: fmtFixed(a.H, 1), tag: 'godziny' }],
        },
        widthFormula('szerokość przedziału z Poissona', P(s), 'poisson'),
      ];
    },
    apply: (s) => ({ ...s, phase: 'poisson' }),
  },
  {
    id: 'kto',
    title: 'Kto generuje błędy',
    what: (s) => {
      const a = A(s);
      const ds = dispersionShown(a)!;
      return `Kolumny są ułożone od najkrótszego do najdłuższego czasu gry. Niebieski słupek pokazuje, ile błędów gracz miałby przy wspólnym tempie ${rate(a.R)} (tempo × jego godziny), cienka kreska na szczycie — tę samą liczbę. Kropki to jego prawdziwe błędy. ${TOP_K === 5 ? 'Pięciu' : fmtInt(TOP_K)} graczy z największą liczbą błędów ma ${fmtInt(a.topSum)} z ${fmtInt(a.E)}, czyli ${fmtPct(a.topSum / a.E)}; ${zerosText(a.zeros)}. [[wskaźnik rozproszenia|Wskaźnik rozproszenia]] liczony względem oczekiwanych wynosi ${fmtFixed(ds, 2)}: ${dispersionWords(ds)}.`;
    },
    why: () =>
      'Gdyby błędy padały ze wspólnym tempem, kropki trzymałyby się szczytów słupków, a wskaźnik byłby bliski 1. Gracze różnią się sprzętem i konfiguracją, więc kolejny błąd tego samego gracza niewiele mówi o reszcie: jednostką, którą losujemy, jest gracz, nie błąd (lekcja 6.9). Ile to psuje przedział Poissona — zgadnij przed następnym krokiem.',
    formulas: (s) => {
      const a = A(s);
      const chi = shown(a.chiSum!, 2);
      return [
        {
          result: { label: `udział ${fmtInt(TOP_K)} graczy z największą liczbą błędów`, value: a.topSum / a.E, text: fmtPct(a.topSum / a.E), tag: 'bledy' },
          expr: [{ label: `błędy ${fmtInt(TOP_K)} graczy z największą liczbą błędów`, value: a.topSum, text: fmtInt(a.topSum), tag: 'bledy' }, '/', { label: 'wszystkie błędy', value: a.E, text: fmtInt(a.E) }],
        },
        {
          result: { label: 'wskaźnik rozproszenia', value: dispersionShown(a)!, text: fmtFixed(dispersionShown(a)!, 2) },
          expr: [
            { label: 'suma po graczach: (błędy − oczekiwane)² / oczekiwane', value: chi, text: fmtFixed(chi, 2), tag: 'oczekiwane' },
            '/',
            { label: 'liczba graczy − 1', value: a.n - 1, text: fmtInt(a.n - 1) },
          ],
          note: 'Oczekiwane = tempo × godziny gracza. Przy błędach niezależnych ze wspólnym tempem wychodzi ok. 1.',
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'kto' }),
  },
  {
    id: 'bootstrap',
    title: 'Bootstrap po graczach',
    what: (s) => {
      const b = s.boot!;
      const c = s.cover!;
      return `Losujemy ze zwracaniem ${fmtInt(PLAYERS)} graczy z ${fmtInt(PLAYERS)}. Każdy wylosowany wnosi swoje błędy i swoje godziny, a tempo losowania = suma błędów wylosowanych / suma godzin wylosowanych. To [[bootstrap grupowy]] z lekcji 6.9, w którym grupą jest gracz. ${fmtInt(B)} takich wyników tworzy pomarańczowy histogram; ${LEVEL_PCT} [[przedział percentylowy]] sięga od ${rate(b.lo)} do ${rate(b.hi)}. Generator zrobił też ${tygodni(WEEKS)} z prawdziwym tempem ${rate(TRUE_RATE)} (przerywana kreska): przedział Poissona objął prawdziwe tempo ${razy(hitCount(c, 'poisson'))} na ${fmtInt(WEEKS)}, bootstrap po graczach — ${razy(hitCount(c, 'boot'))}.`;
    },
    why: (s) =>
      `Licznik i mianownik losują się razem, tak jak w prawdziwym tygodniu: gracz z wieloma godzinami przynosi też zwykle wiele błędów, a pięciu „błędnych” graczy może w losowaniu nie być wcale. Przedział wyszedł ${krotnie(width(s.boot!) / width(P(s)), 1)} szerszy niż z Poissona. Następny krok daje ten sam rząd wielkości bez losowania.`,
    formulas: (s, env) => {
      const f = firstDraw(s, env);
      const r1 = f.e / f.h;
      return [
        {
          result: { label: 'tempo w losowaniu nr 1', value: r1, text: rate(r1), tag: 'losowanie' },
          expr: [{ label: 'suma błędów wylosowanych graczy', value: f.e, text: fmtInt(f.e), tag: 'losowanie' }, '/', { label: 'suma godzin wylosowanych graczy', value: f.h, text: fmtFixed(f.h, 1), tag: 'losowanie' }],
        },
        ratioFormula('ile razy szerszy niż z Poissona', s.boot!, 'szerokość z bootstrapu', 'bootstrap', P(s), 'szerokość z Poissona', 'poisson'),
        coverFormula('pokrycie przedziału Poissona', hitCount(s.cover!, 'poisson'), 'poisson'),
        coverFormula('pokrycie bootstrapu po graczach', hitCount(s.cover!, 'boot'), 'bootstrap'),
      ];
    },
    predict: predictCover,
    apply: (s, env) => ({ ...s, phase: 'bootstrap', boot: bootOfEnv(env), cover: coverOfEnv(env) }),
    animate: {
      duration: 8,
      frame: bootFrame,
      lead: `Losujemy ${fmtInt(PLAYERS)} graczy ze zwracaniem, ${fmtInt(B)} razy. Patrz, które kolumny się podświetlają i jak rośnie histogram na dole.`,
    },
  },
  {
    id: 'delta',
    title: 'Metoda delta słowami',
    what: (s) => {
      const a = A(s);
      const d = D(s);
      const k = topResidual(s.week, a.R);
      const res = s.week.num[k] - d.R * s.week.den[k];
      return `[[metoda delta|Metoda delta]] (delta method) robi to samo rachunkiem, bez losowania. Dla każdego gracza liczymy resztę: jego błędy − tempo × jego godziny, czyli ile błędów ma ponad to, czego oczekiwalibyśmy przy wspólnym tempie. Na scenie słupki w górę to nadwyżka, w dół — niedobór. Gracz ${fmtInt(k + 1)}: ${fmtInt(s.week.num[k])} − ${rate(d.R)} × ${fmtFixed(s.week.den[k], 1)} = ${fmtFixed(res, 2)}. Odchylenie reszt wszystkich ${graczy(PLAYERS)} to ${fmtFixed(d.sd, 2)}. Błąd standardowy tempa = odchylenie reszt / (średnie godziny na gracza × pierwiastek z liczby graczy) = ${fmtFixed(d.sd, 2)} / ${fmtFixed(d.den, 2)} = ${fmtFixed(d.se, 3)}, a przedział = tempo ± ${fmtFixed(Z95, 2)} × błąd standardowy = ${ivText(d)}. W ${fmtCount(WEEKS, 'tygodniu', 'tygodniach', 'tygodniach')} z generatora taki przedział objął prawdę ${razy(hitCount(s.cover!, 'delta'))}.`;
    },
    why: (s) => {
      const d = D(s);
      const b = s.boot!;
      return `Wzór bez losowania daje prawie to samo co bootstrap: błąd standardowy ${fmtFixed(d.se, 3)} wobec ${fmtFixed(b.se, 3)} z rozrzutu ${zLosowan(B)}. Reszty same uwzględniają, że gracz z wieloma godzinami ma też więcej błędów — liczy się tylko jego nadwyżka. Średnie godziny w mianowniku przeliczają niepewność „błędów na gracza” na „błędy na godzinę”, a pierwiastek z liczby graczy mówi, że jednostką jest gracz. Zostaje odpowiedzieć na pytanie raportu.`;
    },
    formulas: (s) => {
      const a = A(s);
      const d = D(s);
      const k = topResidual(s.week, a.R);
      const e = s.week.num[k];
      const h = s.week.den[k];
      const res = e - d.R * h;
      return [
        {
          result: { label: `reszta gracza ${fmtInt(k + 1)}`, value: res, text: fmtFixed(res, 2), tag: 'reszty' },
          expr: [{ label: 'jego błędy', value: e, text: fmtInt(e), tag: 'bledy' }, '−', { label: 'tempo', value: d.R, text: rate(d.R) }, '×', { label: 'jego godziny', value: h, text: fmtFixed(h, 1), tag: 'godziny' }],
        },
        {
          result: { label: 'mianownik', value: d.den, text: fmtFixed(d.den, 2) },
          expr: [{ label: 'średnie godziny na gracza', value: d.meanH, text: fmtFixed(d.meanH, 3), tag: 'godziny' }, '×', { label: 'pierwiastek z liczby graczy', value: Math.sqrt(a.n), text: fmtFixed(d.sqrtN, 2) }],
        },
        {
          result: { label: 'błąd standardowy tempa (metoda delta)', value: d.se, text: fmtFixed(d.se, 3), tag: 'delta' },
          expr: [{ label: 'odchylenie reszt', value: a.residSd, text: fmtFixed(d.sd, 2), tag: 'reszty' }, '/', { label: 'mianownik', value: d.den, text: fmtFixed(d.den, 2) }],
        },
        {
          result: { label: 'dolna granica', value: d.lo, text: fmtFixed(d.lo, 3), tag: 'delta' },
          expr: [{ label: 'tempo', value: d.R, text: rate(d.R) }, '−', { label: 'mnożnik przedziału', value: Z95, text: fmtFixed(Z95, 2) }, '×', { label: 'błąd standardowy', value: d.se, text: fmtFixed(d.se, 3), tag: 'delta' }],
        },
        {
          result: { label: 'górna granica', value: d.hi, text: fmtFixed(d.hi, 3), tag: 'delta' },
          expr: [{ label: 'tempo', value: d.R, text: rate(d.R) }, '+', { label: 'mnożnik przedziału', value: Z95, text: fmtFixed(Z95, 2) }, '×', { label: 'błąd standardowy', value: d.se, text: fmtFixed(d.se, 3), tag: 'delta' }],
        },
      ];
    },
    apply: (s) => ({ ...s, phase: 'delta' }),
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const d = D(s);
      const p = P(s);
      const q = width(d) / width(p);
      const w = where(d);
      const verdict =
        w === 'w'
          ? `Obejmuje ${PREV} z poprzedniego tygodnia, więc te dane nie pokazują wzrostu ani spadku.`
          : w === 'nad'
            ? `Nawet ten szerszy przedział leży powyżej ${PREV} z poprzedniego tygodnia — to sygnał wzrostu, ale nie dowód: ${PREV} też jest oszacowaniem z jednego tygodnia, a przedział różnicy dwóch tygodni jest szerszy (przy podobnych danych ok. ${fmtFixed(Math.SQRT2, 1)} raza, bo niepewności obu tygodni się sumują). Rozstrzyga porównanie dwóch tygodni z niepewnością obu.`
            : `Nawet ten szerszy przedział leży poniżej ${PREV} z poprzedniego tygodnia — to sygnał spadku, ale nie dowód: ${PREV} też jest oszacowaniem z jednego tygodnia, a przedział różnicy dwóch tygodni jest szerszy (przy podobnych danych ok. ${fmtFixed(Math.SQRT2, 1)} raza, bo niepewności obu tygodni się sumują). Rozstrzyga porównanie dwóch tygodni z niepewnością obu.`;
      return `Uczciwy przedział tempa to ok. ${ivText(d)} błędu na godzinę (metoda delta; bootstrap po graczach: ${ivText(ivShown(s.boot!))}) — ${krotnie(q, 1)} szerszy niż przedział z Poissona ${ivText(p)}. ${verdict} Jak porównać dwa tygodnie wprost, pokazuje lekcja 8.B13 (iloraz temp).`;
    },
    why: (s) => {
      const flips = where(P(s)) !== 'w' && where(D(s)) === 'w';
      return `Reguła: niepewność ilorazu licz po jednostce, która niesie i licznik, i mianownik — tu po graczu. ${flips ? 'Wniosek raportu się odwraca: zmiana tempa wynikała z przedziału, który traktował każdy błąd jak osobną obserwację.' : `Tym razem wniosek o ${PREV} wychodzi taki sam, ale tylko szeroki przedział mówi uczciwie, ile naprawdę wiemy.`} To samo dotyczy każdej metryki „na godzinę” i „na sesję”.`;
    },
    formulas: (s) => [
      widthFormula('szerokość przedziału metody delta', D(s), 'delta'),
      widthFormula('szerokość przedziału z Poissona', P(s), 'poisson'),
      ratioFormula('ile razy szerszy jest uczciwy przedział', D(s), 'szerokość metody delta', 'delta', P(s), 'szerokość z Poissona', 'poisson'),
    ],
    apply: (s) => ({ ...s, phase: 'odpowiedz' }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.13: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

/** Ziarno dobrane skryptem (tests/lessons/6.13.test.ts, „przebieg domyślny”). */
export const DEFAULT_SEED_6_13 = 314;

const lesson: Lesson<State> = {
  id: '6.13',
  title: 'Błędy na godzinę gry: ile naprawdę wiemy?',
  part: 6,
  level: 'pogłębienie',
  requires: ['6.9', '6.6', '6.8'],
  defaultSeed: DEFAULT_SEED_6_13,
  question: (s) => {
    const a = A(s);
    const p = P(s);
    const x = extremes(s.week);
    const minutes = Math.round(x.minH * 60);
    const w = where(p);
    const claim =
      w === 'nad'
        ? `wnioskuje, że tempo wzrosło względem ${PREV} sprzed tygodnia, bo ${PREV} leży poza przedziałem`
        : w === 'pod'
          ? `wnioskuje, że tempo spadło względem ${PREV} sprzed tygodnia, bo ${PREV} leży poza przedziałem`
          : `pisze „bez zmian względem ${PREV} sprzed tygodnia”, bo ${PREV} leży w przedziale`;
    return `Build 1.5, jeden tydzień: **${bledow(a.E)} klienta w ${godz(a.H)} gry od ${graczy(PLAYERS)}** — tempo ${rate(a.R)} błędu na godzinę. Raport podaje przedział z lekcji 6.6 (Poisson): **${ivText(p)} na godzinę** i ${claim}. Czy ten przedział jest uczciwy, skoro jeden gracz ma ${bledow(x.maxErr)}, a inny grał ${fmtCount(minutes, 'minutę', 'minuty', 'minut')}?`;
  },
  params: [],
  setup,
  steps,
  view: (s) => view(s),
  sandbox,
  traps,
  tasks,
  sheet,
};

export default lesson;

/** Do testów. */
export const _test = { view, extremes, firstDraw: (s: State, env: Env) => firstDraw(s, env) };
