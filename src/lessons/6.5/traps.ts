/**
 * Lekcja 6.5 — pułapki.
 *   1. „95% szans, że prawda jest w tym przedziale” — 20 przedziałów z różnych tygodni, prawda zakryta;
 *      akcja „Odsłoń prawdę”: każdy albo trafia, albo nie.
 *   2. „95% sesji mieści się w przedziale” — przedział z raportu na histogramie 2 000 sesji: w środku ok. 21%.
 *   3. „Następna średnia wpadnie w przedział na 95%” — akcja „1 000 par tygodni”: trafia ok. 83%.
 */
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import {
  AXIS_NARROW,
  AXIS_WIDE,
  COUNT,
  LEVEL,
  N_REPORT,
  PAIRS,
  PAIRS_SHOWN,
  REPORT,
  THEORY,
  TRAP1_COUNT,
  countWithin,
  drawPairs,
  drawWeeks,
  halfTheory,
  intervalOf,
  pairHit,
  pairHitTheory,
  population,
  roundTo,
  sessionShareWithin,
  summarize,
  zOf,
  type Interval,
  type Pairs,
  type Population,
  type Weeks,
} from './model';
import { L_SMALL, f2, ivDash, lvl, ofCount, przedzialy, scene, sesjach, sesji, sesjiGen, stackRows, type Row } from './scene';

const Z95 = zOf(LEVEL);
/** Paczka tygodni pułapki 1 — inne tygodnie niż w krokach. */
const TRAP1_BATCH = 1;

// ───────────────────────────── pułapka 1 ─────────────────────────────

interface T1State {
  pop: Population;
  weeks: Weeks;
  reveal: boolean;
}

const trap1Demo: Demo<T1State> = {
  params: [],
  init: (env) => ({ pop: population(env), weeks: drawWeeks(env, 'arena', N_REPORT, TRAP1_COUNT, TRAP1_BATCH), reveal: false }),
  view(s): SceneSpec {
    const sum = summarize(s.weeks, TRAP1_COUNT, Z95, s.pop.truth);
    return scene(L_SMALL, {
      domain: AXIS_NARROW,
      axisTitle: 'średni czas klatki (ms)',
      truth: s.reveal ? { value: s.pop.truth, text: `prawda: ${f2(s.pop.truth)} ms` } : null,
      rows: stackRows(s.weeks, TRAP1_COUNT, Z95, s.reveal ? s.pop.truth : null),
      total: TRAP1_COUNT,
      counter: s.reveal ? `łapie: ${ofCount(sum.hits, TRAP1_COUNT)}` : null,
      caption: s.reveal
        ? `Prawda odsłonięta: cienkie odcinki ją obejmują, grube z lampką — nie.`
        : `${przedzialy(TRAP1_COUNT)} ${lvl(LEVEL)} z różnych tygodni po ${sesjiGen(N_REPORT)}. Prawda zakryta.`,
    });
  },
  readouts(s): Readout[] {
    const sum = summarize(s.weeks, TRAP1_COUNT, Z95, s.pop.truth);
    return [{ label: 'przedziały obejmujące prawdę', text: s.reveal ? ofCount(sum.hits, TRAP1_COUNT) : 'prawda zakryta', strong: true }];
  },
  actions: [
    {
      id: 'odslon',
      label: 'Odsłoń prawdę',
      *run(s) {
        return { ...s, reveal: true };
      },
    },
  ],
};

// ───────────────────────────── pułapka 2 ─────────────────────────────

interface T2State {
  pop: Population;
  iv: Interval;
}

/** Średnia połowa szerokości z rachunku przy 50 sesjach i udział sesji Areny w tak szerokim pasie wokół średniej. */
const H50 = halfTheory(Z95, THEORY.sd, N_REPORT);
const SHARE = sessionShareWithin(H50);

const trap2Demo: Demo<T2State> = {
  params: [],
  init: (env) => ({ pop: population(env), iv: intervalOf(drawWeeks(env, 'arena', N_REPORT), 0, Z95) }),
  view(s): SceneSpec {
    const L = L_SMALL;
    const row: Row = { key: 'w0', lo: s.iv.lo, hi: s.iv.hi, m: s.iv.m, hit: null, info: `przedział z raportu: ${ivDash(s.iv)}`, y: L.axis + 9.6 };
    return scene(L, {
      domain: AXIS_WIDE,
      axisTitle: 'średni czas klatki sesji (ms)',
      truth: { value: s.pop.truth, text: `prawdziwa średnia: ${f2(s.pop.truth)} ms` },
      hist: { values: s.pop.values, bin: 0.5, maxH: 8.6 },
      band: { lo: s.iv.lo, hi: s.iv.hi },
      rows: [row],
      total: 1,
      callout: { key: 'w0', text: `przedział z raportu: ${ivDash(s.iv)}` },
      caption: `Niebieskie słupki: wszystkie ${sesji(s.pop.values.length)} Areny. Pomarańczowy pas: przedział ufności z jednego tygodnia.`,
    });
  },
  readouts(s): Readout[] {
    const k = countWithin(s.pop.values, s.iv.lo, s.iv.hi);
    const n = s.pop.values.length;
    return [
      { label: 'sesje w przedziale', text: `${fmtInt(k)} z ${fmtInt(n)}`, tag: 'przedzial' },
      { label: 'odsetek sesji w przedziale', text: fmtPct(k / n, 1), value: k / n, tag: 'przedzial', strong: true },
      { label: `średnio dla przedziałów z ${sesjiGen(N_REPORT)} (rachunek)`, text: fmtPct(SHARE, 1), value: SHARE },
    ];
  },
  formulas(s) {
    const k = countWithin(s.pop.values, s.iv.lo, s.iv.hi);
    const n = s.pop.values.length;
    return [{ result: { label: 'odsetek sesji w przedziale', value: k / n, text: fmtPct(k / n, 1), tag: 'przedzial' }, expr: [{ label: 'sesje w przedziale', value: k, text: fmtInt(k) }, '/', { label: 'wszystkie sesje', value: n, text: fmtInt(n) }] }];
  },
};

// ───────────────────────────── pułapka 3 ─────────────────────────────

interface T3State {
  pairs: Pairs;
  truth: number;
  /** Ile par już policzono (licznik). */
  done: number;
}

const PAIR_P = pairHitTheory(Z95);

function pairCount(s: T3State): number {
  let h = 0;
  for (let k = 0; k < s.done; k++) if (pairHit(s.pairs, k, Z95).hit) h++;
  return h;
}

const trap3Demo: Demo<T3State> = {
  params: [],
  init: (env) => ({ pairs: drawPairs(env), truth: population(env).truth, done: PAIRS_SHOWN }),
  view(s): SceneSpec {
    const rows: Row[] = [];
    for (let k = 0; k < PAIRS_SHOWN; k++) {
      const p = pairHit(s.pairs, k, Z95);
      rows.push({ key: `w${k}`, lo: p.iv.lo, hi: p.iv.hi, m: p.iv.m, hit: p.hit, point: p.m2, info: `para ${fmtInt(k + 1)}: przedział ${ivDash(p.iv)}, średnia drugiego tygodnia ${f2(p.m2)} ms — ${p.hit ? 'w środku' : 'poza'}` });
    }
    return scene(L_SMALL, {
      domain: AXIS_NARROW,
      axisTitle: 'średni czas klatki (ms)',
      truth: { value: s.truth, text: `prawda: ${f2(s.truth)} ms` },
      rows,
      total: PAIRS_SHOWN,
      counter: `druga średnia w środku: ${ofCount(pairCount(s), s.done)}`,
      caption: `${fmtInt(PAIRS_SHOWN)} pierwszych par: pomarańczowy odcinek — przedział z tygodnia A, mały romb w kolorze osi — średnia tygodnia B. Grubo z lampką: romb poza odcinkiem.`,
    });
  },
  readouts(s): Readout[] {
    const h = pairCount(s);
    return [
      { label: 'pary, w których druga średnia wpada w przedział', text: ofCount(h, s.done), strong: true },
      { label: 'odsetek w tym losowaniu', text: fmtPct(h / s.done, 1), value: h / s.done, strong: true },
      { label: `rachunek: 2 × Φ(${f2(Z95)} / √2) − 1`, text: fmtPct(PAIR_P, 1), value: PAIR_P },
    ];
  },
  actions: [
    {
      id: 'pary',
      label: `${fmtInt(PAIRS)} par tygodni`,
      *run(s) {
        let cur = { ...s, done: PAIRS_SHOWN };
        while (cur.done < PAIRS) {
          cur = { ...cur, done: Math.min(PAIRS, cur.done + 120) };
          if (cur.done < PAIRS) yield cur;
        }
        return cur;
      },
      progress: (s) => s.done / PAIRS,
    },
  ],
};

// ───────────────────────────── teksty ─────────────────────────────

const R = REPORT;
const ROOT2 = roundTo(Math.SQRT2, 2);
const RATIO = roundTo(Z95 / ROOT2, 2);

export const traps: Trap[] = [
  {
    id: 'szansa',
    title: `${lvl(LEVEL)} szans dla jednego przedziału`,
    claim: `„Jest ${lvl(LEVEL)} szans, że prawdziwa średnia leży między ${fmtFixed(R.lo, 1)} a ${fmtFixed(R.hi, 1)} ms.”`,
    body: `Brzmi naturalnie, ale po policzeniu przedział ma stałe końce, a prawdziwa średnia Areny też jest stała. Albo leży w środku, albo nie — nic tu się już nie losuje. ${lvl(LEVEL)} opisuje metodę: gdyby powtarzać badanie, ok. ${fmtInt(LEVEL)} na ${fmtInt(COUNT)} tak liczonych przedziałów obejmie prawdę. O jednym przedziale wiemy tylko, że pochodzi z takiej metody. Poprawnie: „metoda, która w ${lvl(LEVEL)} powtórzeń obejmuje prawdę, dała ${fmtFixed(R.lo, 1)}–${fmtFixed(R.hi, 1)} ms”.`,
    watch: `Kliknij „Odsłoń prawdę”. Każdy z ${przedzialy(TRAP1_COUNT)} ma inne końce i po odsłonięciu każdy albo sięga przerywanej linii, albo nie. Spróbuj wskazać ten, który był „${lvl(LEVEL)} pewny”.`,
    demo: trap1Demo,
    fix: { lessonId: '6.12', text: 'Przedział wiarygodności — tam zdanie o szansie dla jednego przedziału ma sens' },
  },
  {
    id: 'sesje',
    title: `${lvl(LEVEL)} sesji w przedziale`,
    claim: `„${lvl(LEVEL)} sesji w Arenie ma czas klatki od ${fmtFixed(R.lo, 1)} do ${fmtFixed(R.hi, 1)} ms.”`,
    body: `Kusi przy wykresach z wąsami, gdzie odcinek wygląda jak „zakres typowych wartości”. Ale przedział ufności mówi o średniej, a nie o pojedynczych sesjach. Jego połowa to ${f2(Z95)} × błąd standardowy, czyli ${f2(Z95)} × odchylenie / pierwiastek z liczebności — przy ${sesjach(N_REPORT)} cały odcinek jest ok. ${krotnie(Math.sqrt(N_REPORT), 0)} węższy niż pas, w którym leży ${lvl(LEVEL)} sesji (± ${f2(Z95)} odchylenia sesji). W tak wąskim pasie wokół średniej leży średnio tylko ok. ${fmtPct(SHARE)} sesji Areny (rachunek z rozkładu generatora). Pytanie o zakres sesji to przedział predykcji albo tolerancji.`,
    watch: 'Porównaj pomarańczowy pas z niebieskim histogramem wszystkich sesji i odczytaj, jaki ich odsetek leży w środku.',
    demo: trap2Demo,
    fix: { lessonId: '6.14', text: 'Przedział predykcji i tolerancji — zakres dla sesji, a nie dla średniej' },
  },
  {
    id: 'nastepna',
    title: 'Następna średnia w przedziale',
    claim: `„W przyszłym tygodniu powtórzymy pomiar i nowa średnia na ${lvl(LEVEL)} wpadnie w ${fmtFixed(R.lo, 1)}–${fmtFixed(R.hi, 1)} ms.”`,
    body: `Przedział obejmuje w ${lvl(LEVEL)} powtórzeń prawdę, która stoi w miejscu. Następna średnia też się waha, a przedział zbudowano wokół pierwszej, też wahającej się średniej. Różnica dwóch niezależnych średnich ma odchylenie pierwiastek z 2 razy większe niż każda z nich: ${fmtFixed(ROOT2, 2)} × błąd standardowy. Połowa przedziału to ${f2(Z95)} błędu standardowego, czyli tylko ${f2(Z95)} / ${f2(ROOT2)} = ${f2(RATIO)} odchylenia różnicy. Tak blisko leży ok. ${fmtPct(PAIR_P)} różnic (rachunek: 2 × Φ(${f2(Z95)} / √2) − 1 = ${fmtFixed(PAIR_P, 3)}, gdzie Φ to część dzwonu leżąca na lewo od danej liczby odchyleń — lekcja 3.9), a nie ${lvl(LEVEL)}. Gdzie wypadnie następny wynik, mówi przedział predykcji — jest szerszy.`,
    watch: `Kliknij „${fmtInt(PAIRS)} par tygodni” i porównaj odsetek par, w których druga średnia wpada w przedział pierwszej, z rachunkiem.`,
    demo: trap3Demo,
    fix: { lessonId: '6.14', text: 'Przedział predykcji — gdzie wypadnie następny wynik' },
  },
];
