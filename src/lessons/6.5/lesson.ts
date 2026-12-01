/**
 * LEKCJA 6.5 „Co obiecuje «95% przedział ufności»?” — przedział ufności: rachunek i odczyt.
 *
 * Układ plików lekcji:
 *   model.ts   — populacja Areny, tygodnie (próby po n sesji), przedział „jak na ekranie”, rachunki bez losowania,
 *   scene.ts   — oś czasu klatki, prawda, kropki jednej próby, dzwon z oknem, stos przedziałów,
 *   lesson.ts  — stan, osiem kroków, obraz i animacje kroków (ten plik),
 *   sandbox.ts — piaskownica,  traps.ts — pułapki,  tasks.ts — zadania,  sheet.ts — ściąga,
 *   glossary.ts — przedział ufności, poziom ufności, pokrycie, mnożnik przedziału.
 *
 * Stan = faza + surowe losowania: populacja 2 000 sesji, 100 tygodni po 50 sesji (średnia i odchylenie każdego),
 * poziom ufności (krok 6) i tygodnie o liczebności z suwaka (krok 7). Przedziały liczone przy rysowaniu.
 */
import { ease, lerp, phase } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtList, fmtPct, krotnie, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, PredictTask, SceneSpec, Step } from '../../engine/types';
import { binomialBetween } from '../../stats/prob';
import {
  AXIS_NARROW,
  AXIS_WIDE,
  COUNT,
  COVERAGE_95,
  DEFAULT_SEED_6_5,
  LEVEL,
  LEVELS,
  N_REPORT,
  SLOW,
  STEP_N_VALUES,
  STEP_ORDER,
  THEORY_SD,
  TYPICAL_HITS,
  countWithin,
  covers,
  drawWeeks,
  intervalOf,
  population,
  roundTo,
  stepNo,
  summarize,
  zOf,
  type Interval,
  type Population,
  type StepId,
  type Weeks,
} from './model';
import { zZe, L_STEPS, avgHalfFormula, f2, f3, hitFormula, ivFormulas, ivDash, ivRange, lvl, ms, ofCount, przedzialy, rootText, rowY, scene, sesjach, sesji, sesjiGen, stackRows, tygodni, type Look, type Row } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

// ───────────────────────────── stan ─────────────────────────────

export type Phase = 'pytanie' | StepId;

export interface State {
  phase: Phase;
  pop: Population;
  /** Tygodnie z raportu: 100 prób po 50 sesji. */
  report: Weeks;
  /** Tygodnie pokazywane w stosie (krok 7: liczebność z suwaka). */
  weeks: Weeks;
  /** Poziom ufności w % (krok 6: z suwaka). */
  level: number;
}

export const PREDICT_HITS = '6.5-p-sto';

function setup(env: Env): State {
  const report = drawWeeks(env, 'arena', N_REPORT, COUNT);
  return { phase: 'pytanie', pop: population(env), report, weeks: report, level: LEVEL };
}

const sliderOf = (v: unknown, allowed: readonly number[], d: number): number => (allowed.includes(Number(v)) ? Number(v) : d);
const krok = (id: StepId): string => fmtInt(stepNo(id));
const pct = (x: number): string => fmtPct(x);
const obejmuje = (k: number): string => verbFor(k, 'obejmuje', 'obejmują', 'obejmuje');

// ───────────────────────────── liczby pokazywane ─────────────────────────────

const Z95 = zOf(LEVEL);

/** Przedział z raportu (tydzień 1, 95%). */
export const reportIv = (s: State): Interval => intervalOf(s.report, 0, Z95);

/** Krok 2: błąd standardowy z prawdziwego odchylenia populacji i okno 95% wokół prawdy. */
export function windowOf(s: State): { sd: number; root: number; se: number; half: number } {
  const sdP = roundTo(s.pop.sd, 2);
  const root = roundTo(Math.sqrt(N_REPORT), 2);
  const se = roundTo(sdP / root, 3);
  return { sd: sdP, root, se, half: roundTo(Z95 * se, 2) };
}

/** Krok 5: wyróżniony przedział — pierwszy chybiony, a gdy żaden nie chybił — numer 37. */
export function chosenWeek(s: State): number {
  const sum = summarize(s.report, COUNT, Z95, s.pop.truth);
  return sum.misses.length > 0 ? sum.misses[0] : Math.min(36, COUNT - 1);
}

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => ({ label, value, text, ...(tag ? { tag } : {}) });

// ───────────────────────────── obraz ─────────────────────────────

const truthLook = (s: State, long = true): Look['truth'] => ({ value: s.pop.truth, text: long ? `prawda: ${ms(s.pop.truth)} — znana tylko w świecie z generatora` : `prawda: ${ms(s.pop.truth)}` });

function singleLook(s: State, ph: Phase, domain: [number, number], dotsOpacity: number, bell: Look['bell']): Look {
  const iv = reportIv(s);
  const rows: Row[] = ph === 'pytanie' ? [] : [{ key: 'w0', lo: iv.lo, hi: iv.hi, m: iv.m, hit: null, info: `przedział z raportu: ${ivDash(iv)}`, y: L_STEPS.singleRow }];
  return {
    domain,
    axisTitle: 'średni czas klatki (ms)',
    truth: truthLook(s),
    dots: dotsOpacity > 0 ? { xs: s.report.first, opacity: dotsOpacity } : null,
    rows,
    total: COUNT,
    single: { mean: s.report.means[0], meanText: `średnia z próby: ${ms(iv.m)}`, ivText: `przedział ${lvl(LEVEL)}: ${ivDash(iv)}` },
    bell,
    caption: caption(s, ph),
  };
}

function bellOf(s: State, copy: NonNullable<Look['bell']>['copy'] = null, opacity = 1): Look['bell'] {
  const w = windowOf(s);
  return { center: s.pop.truth, se: s.pop.sd / Math.sqrt(N_REPORT), half: w.half, label: `${lvl(LEVEL)} średnich z prób: prawda ± ${ms(w.half)}`, opacity, copy };
}

function stackLook(s: State, ph: Phase, count: number, over: Partial<Look> = {}): Look {
  const z = zOf(s.level);
  const sum = summarize(s.weeks, count, z, s.pop.truth);
  return {
    domain: AXIS_NARROW,
    axisTitle: 'średni czas klatki (ms)',
    truth: truthLook(s),
    rows: stackRows(s.weeks, count, z, s.pop.truth),
    total: COUNT,
    counter: ph === 'plan' ? null : `łapie: ${ofCount(sum.hits, count)}`,
    caption: caption(s, ph),
    ...over,
  };
}

function caption(s: State, ph: Phase): string {
  switch (ph) {
    case 'pytanie':
      return `Niebieskie kropki: ${sesji(N_REPORT)} jednego tygodnia. Pomarańczowa kreska: ich średnia. Przerywana linia: prawdziwa średnia Areny.`;
    case 'przedzial':
      return 'Pomarańczowy odcinek: przedział ufności z raportu, średnia ± połowa szerokości.';
    case 'dlaczego':
      return `Szary dzwon: gdzie lądują średnie z prób. Pomarańczowy pas w tle: środkowe ${lvl(LEVEL)} średnich wokół prawdy. Odcinek u góry: przedział z raportu.`;
    case 'plan':
      return 'Na dole przedział z raportu (tydzień 1). Kolejne tygodnie staną nad nim.';
    case 'jeden':
      return 'Wyróżniony przedział: jeden tydzień, jeden odcinek. Reszta przygasła.';
    case 'odpowiedz':
      return 'Wyróżniony: przedział z raportu na tle stu tygodni.';
    default:
      return `Każdy odcinek to przedział ${lvl(s.level)} z jednego tygodnia (${sesji(s.weeks.n)}). Cienki, półprzezroczysty — obejmuje prawdę; gruby z lampką — chybia.`;
  }
}

function sceneOf(s: State): SceneSpec {
  const ph = s.phase;
  switch (ph) {
    case 'pytanie':
    case 'przedzial':
      return scene(L_STEPS, singleLook(s, ph, AXIS_WIDE, 1, null));
    case 'dlaczego':
      return scene(L_STEPS, singleLook(s, ph, AXIS_NARROW, 0, bellOf(s)));
    case 'plan':
      return scene(L_STEPS, stackLook(s, ph, 1));
    case 'jeden': {
      const k = chosenWeek(s);
      const iv = intervalOf(s.report, k, Z95);
      return scene(L_STEPS, stackLook(s, ph, COUNT, { rows: stackRows(s.weeks, COUNT, Z95, s.pop.truth, 'ms', (j) => (j === k ? ['wybrany'] : [])), callout: { key: `w${k}`, text: `nr ${fmtInt(k + 1)}: ${ivDash(iv)}` }, emphasize: ['wybrany'] }));
    }
    case 'odpowiedz': {
      const iv = reportIv(s);
      return scene(L_STEPS, stackLook(s, ph, COUNT, { rows: stackRows(s.weeks, COUNT, Z95, s.pop.truth, 'ms', (j) => (j === 0 ? ['wybrany'] : [])), callout: { key: 'w0', text: `z raportu: ${ivDash(iv)}` }, emphasize: ['wybrany'] }));
    }
    default:
      return scene(L_STEPS, stackLook(s, ph, COUNT));
  }
}

const memo = new WeakMap<State, SceneSpec>();
function view(s: State): SceneSpec {
  let hit = memo.get(s);
  if (!hit) memo.set(s, (hit = sceneOf(s)));
  return hit;
}

/** Krok 2: oś zwęża się, kropki gasną, pojawia się dzwon; kopia okna jedzie z prawdy do średniej. */
function windowFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  const p = ease(phase(t, 0, 0.3));
  const domain: [number, number] = [lerp(AXIS_WIDE[0], AXIS_NARROW[0], p), lerp(AXIS_WIDE[1], AXIS_NARROW[1], p)];
  const q = ease(phase(t, 0.45, 1));
  const L = L_STEPS;
  const copy = t < 0.45 ? null : { x: lerp(next.pop.truth, next.report.means[0], q), y: lerp(L.axis + L.bellH / 2, L.singleRow, q), h: lerp(L.bellH, 0.12, q), opacity: 0.35 * (1 - phase(t, 0.85, 1)) };
  return scene(L, singleLook(next, 'dlaczego', domain, 1 - p, bellOf(next, copy, phase(t, 0.15, 0.45))));
}

/** Krok 4: przedziały spadają jeden po drugim — pierwsze SLOW powoli, reszta szybko. */
const rowCache = new WeakMap<State, Row[]>();
function stackFrame(prev: State, next: State, t: number): SceneSpec {
  if (t <= 0) return view(prev);
  if (t >= 1) return view(next);
  let rows = rowCache.get(next);
  if (!rows) rowCache.set(next, (rows = stackRows(next.weeks, COUNT, zOf(next.level), next.pop.truth)));
  const f = t < 0.5 ? 1 + (SLOW - 1) * (t / 0.5) : SLOW + (COUNT - SLOW) * ((t - 0.5) / 0.5);
  const placed = Math.min(COUNT, Math.floor(f));
  const frac = f - placed;
  const L = L_STEPS;
  const shown: Row[] = rows.slice(0, placed);
  if (placed < COUNT) {
    const r = rows[placed];
    shown.push({ ...r, y: lerp(L.stack[1] + 0.6, rowY(L, placed, COUNT), ease(frac)), opacity: Math.min(1, frac * 3) });
  }
  let hits = 0;
  for (let j = 0; j < placed; j++) if (rows[j].hit) hits++;
  return scene(L, { ...stackLook(next, 'sto', 1), rows: shown, counter: `łapie: ${ofCount(hits, placed)}` });
}

// ───────────────────────────── predykcja ─────────────────────────────

const COV50 = COVERAGE_95[N_REPORT];
const TYPICAL_P = binomialBetween(TYPICAL_HITS[0], TYPICAL_HITS[1], COUNT, COV50);
const razy = (n: number): string => fmtCount(n, 'raz', 'razy', 'razy');

const predictHits: PredictTask = {
  kind: 'predykcja',
  id: PREDICT_HITS,
  title: 'Ile przedziałów obejmie prawdę',
  prompt: `Wylosujemy ${tygodni(COUNT)} po ${sesjiGen(N_REPORT)} i dla każdego policzymy przedział ${lvl(LEVEL)} tak jak w kroku ${krok('przedzial')}.\n\n**Ile ${zZe(COUNT)} ${przedzialy(COUNT)} obejmie prawdziwą średnią?**`,
  input: { type: 'number', min: 0, max: COUNT, step: 1, format: (v) => przedzialy(v) },
  hints: [
    `Przypomnij sobie krok ${krok('dlaczego')}: jak często średnia z tygodnia wpada w okno wokół prawdy?`,
    'Przedział sięga prawdy dokładnie wtedy, gdy średnia wpadła w okno. Ile tygodni na sto?',
    `Średnia wpada w okno w ok. ${pct(LEVEL / 100)} tygodni, więc przedział obejmuje prawdę w ok. ${fmtInt(LEVEL)} tygodniach na ${fmtInt(COUNT)}. Los dorzuca kilka w górę lub w dół.`,
  ],
  explanation: `Ok. ${fmtInt(LEVEL)} na ${fmtInt(COUNT)}: poziom ufności mówi, jak często metoda obejmuje prawdę w powtórzeniach. Zwykle wychodzi od ${fmtInt(TYPICAL_HITS[0])} do ${fmtInt(TYPICAL_HITS[1])}.`,
  revealAt: 'sto',
  reveal(answer, state) {
    const s = state as State;
    const hits = summarize(s.weeks, COUNT, zOf(s.level), s.pop.truth).hits;
    const a = Math.round(Number(answer));
    const truthText = `${ofCount(hits, COUNT)} w tym losowaniu; metoda: ok. ${fmtInt(Math.round(COV50 * COUNT))}`;
    const facts = `Metoda przy ${sesjach(N_REPORT)} obejmuje prawdę średnio w ok. ${pct(COV50)} tygodni; na ${fmtInt(COUNT)} przedziałów wychodzi zwykle od ${fmtInt(TYPICAL_HITS[0])} do ${fmtInt(TYPICAL_HITS[1])}. W tym losowaniu: ${fmtInt(hits)}.`;
    if (a >= TYPICAL_HITS[0] && a <= TYPICAL_HITS[1]) return { truthText, verdict: 'trafione', comment: `Tak. ${facts}` };
    if (a === COUNT)
      return { truthText, verdict: 'daleko', comment: `„Przedział ufności” nie znaczy „zawsze trafia”. Metoda chybia średnio w ok. ${fmtInt(COUNT - LEVEL)} tygodniach na ${fmtInt(COUNT)} — wtedy, gdy średnia wypadła daleko od prawdy. ${facts}` };
    if (Math.abs(a - COUNT / 2) <= 10) return { truthText, verdict: 'daleko', comment: `Pół na pół byłoby, gdyby przedział był bardzo wąski. Mnożnik ${f2(Z95)} dobrano tak, żeby odcinek sięgał prawdy w ok. ${fmtInt(LEVEL)} tygodniach na ${fmtInt(COUNT)}. ${facts}` };
    return { truthText, verdict: a >= TYPICAL_HITS[0] - 5 ? 'blisko' : 'daleko', comment: `Poziom ${lvl(LEVEL)} mówi wprost, jak często metoda obejmuje prawdę. ${facts}` };
  },
  samples: { correct: 95, wrong: 100 },
};

// ───────────────────────────── kroki ─────────────────────────────

const steps: Array<Step<State>> = [
  {
    id: 'przedzial',
    title: 'Przedział z jednej próby',
    what: (s) => {
      const iv = reportIv(s);
      return `Bierzemy tydzień z raportu: ${sesji(N_REPORT)} Areny (niebieskie kropki), średnia ${ms(iv.m)} (pomarańczowa kreska), odchylenie w próbie ${ms(iv.s)}. Najpierw [[błąd standardowy]] z lekcji 6.2: odchylenie w próbie / pierwiastek z liczebności = ${f2(iv.s)} / ${rootText(iv.root)} = ${ms(iv.se, 3)}. Potem połowa szerokości: ${f2(iv.z)} × ${f3(iv.se)} = ${ms(iv.half)}. Odkładamy ją w obie strony od średniej: ${f2(iv.m)} − ${f2(iv.half)} = ${f2(iv.lo)} i ${f2(iv.m)} + ${f2(iv.half)} = ${f2(iv.hi)}.\n\nTo jest [[przedział ufności]] (confidence interval): pomarańczowy odcinek ${ivRange(iv)}. ${lvl(LEVEL)} to jego [[poziom ufności]] (confidence level), a ${f2(iv.z)} to [[mnożnik przedziału]] (critical value): tyle błędów standardowych w każdą stronę obejmuje środkowe ${lvl(LEVEL)} dzwonu średnich (lekcja 6.3). Raport zaokrągla końce do jednego miejsca: ${fmtFixed(iv.lo, 1)}–${fmtFixed(iv.hi, 1)} ms.`;
    },
    why: `To rachunek z raportu krok po kroku — każdą liczbę da się powtórzyć z danych jednego tygodnia. Nie wiemy jeszcze, co obiecuje „${lvl(LEVEL)}”. Następny krok wraca do dzwonu średnich z lekcji 6.1 i pokazuje, skąd bierze się ta obietnica.`,
    formulas: (s) => ivFormulas(reportIv(s), N_REPORT),
    apply: (s) => ({ ...s, phase: 'przedzial' }),
  },
  {
    id: 'dlaczego',
    title: 'Dlaczego to działa',
    what: (s) => {
      const w = windowOf(s);
      const iv = reportIv(s);
      const dist = roundTo(Math.abs(iv.m - s.pop.truth), 2);
      const inWin = dist <= w.half;
      return `Oś zwęża się do ${fmtInt(AXIS_NARROW[0])}–${fmtInt(AXIS_NARROW[1])} ms. Szary dzwon to [[rozkład z prób]]: gdzie lądują średnie z tygodni po ${sesjiGen(N_REPORT)}. Jego szerokość to błąd standardowy z prawdziwego odchylenia Areny: ${f2(w.sd)} / ${rootText(w.root)} = ${ms(w.se, 3)}. Środkowe ${lvl(LEVEL)} średnich leży w oknie wokół prawdy o połowie ${f2(Z95)} × ${f3(w.se)} = ${ms(w.half)} (pomarańczowy pas w tle).\n\nNasza średnia leży ${ms(dist)} od prawdy — ${inWin ? 'w oknie' : 'poza oknem'}. Teraz odwracamy: jeśli średnia jest nie dalej niż ${ms(w.half)} od prawdy, to prawda jest nie dalej niż ${ms(w.half)} od średniej. Okno przesunięte z prawdy na średnią to właśnie przedział.`;
    },
    why: (s) => {
      const w = windowOf(s);
      const iv = reportIv(s);
      const hit = covers(iv, s.pop.truth);
      return `W ${lvl(LEVEL)} tygodni średnia wpada w okno wokół prawdy, więc w ${lvl(LEVEL)} tygodni odcinek tej samej długości wokół średniej sięga prawdy. Przedział to odwrócona odległość — stąd pewność metody. Analityk nie zna ani prawdy, ani dzwonu, dlatego połowę bierze z odchylenia w próbie: ${ms(iv.half)} zamiast ${ms(w.half)}. Przedział z raportu ${hit ? 'obejmuje prawdę' : 'nie obejmuje prawdy — ten tydzień należy do nielicznych chybionych'}. Czy metoda naprawdę trafia ${fmtInt(LEVEL)} razy na ${fmtInt(COUNT)} — sprawdzimy na ${fmtCountCase(COUNT, 'tygodniu', 'tygodniach')}.`;
    },
    formulas: (s) => {
      const w = windowOf(s);
      const iv = reportIv(s);
      const mt = term('średnia z próby', iv.m, f2(iv.m), 'srednia');
      const tt = term('prawda', s.pop.truth, f2(s.pop.truth), 'prawda');
      const dist = roundTo(Math.abs(iv.m - s.pop.truth), 2);
      return [
        { result: term('błąd standardowy z prawdziwego odchylenia (ms)', w.se, f3(w.se), 'dzwon'), expr: [term('odchylenie populacji', w.sd, f2(w.sd)), '/', term(`pierwiastek z ${fmtInt(N_REPORT)}`, w.root, rootText(w.root))] },
        { result: term(`połowa okna ${lvl(LEVEL)} (ms)`, w.half, f2(w.half), 'okno'), expr: [term('mnożnik przedziału', Z95, f2(Z95)), '×', term('błąd standardowy', w.se, f3(w.se), 'dzwon')] },
        { result: term('odległość średniej od prawdy (ms)', dist, f2(dist), 'srednia'), expr: iv.m >= s.pop.truth ? [mt, '−', tt] : [tt, '−', mt] },
      ];
    },
    apply: (s) => ({ ...s, phase: 'dlaczego' }),
    animate: { duration: 6, lead: 'Zwężamy oś i rysujemy, gdzie lądują średnie z tygodni; potem przesuwamy okno z prawdy na średnią.', frame: windowFrame },
  },
  {
    id: 'plan',
    title: 'Sto tygodni',
    predict: predictHits,
    what: `Powtarzamy rachunek z kroku ${krok('przedzial')} dla kolejnych tygodni: co tydzień nowe ${sesji(N_REPORT)}, nowa średnia, nowe odchylenie w próbie i nowy przedział ${lvl(LEVEL)}. Na dole stoi przedział z raportu (tydzień 1); każdy następny stanie nad poprzednim, najnowszy na górze.`,
    why: 'W pracy prawdy nie znamy, ale generator świata ją zna (przerywana linia). Dlatego tylko tu da się policzyć, ile przedziałów ją obejmuje — na prawdziwych danych tego się nie sprawdzi.',
    apply: (s) => ({ ...s, phase: 'plan' }),
  },
  {
    id: 'sto',
    title: 'Sto przedziałów',
    what: (s) => {
      const sum = summarize(s.weeks, COUNT, Z95, s.pop.truth);
      return `Każdy tydzień dał własny przedział: pomarańczowy odcinek z kropką średniej. Przedziały obejmujące prawdę są cienkie i półprzezroczyste, chybiające — grube, z lampką na końcu bliższym prawdy. W tym losowaniu prawdę ${obejmuje(sum.hits)} ${ofCount(sum.hits, COUNT)} przedziałów. Ten odsetek to [[pokrycie]] (coverage): jak często metoda obejmuje prawdę.`;
    },
    why: `${lvl(LEVEL)} widać tu jako [[częstość]] w powtórzeniach, tak jak częstość przycięć w lekcji 2.1. Metoda przy ${sesjach(N_REPORT)} obejmuje prawdę średnio w ok. ${pct(COV50)} tygodni; na ${przedzialy(COUNT)} wychodzi zwykle od ${fmtInt(TYPICAL_HITS[0])} do ${fmtInt(TYPICAL_HITS[1])} trafień (tak jest w ${pct(TYPICAL_P)} powtórzeń stu tygodni). Następny krok patrzy na jeden odcinek z tego stosu.`,
    formulas: (s) => [hitFormula(summarize(s.weeks, COUNT, Z95, s.pop.truth).hits, COUNT)],
    apply: (s) => ({ ...s, phase: 'sto' }),
    animate: { duration: 9, lead: 'Liczymy przedziały dla kolejnych tygodni; każdy spada na stos.', frame: stackFrame },
  },
  {
    id: 'jeden',
    title: 'Jeden przedział',
    what: (s) => {
      const k = chosenWeek(s);
      const iv = intervalOf(s.report, k, Z95);
      const hit = covers(iv, s.pop.truth);
      const r = reportIv(s);
      const rHit = covers(r, s.pop.truth);
      const head = hit
        ? `Wyróżniamy przedział nr ${fmtInt(k + 1)}: ${ivRange(iv)}. Prawda (${ms(s.pop.truth)}) leży w nim — na pewno, a nie „na ${lvl(LEVEL)}”.`
        : `Wyróżniamy pierwszy chybiony przedział, nr ${fmtInt(k + 1)}: ${ivRange(iv)}. Prawda (${ms(s.pop.truth)}) leży poza nim — na pewno, a nie „z szansą ${lvl(100 - LEVEL)}”.`;
      return `${head} Tak samo przedział z raportu (nr 1, ${ivRange(r)}) ${rHit ? 'obejmuje prawdę' : 'nie obejmuje prawdy'} bez żadnego „prawdopodobnie”.`;
    },
    why: `Po policzeniu przedział ma stałe końce, a prawda jest stała. Albo ją obejmuje, albo nie — szansy ${lvl(LEVEL)} tu nie ma. ${lvl(LEVEL)} opisuje metodę w powtórzeniach: o jednym przedziale wiemy tylko, że powstał metodą, która obejmuje prawdę w ok. ${fmtInt(LEVEL)} tygodniach na ${fmtInt(COUNT)}. Zdanie „${lvl(LEVEL)} szans dla tego przedziału” ma sens dopiero w podejściu bayesowskim (lekcja 6.12). Następny krok zmienia poziom ufności.`,
    formulas: (s) => {
      const k = chosenWeek(s);
      return ivFormulas(intervalOf(s.report, k, Z95), N_REPORT).slice(2);
    },
    apply: (s) => ({ ...s, phase: 'jeden' }),
  },
  {
    id: 'poziom',
    title: 'Poziom ufności',
    controls: ['poziom'],
    what: (s) => {
      const z = zOf(s.level);
      const sum = summarize(s.weeks, COUNT, z, s.pop.truth);
      return `Suwak zmienia poziom ufności; teraz ${lvl(s.level)}, mnożnik ${f2(z)}. Tygodnie są te same, zmienia się tylko długość odcinków: każdy ma połowę ${f2(z)} × błąd standardowy swojego tygodnia. Prawdę ${obejmuje(sum.hits)} ${ofCount(sum.hits, COUNT)} przedziałów, średnia połowa szerokości to ${ms(sum.avgHalf, 3)}. Mnożniki: ${fmtList(LEVELS.map((l) => `${lvl(l)} → ${f2(zOf(l))}`))}.`;
    },
    why: () => {
      const lo = LEVELS[0];
      const hi = LEVELS[LEVELS.length - 1];
      const r = roundTo(zOf(lo) / Z95, 2);
      const R = roundTo(zOf(hi) / Z95, 2);
      return `Pewność i szerokość to wymiana. Przedział ${lvl(lo)} ma ${f2(zOf(lo))} / ${f2(Z95)} = ${f2(r)} długości przedziału ${lvl(LEVEL)} z tego samego tygodnia, czyli jest o ${pct(roundTo(1 - r, 2))} krótszy. Przedziały ${lvl(lo)} chybiają średnio ${razy(100 - lo)} na 100. Przedziały ${lvl(hi)} są ${krotnie(R, 2)} dłuższe (${f2(zOf(hi))} / ${f2(Z95)} = ${f2(R)}) i chybiają średnio ${razy(100 - hi)} na 100. Za węższy przedział płaci się częstszym chybianiem. Następny krok wraca do ${lvl(LEVEL)} i zmienia liczbę sesji.`;
    },
    formulas: (s) => {
      const z = zOf(s.level);
      const sum = summarize(s.weeks, COUNT, z, s.pop.truth);
      const out = [hitFormula(sum.hits, COUNT), avgHalfFormula(sum.halfSum100, COUNT)];
      if (s.level !== LEVEL)
        out.push({ result: term(`długość przedziału ${lvl(s.level)} jako część długości ${lvl(LEVEL)}`, roundTo(z / Z95, 2), f2(roundTo(z / Z95, 2)), 'przedzial'), expr: [term(`mnożnik ${lvl(s.level)}`, z, f2(z)), '/', term(`mnożnik ${lvl(LEVEL)}`, Z95, f2(Z95))] });
      return out;
    },
    apply: (s, env) => ({ ...s, phase: 'poziom', level: sliderOf(env.params.poziom, LEVELS, LEVEL) }),
  },
  {
    id: 'liczebnosc',
    title: 'Liczebność',
    controls: ['n'],
    what: (s) => {
      const n = s.weeks.n;
      const sum = summarize(s.weeks, COUNT, Z95, s.pop.truth);
      const root = roundTo(Math.sqrt(n), 2);
      const th = roundTo((Z95 * THEORY_SD) / root, 3);
      return `Suwak zmienia liczbę sesji w tygodniu; teraz ${sesji(n)}, poziom ${lvl(LEVEL)}. Przy każdej liczebności losujemy osobne ${tygodni(COUNT)}. Średnia połowa szerokości: ${ms(sum.avgHalf, 3)}. Rachunek bez losowania: mnożnik × odchylenie Areny / pierwiastek z liczebności = ${f2(Z95)} × ${f2(THEORY_SD)} / ${rootText(root)} = ${ms(th, 3)}. Prawdę ${obejmuje(sum.hits)} ${ofCount(sum.hits, COUNT)} przedziałów.`;
    },
    why: () => {
      const a = STEP_N_VALUES[0];
      const b = STEP_N_VALUES[STEP_N_VALUES.length - 1];
      return `Liczebność zmienia szerokość, a nie pewność. Odcinki kurczą się jak 1 / pierwiastek z liczebności: ${krotnie(b / a)} więcej sesji (${fmtInt(a)} → ${fmtInt(b)}) daje ${krotnie(Math.sqrt(b / a), 2)} krótsze przedziały, a pokrycie zostaje ok. ${fmtInt(LEVEL)} na ${fmtInt(COUNT)}. Przy ${sesjach(a)} metoda obejmuje prawdę trochę rzadziej, ok. ${fmtInt(Math.round(COVERAGE_95[a] * COUNT))} razy na ${fmtInt(COUNT)} (symulacja wielu tysięcy tygodni): błąd standardowy z małej próby sam się waha, a mnożnik ${f2(Z95)} tego nie uwzględnia. Wyjaśni to i naprawi lekcja 6.6. Zostaje odpowiedź dla kierownika.`;
    },
    formulas: (s) => {
      const sum = summarize(s.weeks, COUNT, Z95, s.pop.truth);
      return [avgHalfFormula(sum.halfSum100, COUNT), hitFormula(sum.hits, COUNT)];
    },
    apply: (s, env) => {
      const n = sliderOf(env.params.n, STEP_N_VALUES, N_REPORT);
      return { ...s, phase: 'liczebnosc', level: LEVEL, weeks: n === N_REPORT ? s.report : drawWeeks(env, 'arena', n, COUNT) };
    },
  },
  {
    id: 'odpowiedz',
    title: 'Odpowiedź',
    what: (s) => {
      const iv = reportIv(s);
      const inside = countWithin(s.pop.values, iv.lo, iv.hi);
      return `Zdanie do raportu: „Metoda, która w ${lvl(LEVEL)} powtórzeń obejmuje prawdziwą średnią, dała dla tego tygodnia ${fmtFixed(iv.lo, 1)}–${fmtFixed(iv.hi, 1)} ms; wartości z tego zakresu są zgodne z danymi”.\n\nNie piszemy: „${lvl(LEVEL)} szans, że średnia jest w tym przedziale” (krok ${krok('jeden')}), „${lvl(LEVEL)} graczy ma taki czas klatki” (w tym zakresie leży ${fmtInt(inside)} z ${sesjiGen(s.pop.values.length)} Areny, czyli ${pct(inside / s.pop.values.length)}) ani „następna średnia wpadnie tu na ${lvl(LEVEL)}” (pułapka 3).`;
    },
    why: `Odpowiedź dla kierownika: ${lvl(LEVEL)} to cecha metody liczenia, a nie tego jednego przedziału. Nie jest to odsetek graczy ani szansa dla przyszłej średniej. Pułapki pokazują te trzy błędne odczytania na pokazach.`,
    formulas: (s) => {
      const iv = reportIv(s);
      const inside = countWithin(s.pop.values, iv.lo, iv.hi);
      return [{ result: term('odsetek sesji Areny w przedziale', inside / s.pop.values.length, pct(inside / s.pop.values.length), 'przedzial'), expr: [term('sesje w przedziale', inside, fmtInt(inside)), '/', term('wszystkie sesje', s.pop.values.length, fmtInt(s.pop.values.length))] }];
    },
    apply: (s) => ({ ...s, phase: 'odpowiedz', level: LEVEL, weeks: s.report }),
  },
];

if (steps.length !== STEP_ORDER.length || steps.some((s, k) => s.id !== STEP_ORDER[k])) {
  throw new Error('Lekcja 6.5: STEP_ORDER w model.ts nie zgadza się z kolejnością kroków.');
}

// ───────────────────────────── lekcja ─────────────────────────────

const lesson: Lesson<State> = {
  id: '6.5',
  title: `Co obiecuje „${lvl(LEVEL)} przedział ufności”?`,
  part: 6,
  level: 'rdzeń',
  requires: ['6.2'],
  defaultSeed: DEFAULT_SEED_6_5,
  question: (s) => {
    const iv = reportIv(s);
    const lo = fmtFixed(iv.lo, 1);
    const hi = fmtFixed(iv.hi, 1);
    return `Raport tygodniowy: „Średni czas klatki w Arenie (${sesji(N_REPORT)} wylosowanych z tygodnia): ${fmtFixed(iv.m, 1)} ms, ${lvl(LEVEL)} przedział ufności ${lo}–${hi} ms”. Kierownik pyta: „Czyli na ${lvl(LEVEL)} średnia jest między ${lo} a ${hi}? I ${lvl(LEVEL)} graczy ma taki czas klatki?” Co ten [[przedział ufności]] (confidence interval) naprawdę obiecuje, a czego nie?`;
  },
  params: [
    { id: 'poziom', label: 'Poziom ufności', kind: 'slider', default: LEVEL, values: [...LEVELS], format: (v) => lvl(v) },
    { id: 'n', label: 'Liczba sesji w tygodniu', kind: 'slider', default: N_REPORT, values: [...STEP_N_VALUES], scale: 'log', format: (v) => sesji(v) },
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
