/**
 * Lekcja 5.7 — Próbkowanie warstwowe. Stan, osiem kroków, obraz.
 * Liczby populacji nie zależą od ziarna; od ziarna zależą tylko trzy wylosowane próby (prosta, proporcjonalna,
 * optymalna), pokazane jako pomarańczowe kropki i duże kropki szacunków na osi.
 */
import { ease } from '../../engine/anim';
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie, plural } from '../../engine/format';
import type { Env, Lesson, LiveFormula, FormulaTerm, PredictTask, SceneSpec, Step } from '../../engine/types';
import {
  BUDGET, CLASS_MS, CLASS_SD, H3, N_TOTAL, OPT, PER_BLOCK, PROP, SHARES, SIZES, TRUTH, biggestParts, frameVariance, neymanExact,
  parts, r2, seSrs, seStrat, seUnweighted, stepOpt, stepProp, stepSimple, sum3, unweightedCenter, weightedFromShown, type Drawn,
} from './model';
import { CLASS_LABELS, MS_AXIS, sceneOf, type Row } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State {
  k: number;
  srs: Drawn | null;
  prop: Drawn | null;
  opt: Drawn | null;
}

export const STEP_ORDER = ['warstwy', 'prosta', 'proporcjonalnie', 'zysk', 'gdzie', 'optymalny', 'udzialy', 'odpowiedz'] as const;
type StepId = (typeof STEP_ORDER)[number];
const at = (id: StepId): number => STEP_ORDER.indexOf(id) + 1;
export const PREDICT_STRATUM = '5.7-p-warstwa';
export const DEFAULT_SEED_57 = 49;

// ───────────────────────────── liczby stałe (bez ziarna) ─────────────────────────────

const VAR = frameVariance();
const SD_ALL = Math.sqrt(VAR.total);
const SD_ALL_TEXT = fmtFixed(SD_ALL, 2);
const SE_SRS = seSrs(VAR.total), SE_PROP = seStrat(PROP), SE_OPT = seStrat(OPT);
const SE_UNW = seUnweighted(OPT);
const UNW = unweightedCenter(OPT);
/** Dokładnie d miejsc; remis na ostatnim miejscu zawsze w górę (jak przy liczeniu z pokazanych liczb). */
export const fix = (x: number, d: number): string => fmtFixed(Math.round(x * 10 ** d + 1e-7) / 10 ** d, d);
export const seText = (x: number): string => fmtFixed(x, 3);
const W_TEXT = SHARES.map((w) => fmtFixed(w, 2));
const MS_TEXT = CLASS_MS.map((m) => fmtNum(m));
const SD_TEXT = CLASS_SD.map((s) => fmtNum(s));
const partText = (alloc: readonly number[]): string[] => parts(alloc).map((p) => fix(p, 4));
const shownSum = (alloc: readonly number[]): number => sum3(partText(alloc).map((t) => Number(t.replace(',', '.'))));

const term = (label: string, value: number, text: string, tag?: string): FormulaTerm => (tag ? { label, value, text, tag } : { label, value, text });
const cls = (h: number): string => `w${h}`;

/** Wzór „błąd standardowy = √(wkład + wkład + wkład)” dla przydziału. */
export function seFormula(alloc: readonly number[], label: string): LiveFormula {
  const pt = partText(alloc);
  const expr: Array<string | FormulaTerm> = ['√('];
  H3.forEach((h) => {
    if (h > 0) expr.push('+');
    expr.push(term(`wkład: ${CLASS_LABELS[h]}`, Number(pt[h].replace(',', '.')), pt[h], cls(h)));
  });
  expr.push(')');
  const se = seStrat(alloc);
  return { result: term(label, se, seText(se)), expr };
}
function partFormula(alloc: readonly number[], h: number): LiveFormula {
  const p = parts(alloc)[h];
  return {
    result: term(`wkład: ${CLASS_LABELS[h]}`, Number(fix(p, 4).replace(',', '.')), fix(p, 4), cls(h)),
    expr: [term('udział²', SHARES[h] ** 2, fmtNum(SHARES[h] ** 2, 4)), '×', term('odchylenie²', CLASS_SD[h] ** 2, fmtNum(CLASS_SD[h] ** 2)), '/', term('liczba w próbie', alloc[h], fmtInt(alloc[h]), 'proba')],
  };
}
function estimateFormula(d: Drawn, label: string): LiveFormula {
  const expr: Array<string | FormulaTerm> = [];
  H3.forEach((h) => {
    if (h > 0) expr.push('+');
    expr.push(term(`udział: ${CLASS_LABELS[h]}`, SHARES[h], W_TEXT[h]), '×', term(`średnia w próbie: ${CLASS_LABELS[h]}`, r2(d.means[h]), fmtFixed(r2(d.means[h]), 2), cls(h)));
  });
  const est = weightedFromShown(d.means);
  return { result: term(label, est, fix(est, 2), 'szacunki'), expr };
}

// ───────────────────────────── obraz ─────────────────────────────

const weighted = (env: Env): boolean => env.params.udzialy !== false;

function rowsOf(s: State, env: Env): Row[] {
  const rows: Row[] = [];
  if (s.k >= at('prosta') && s.srs) rows.push({ slot: 0, key: 'prosta', name: `prosta: ${seText(SE_SRS)} ms`, center: TRUTH, half: 2 * SE_SRS, est: s.srs.raw });
  if (s.k >= at('proporcjonalnie') && s.prop) {
    const full = s.k >= at('zysk');
    rows.push({ slot: 1, key: 'prop', name: full ? `proporcjonalna: ${seText(SE_PROP)} ms` : 'proporcjonalna', center: TRUTH, half: full ? 2 * SE_PROP : null, est: weightedFromShown(s.prop.means) });
  }
  if (s.k >= at('optymalny') && s.opt) {
    if (s.k === at('udzialy') && !weighted(env)) rows.push({ slot: 2, key: 'opt', name: `bez udziałów: ${seText(SE_UNW)} ms`, center: UNW, half: 2 * SE_UNW, est: s.opt.raw });
    else rows.push({ slot: 2, key: 'opt', name: `optymalna: ${seText(SE_OPT)} ms`, center: TRUTH, half: 2 * SE_OPT, est: weightedFromShown(s.opt.means) });
  }
  return rows;
}

function captionOf(s: State, env: Env): string {
  switch (s.k) {
    case 0: return `Każdy klocek to ${fmtInt(PER_BLOCK)} sesji Areny, wysokość to średni czas klatki. Klasy sprzętu są jeszcze wymieszane.`;
    case 1: return 'Trzy pasy to trzy warstwy. Szerokość pasa odpowiada liczbie sesji.';
    case 2: return 'Pomarańczowe kropki: sesje prostej próby. Wąs: szacunek ± 2 błędy standardowe; kreska przerywana: prawda.';
    case 3: return 'Próba proporcjonalna. Duża kropka na osi: szacunek z tej próby.';
    case 4: return 'Wąs próby proporcjonalnej jest krótszy niż prostej.';
    case 5: return 'Nad pasami: wkład każdej warstwy do błędu standardowego².';
    case 6: return 'Próba optymalna: więcej słabych, mniej mocnych.';
    case 7: return weighted(env)
      ? 'Średnie warstw pomnożone przez udziały: wąs wokół prawdy.'
      : 'Zwykła średnia z całej próby: wąs przesunięty w prawo, prawda poza nim.';
    default: return 'Ten sam budżet, trzy schematy: im krótszy wąs, tym dokładniej.';
  }
}

function sampleOf(s: State): Drawn | null {
  if (s.k >= at('optymalny')) return s.opt;
  if (s.k >= at('proporcjonalnie')) return s.prop;
  if (s.k >= at('prosta')) return s.srs;
  return null;
}

function view(s: State, env: Env): SceneSpec {
  const showParts = s.k === at('zysk') || s.k === at('gdzie') ? partText(PROP) : s.k === at('optymalny') ? partText(OPT) : null;
  return sceneOf({
    mix: s.k >= 1 ? 1 : 0,
    sample: sampleOf(s),
    parts: showParts,
    axis: s.k >= at('prosta') ? MS_AXIS(TRUTH) : null,
    rows: rowsOf(s, env),
    caption: captionOf(s, env),
    emphasize: s.k === at('gdzie') ? ['w0'] : undefined,
  });
}

const setup = (_env: Env): State => ({ k: 0, srs: null, prop: null, opt: null });

// ───────────────────────────── predykcja (krok 5) ─────────────────────────────

const STRATUM_OPTIONS = [
  { id: 's0', text: 'słaba' },
  { id: 's1', text: 'średnia' },
  { id: 's2', text: 'mocna' },
  { id: 'rowno', text: 'wszystkie mniej więcej po równo' },
];
const predictStratum: PredictTask = {
  kind: 'predykcja', id: PREDICT_STRATUM, title: 'która warstwa psuje najwięcej',
  prompt: `Przy przydziale proporcjonalnym (${PROP.join(' / ')}) **która warstwa wnosi najwięcej do błędu standardowego²?**`,
  input: { type: 'choice', options: STRATUM_OPTIONS },
  hints: [
    'Wkład warstwy zależy od jej udziału, od rozrzutu w niej i od liczby jej sesji w próbie.',
    'Przy przydziale proporcjonalnym liczba w próbie rośnie razem z udziałem, więc wkład jest proporcjonalny do udział × odchylenie².',
    `udział × odchylenie²: słaby ${W_TEXT[0]} × ${fmtNum(CLASS_SD[0] ** 2)}, średni ${W_TEXT[1]} × ${fmtNum(CLASS_SD[1] ** 2)}, mocny ${W_TEXT[2]} × ${fmtNum(CLASS_SD[2] ** 2)}.`,
  ],
  explanation: 'Wkład = udział² × odchylenie² / liczba w próbie. Odchylenie wchodzi do kwadratu, więc warstwa zmienna przeważa nad warstwą dużą.',
  reveal: (answer) => {
    const best = biggestParts(PROP);
    const ok = best.some((h) => `s${h}` === answer);
    const names = best.map((h) => STRATUM_OPTIONS[h].text).join(', ');
    const comment = ok
      ? 'Tak: odchylenie wchodzi do wzoru w kwadracie, więc zmienna warstwa przeważa, choć jest najmniejsza.'
      : answer === 's1'
        ? 'Kusi, bo średnia warstwa jest największa. Ale przy przydziale proporcjonalnym wielkość warstwy jest „opłacona” liczbą jej sesji w próbie; o wkładzie rozstrzyga rozrzut.'
        : `O wkładzie rozstrzyga odchylenie w kwadracie: ${fmtNum(CLASS_SD[0] ** 2)} ms² u słabych wobec ${fmtNum(CLASS_SD[1] ** 2)} i ${fmtNum(CLASS_SD[2] ** 2)} ms² w pozostałych warstwach.`;
    return { truthText: `${names} (${fix(parts(PROP)[best[0]], 4)})`, verdict: ok ? 'trafione' : 'daleko', comment };
  },
  samples: { correct: 's0', wrong: 's1' },
};

// ───────────────────────────── kroki ─────────────────────────────

const pl = (n: number, one: string, few: string, many: string): string => `${fmtInt(n)} ${plural(n, one, few, many)}`;
const allocText = (a: readonly number[]): string => a.map((n) => fmtInt(n)).join(' / ');

const steps: Array<Step<State>> = [
  {
    id: 'warstwy', title: 'Warstwy',
    what: `Dzielimy sesje Areny według klasy sprzętu. Każda klasa to [[warstwa]] (stratum): słaby ${fmtInt(SIZES[0])} sesji (${fmtPct(SHARES[0])}), średni ${fmtInt(SIZES[1])} (${fmtPct(SHARES[1])}), mocny ${fmtInt(SIZES[2])} (${fmtPct(SHARES[2])}). W pasie słabych klocki mają bardzo różne wysokości (odchylenie ${SD_TEXT[0]} ms), w pasie mocnych prawie równe (${SD_TEXT[2]} ms).\n\nPrawdziwa średnia w Arenie to [[średnia ważona]] średnich warstw: ${W_TEXT[0]} × ${MS_TEXT[0]} + ${W_TEXT[1]} × ${MS_TEXT[1]} + ${W_TEXT[2]} × ${MS_TEXT[2]} = ${fmtFixed(TRUTH, 2)} ms.`,
    why: `Klasę sprzętu znamy dla każdej sesji z góry, zanim cokolwiek wylosujemy. A klasy różnią się średnią (${MS_TEXT.join(', ')} ms) i rozrzutem. Tę wiedzę wykorzystamy przy losowaniu.`,
    formulas: () => [{
      result: term('średnia w Arenie', TRUTH, fmtFixed(TRUTH, 2), 'prawda'),
      expr: H3.flatMap((h) => [...(h > 0 ? ['+'] : []), term(`udział: ${CLASS_LABELS[h]}`, SHARES[h], W_TEXT[h]), '×', term(`średnia: ${CLASS_LABELS[h]}`, CLASS_MS[h], MS_TEXT[h], cls(h))]),
    }],
    apply: (s) => ({ ...s, k: 1 }),
    animate: {
      duration: 1.6, lead: 'Sortujemy klocki według klasy sprzętu.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneOf({ mix: ease(t), caption: captionOf(next, env) })),
    },
  },
  {
    id: 'prosta', title: 'Prosta próba jako punkt odniesienia',
    what: (s) => {
      const a = s.srs!.alloc;
      return `Losujemy ${fmtInt(BUDGET)} sesji z całej Areny, nie patrząc na sprzęt: [[prosta próba losowa]] (simple random sample). W tym losowaniu trafiło się: słaby ${fmtInt(a[0])}, średni ${fmtInt(a[1])}, mocny ${fmtInt(a[2])}. Przy innym ziarnie skład będzie inny, bo liczba sesji w każdej klasie skacze z próby na próbę.\n\n[[błąd standardowy|Błąd standardowy]] (standard error) takiej próby: odchylenie w całej Arenie / √liczba sesji = ${SD_ALL_TEXT} / √${fmtInt(BUDGET)} = ${seText(SE_SRS)} ms. Szacunek z tego losowania: ${fmtFixed(s.srs!.raw, 2)} ms.`;
    },
    why: `To punkt odniesienia: ${seText(SE_SRS)} ms chcemy pobić tym samym budżetem ${fmtInt(BUDGET)} sesji.`,
    formulas: () => [{
      result: term('błąd standardowy prostej próby', SE_SRS, seText(SE_SRS), 'prosta'),
      expr: [term('odchylenie w całej Arenie', SD_ALL, SD_ALL_TEXT), '/ √', term('liczba sesji', BUDGET, fmtInt(BUDGET), 'proba')],
    }],
    apply: (s, env) => ({ ...s, k: 2, srs: stepSimple(env) }),
  },
  {
    id: 'proporcjonalnie', title: 'Losujemy w każdej warstwie osobno',
    what: (s) => `Budżet dzielimy z góry: każda warstwa dostaje ${fmtInt(BUDGET)} × swój udział, czyli ${allocText(PROP)}. W każdej warstwie losujemy osobno. To [[próbkowanie warstwowe]] (stratified sampling) z [[przydział proporcjonalny|przydziałem proporcjonalnym]] (proportional allocation).\n\nSzacunek to średnia ważona średnich warstw, z udziałami jako mnożnikami. W tym losowaniu: ${W_TEXT[0]} × ${fmtFixed(r2(s.prop!.means[0]), 2)} + ${W_TEXT[1]} × ${fmtFixed(r2(s.prop!.means[1]), 2)} + ${W_TEXT[2]} × ${fmtFixed(r2(s.prop!.means[2]), 2)} = ${fix(weightedFromShown(s.prop!.means), 2)} ms.`,
    why: `Składu próby nie zostawiamy losowi: słabych jest zawsze ${fmtInt(PROP[0])}, tak jak wynika z ich udziału w Arenie. Losowe zostaje tylko to, które sesje trafią do próby w każdej warstwie.`,
    formulas: (s) => [
      ...H3.map((h): LiveFormula => ({ result: term(`liczba w próbie: ${CLASS_LABELS[h]}`, PROP[h], fmtInt(PROP[h]), 'proba'), expr: [term('budżet', BUDGET, fmtInt(BUDGET)), '×', term(`udział: ${CLASS_LABELS[h]}`, SHARES[h], W_TEXT[h], cls(h))] })),
      estimateFormula(s.prop!, 'szacunek z próby proporcjonalnej'),
    ],
    apply: (s, env) => ({ ...s, k: 3, prop: stepProp(env) }),
  },
  {
    id: 'zysk', title: 'Skąd zysk',
    what: () => {
      const pt = partText(PROP);
      return `Błąd standardowy² liczymy osobno w każdej warstwie i dodajemy: udział² × odchylenie² / liczba w próbie. Słaby: ${fmtNum(SHARES[0] ** 2, 4)} × ${fmtNum(CLASS_SD[0] ** 2)} / ${PROP[0]} = ${pt[0]}; średni: ${fmtNum(SHARES[1] ** 2, 4)} × ${fmtNum(CLASS_SD[1] ** 2)} / ${PROP[1]} = ${pt[1]}; mocny: ${fmtNum(SHARES[2] ** 2, 4)} × ${fmtNum(CLASS_SD[2] ** 2)} / ${PROP[2]} = ${pt[2]}.\n\nBłąd standardowy = √(${pt.join(' + ')}) = ${seText(SE_PROP)} ms, mniej niż ${seText(SE_SRS)} ms prostej próby.`;
    },
    why: `We wzorze nie ma różnic MIĘDZY klasami, zostaje tylko rozrzut WEWNĄTRZ warstw. Różnice średnich to ${fmtFixed(VAR.between, 1)} z ${fmtFixed(VAR.total, 1)} ms² wariancji w Arenie (${fmtPct(VAR.between / VAR.total)}); przy ustalonym składzie próby przestają szkodzić.`,
    formulas: () => [...H3.map((h) => partFormula(PROP, h)), seFormula(PROP, 'błąd standardowy (proporcjonalna)')],
    apply: (s) => ({ ...s, k: 4 }),
  },
  {
    id: 'gdzie', title: 'Gdzie leży błąd', predict: predictStratum,
    what: () => {
      const pt = partText(PROP);
      return `Słaba warstwa wnosi ${pt[0]}, czyli ${fmtPct(Number(pt[0].replace(',', '.')) / shownSum(PROP))} całego błędu², choć ma tylko ${fmtPct(SHARES[0])} sesji. Średnia warstwa, największa, wnosi ${pt[1]}, a mocna ${pt[2]}.`;
    },
    why: `Odchylenie słabych (${SD_TEXT[0]} ms) jest ${krotnie(CLASS_SD[0] / CLASS_SD[1])} większe niż średnich i wchodzi do wzoru w kwadracie. Zmienna warstwa potrzebuje więcej sesji, a w mocnej, prawie równej, wystarczy mniej.`,
    formulas: () => {
      const pt = partText(PROP).map((t) => Number(t.replace(',', '.')));
      const tt = partText(PROP);
      return [{
        result: term('część błędu² od słabych', pt[0] / shownSum(PROP), fmtPct(pt[0] / shownSum(PROP)), 'w0'),
        expr: [term('wkład: słaby', pt[0], tt[0], 'w0'), '/ (', term('wkład: słaby', pt[0], tt[0], 'w0'), '+', term('wkład: średni', pt[1], tt[1], 'w1'), '+', term('wkład: mocny', pt[2], tt[2], 'w2'), ')'],
      }];
    },
    apply: (s) => ({ ...s, k: 5 }),
  },
  {
    id: 'optymalny', title: 'Przydział optymalny',
    what: () => {
      const ws = H3.map((h) => SHARES[h] * CLASS_SD[h]), ex = neymanExact();
      const wsT = ws.map((x) => fmtNum(x, 2));
      return `[[przydział optymalny|Przydział optymalny]] (optimal (Neyman) allocation): liczba w warstwie = ${fmtInt(BUDGET)} × (udział × odchylenie) / suma (udział × odchylenie). Udział × odchylenie: słaby ${W_TEXT[0]} × ${SD_TEXT[0]} = ${wsT[0]}, średni ${W_TEXT[1]} × ${SD_TEXT[1]} = ${wsT[1]}, mocny ${W_TEXT[2]} × ${SD_TEXT[2]} = ${wsT[2]}; suma ${fmtNum(sum3(ws), 2)}.\n\nSłaby: ${fmtInt(BUDGET)} × ${wsT[0]} / ${fmtNum(sum3(ws), 2)} = ${fmtFixed(ex[0], 1)}; średni ${fmtFixed(ex[1], 1)}; mocny ${fmtFixed(ex[2], 1)}. Zaokrąglamy tak, żeby suma została ${fmtInt(BUDGET)}: ${allocText(OPT)}. Błąd standardowy spada do ${seText(SE_OPT)} ms.`;
    },
    why: `Każdą sesję wydajemy tam, gdzie najbardziej zmniejsza błąd: słabych bierzemy ${fmtInt(OPT[0])} zamiast ${fmtInt(PROP[0])}, mocnych ${fmtInt(OPT[2])} zamiast ${fmtInt(PROP[2])}. Błąd spada z ${seText(SE_PROP)} do ${seText(SE_OPT)} ms przy tym samym budżecie.`,
    formulas: () => {
      const ws = H3.map((h) => SHARES[h] * CLASS_SD[h]), ex = neymanExact(), sumT = fmtNum(sum3(ws), 2);
      return [
        { result: term('suma (udział × odchylenie)', sum3(ws), sumT), expr: H3.flatMap((h) => [...(h > 0 ? ['+'] : []), term(`udział: ${CLASS_LABELS[h]}`, SHARES[h], W_TEXT[h]), '×', term(`odchylenie: ${CLASS_LABELS[h]}`, CLASS_SD[h], SD_TEXT[h], cls(h))]) },
        ...H3.map((h): LiveFormula => ({
          result: term(`przydział dokładny: ${CLASS_LABELS[h]}`, ex[h], fmtFixed(ex[h], 1), cls(h)),
          expr: [term('budżet', BUDGET, fmtInt(BUDGET)), '×', term(`udział × odchylenie: ${CLASS_LABELS[h]}`, ws[h], fmtNum(ws[h], 2)), '/', term('suma (udział × odchylenie)', sum3(ws), sumT)],
          note: `po zaokrągleniu: ${fmtInt(OPT[h])}`,
        })),
        seFormula(OPT, 'błąd standardowy (optymalna)'),
      ];
    },
    apply: (s, env) => ({ ...s, k: 6, opt: stepOpt(env) }),
  },
  {
    id: 'udzialy', title: 'Mnożenie przez udział jest obowiązkowe', controls: ['udzialy'],
    what: (s) => {
      const d = s.opt!;
      const terms = H3.map((h) => `${fmtInt(OPT[h])} × ${MS_TEXT[h]}`).join(' + ');
      const tot = sum3(H3.map((h) => OPT[h] * CLASS_MS[h]));
      return `Przy przydziale ${allocText(OPT)} słabych jest w próbie ${fmtPct(OPT[0] / BUDGET, 1)}, a w Arenie ${fmtPct(SHARES[0])}. Zwykła średnia z całej próby słucha więc słabych za bardzo. Ustawia się średnio tu: ${terms} = ${fmtInt(tot)}, a ${fmtInt(tot)} / ${fmtInt(BUDGET)} = ${fmtNum(UNW, 3)} ms, czyli o ${fmtNum(UNW - TRUTH, 3)} ms za dużo.\n\nW tym losowaniu: średnia z całej próby ${fmtFixed(d.raw, 2)} ms, a średnie warstw pomnożone przez udziały ${fix(weightedFromShown(d.means), 2)} ms. Przełącznik pod sceną pokazuje jeden albo drugi wynik na osi.`;
    },
    why: 'Przydział inny niż proporcjonalny zmienia skład próby. Mnożenie średnich warstw przez udział w Arenie odwraca to zniekształcenie; ogólny przepis na takie odwracanie da lekcja 5.9.',
    formulas: (s) => [
      {
        result: term('średnia z całej próby (średnio)', UNW, fmtNum(UNW, 3), 'opt'),
        expr: ['(', ...H3.flatMap((h) => [...(h > 0 ? ['+'] : []), term(`liczba w próbie: ${CLASS_LABELS[h]}`, OPT[h], fmtInt(OPT[h]), 'proba'), '×', term(`średnia: ${CLASS_LABELS[h]}`, CLASS_MS[h], MS_TEXT[h], cls(h))]), ')', '/', term('budżet', BUDGET, fmtInt(BUDGET))],
      },
      estimateFormula(s.opt!, 'szacunek z udziałami (to losowanie)'),
    ],
    apply: (s) => ({ ...s, k: 7 }),
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: () => {
      const ratio = Number(fmtFixed((SE_SRS / SE_OPT) ** 2, 1).replace(',', '.'));
      return `Trzy wąsy na osi: prosta ${seText(SE_SRS)} → proporcjonalna ${seText(SE_PROP)} → optymalna ${seText(SE_OPT)} ms. Wariancja (kwadrat błędu) prostej próby jest ${krotnie(ratio)} większa niż optymalnej, więc tę samą dokładność przydział optymalny daje z ${fmtInt(BUDGET)} / ${fmtFixed(ratio, 1)} = ${fmtInt(BUDGET / ratio)} sesji.\n\nDecyzja: rozdzielić. ${pl(OPT[0], 'słaba', 'słabe', 'słabych')}, ${pl(OPT[1], 'średnia', 'średnie', 'średnich')} i ${pl(OPT[2], 'mocna', 'mocne', 'mocnych')} ${plural(OPT[2], 'sesja', 'sesje', 'sesji')}; wynik łączymy, mnożąc średnie warstw przez ${W_TEXT.join(' / ')}.`;
    },
    why: `To konkretny plan dla budżetu ${fmtInt(BUDGET)}: jak rozdzielić zapis i jak policzyć wynik.`,
    formulas: () => [{
      result: term('ile razy większa wariancja prostej próby', (SE_SRS / SE_OPT) ** 2, fmtFixed((SE_SRS / SE_OPT) ** 2, 1)),
      expr: [term('błąd prostej próby', SE_SRS, seText(SE_SRS), 'prosta'), '² /', term('błąd próby optymalnej', SE_OPT, seText(SE_OPT), 'opt'), '²'],
    }],
    apply: (s) => ({ ...s, k: 8 }),
  },
];

const lesson: Lesson<State> = {
  id: '5.7',
  title: `Jak rozdzielić ${fmtInt(BUDGET)} sesji między sprzęt?`,
  part: 5,
  level: 'rdzeń',
  requires: ['5.3'],
  defaultSeed: DEFAULT_SEED_57,
  question: `Masz budżet na pełny zapis klatek z ${fmtInt(BUDGET)} sesji w Arenie. Wczoraj było ${fmtInt(SIZES[0])} sesji na słabym sprzęcie, ${fmtInt(SIZES[1])} na średnim i ${fmtInt(SIZES[2])} na mocnym (razem ${fmtInt(N_TOTAL)}). Średni czas klatki na słabym sprzęcie bardzo się waha między sesjami (odchylenie ${SD_TEXT[0]} ms), na mocnym prawie wcale (${SD_TEXT[2]} ms). Losować ${fmtInt(BUDGET)} sesji z całości czy rozdzielić je między klasy sprzętu? A jeśli rozdzielić, to jak?`,
  params: [{ id: 'udzialy', label: 'Mnóż średnie warstw przez udział', help: 'Wyłączone: zwykła średnia z całej próby.', kind: 'toggle', default: true }],
  setup,
  steps,
  view,
  sandbox,
  traps,
  tasks,
  sheet,
};
export default lesson;
