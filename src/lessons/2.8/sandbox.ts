/**
 * Lekcja 2.8 — piaskownica: liczba sesji n, liczba sesji „po” k, przełącznik „kolejność wyboru ma znaczenie”.
 * Widok „lista”: każdy przydział (albo każdy wybór po kolei) jako rząd klocków S1…Sn — gdy jest ich najwyżej LIST_MAX.
 * Widok „trójkąt”: trójkąt Pascala do rzędu n z podświetlonym koszykiem k.
 * Bez losowania: wszystko to rachunek.
 */
import { fmtCount, fmtInt } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { BlockItem, Demo, FormulaTerm, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { LIST_MAX, SANDBOX_N, combinations, factorial, falling, fallingFactors, maskOf, nChooseK, orderings, pascalRow } from './model';
import { binBox, binWalls, bottomLabel, frameFor, label, listLayout, pascalGeo, pascalNumbers, pegItems, rowItems, sName, scene, titleLabel } from './scene';

export interface SandboxState {
  n: number;
  k: number;
  /** Czy suwak k był większy niż n (wtedy k = n). */
  clamped: boolean;
  ordered: boolean;
  view: 'lista' | 'trojkat';
}

const FR = frameFor(SCENE_AREA.piaskownica);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);
const DEFAULT = { n: 6, k: 3 };

/** Ile rzędów ma lista: wybory po kolei albo przydziały bez kolejności. */
export const listCount = (n: number, k: number, ordered: boolean): number => (ordered ? falling(n, k) : nChooseK(n, k));

const term = (label: string, value: number, tag?: string): FormulaTerm => ({ label, value, text: fmtInt(value), ...(tag ? { tag } : {}) });
const product = (label: (i: number) => string, xs: number[]): Array<string | FormulaTerm> => xs.flatMap((x, i) => [...(i > 0 ? ['×'] : []), term(label(i), x)]);
const sesji = (n: number): string => fmtCount(n, 'sesja', 'sesje', 'sesji');

/** Rzędy listy: maska „po”, klucz i opis po najechaniu. */
function listRows(s: SandboxState): Array<{ key: string; mask: number; info: string }> {
  const out: Array<{ key: string; mask: number; info: string }> = [];
  for (const set of combinations(s.n, s.k)) {
    const m = maskOf(set);
    const po = set.length ? set.map(sName).join(', ') : 'żadna';
    if (!s.ordered) out.push({ key: `r${m}`, mask: m, info: `„po”: ${po}` });
    else orderings(set).forEach((o, p) => out.push({ key: p === 0 ? `r${m}` : `o${m}-${p}`, mask: m, info: `wybór po kolei: ${o.map(sName).join(' → ') || 'nic'}` }));
  }
  return out;
}

function listScene(s: SandboxState): SceneSpec {
  const count = listCount(s.n, s.k, s.ordered);
  const what = s.ordered ? 'wybory po kolei' : 'przydziały';
  const labels: LabelItem[] = [titleLabel(FR, `${sesji(s.n)}, ${fmtInt(s.k)} „po”: ${what}`)];
  const blocks: BlockItem[] = [];
  if (count <= LIST_MAX) {
    const rows = listRows(s);
    const L = listLayout(rows.length, s.n, { x: 10, y: 40, w: FR.area.W - 20, h: FR.area.H - 84 });
    rows.forEach((r, i) => blocks.push(...rowItems(FR, r.key, s.n, r.mask, { x0: L.x0(i), y: L.y(i), pitch: L.pitch, w: L.w, h: L.h, info: r.info, tags: ['lista'] })));
    labels.push(bottomLabel(FR, `na liście: ${fmtCount(count, 'rząd', 'rzędy', 'rzędów')}`, { tags: ['lista'] }));
  } else {
    labels.push(label(FR, 'za-duzo', FR.area.W / 2, FR.area.H / 2, `${fmtCount(count, 'rząd', 'rzędy', 'rzędów')} — za dużo, żeby narysować (najwyżej ${fmtInt(LIST_MAX)})`, { style: 'normal' }));
    labels.push(bottomLabel(FR, 'przełącz widok na trójkąt Pascala albo zmniejsz n'));
  }
  return scene(FR, {
    blocks,
    labels,
    caption: `Rząd to ${s.ordered ? 'jeden wybór po kolei: ten sam zbiór wskazany w innej kolejności daje osobny rząd' : 'jeden przydział'}. Pomarańczowe klocki: sesje „po”, niebieskie: „przed”. Najedź na klocek, żeby zobaczyć szczegóły.`,
  });
}

const DEPTH = 22;

function triangleScene(s: SandboxState): SceneSpec {
  const g = pascalGeo(FR.area, s.n, { top: 64, bottom: 96 });
  const labels: LabelItem[] = [
    titleLabel(FR, `trójkąt Pascala: ${fmtCount(s.n, 'rząd', 'rzędy', 'rzędów')} kołków`),
    ...pascalNumbers(FR, g, DEPTH, s.k, pascalRow),
    bottomLabel(FR, `koszyk „po: ${fmtInt(s.k)}”: ${fmtCount(nChooseK(s.n, s.k), 'droga', 'drogi', 'dróg')} z ${fmtInt(2 ** s.n)}`, { tags: ['koszyk-k'] }),
  ];
  return scene(FR, {
    pegs: pegItems(FR, g),
    paths: binWalls(FR, g, DEPTH),
    frames: [binBox(FR, g, DEPTH, s.k)],
    labels,
    caption: `Liczba przy kołku: iloma drogami kulka do niego dochodzi; pod koszykiem: iloma do niego wpada. Koszyk w ramce: ${fmtCount(s.k, 'skręt', 'skręty', 'skrętów')} w prawo, czyli ${fmtInt(s.k)} „po”.`,
  });
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba sesji n', kind: 'slider', default: DEFAULT.n, min: SANDBOX_N.min, max: SANDBOX_N.max, step: 1, format: fmtInt },
    { id: 'k', label: 'Sesji w grupie „po” k', kind: 'slider', default: DEFAULT.k, min: 0, max: SANDBOX_N.max, step: 1, format: fmtInt },
    { id: 'kolejnosc', label: 'Kolejność wyboru ma znaczenie', kind: 'toggle', default: false },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'lista',
      options: [
        { value: 'lista', label: 'lista przydziałów' },
        { value: 'trojkat', label: 'trójkąt Pascala' },
      ],
    },
  ],
  intro: `Ustaw liczbę sesji i to, ile z nich dostaje etykietę „po”. Sprawdź trzy rzeczy: o ile urośnie lista po włączeniu „kolejność ma znaczenie”; dlaczego k = 0 i k = n dają po jednym przydziale; przy jakim k koszyk w trójkącie jest największy. Lista jest rysowana, gdy ma najwyżej ${fmtInt(LIST_MAX)} rzędów.`,
  init(env) {
    const n = Math.round(num(env.params.n, DEFAULT.n));
    const kRaw = Math.round(num(env.params.k, DEFAULT.k));
    const k = Math.min(kRaw, n);
    return { n, k, clamped: kRaw > n, ordered: env.params.kolejnosc === true, view: env.params.widok === 'trojkat' ? 'trojkat' : 'lista' };
  },
  view(s) {
    return s.view === 'trojkat' ? triangleScene(s) : listScene(s);
  },
  formulas(s): LiveFormula[] {
    const ord = falling(s.n, s.k);
    const kf = factorial(s.k);
    const c = nChooseK(s.n, s.k);
    return [
      { result: term(`ustawienia ${fmtInt(s.n)} sesji`, factorial(s.n)), expr: product((i) => `kandydaci na miejsce ${fmtInt(i + 1)}`, fallingFactors(s.n, s.n)) },
      {
        result: term(`wybory po kolei ${fmtInt(s.k)} z ${fmtInt(s.n)}`, ord, s.ordered ? 'lista' : undefined),
        expr: s.k === 0 ? [term('nic nie wybieramy: jeden sposób', 1)] : product((i) => `kandydaci na wybór ${fmtInt(i + 1)}`, fallingFactors(s.n, s.k)),
        ...(s.k === 0 ? { note: 'Pusty wybór da się zrobić na jeden sposób: nie wskazujemy żadnej sesji.' } : {}),
      },
      {
        result: term(`„${fmtInt(s.n)} po ${fmtInt(s.k)}”`, c, s.ordered ? 'koszyk-k' : 'lista'),
        expr: [term('wybory po kolei', ord), '/', term(`ustawienia ${fmtInt(s.k)} sesji`, kf)],
        note: 'Każdy zbiór sesji „po” pojawia się wśród wyborów po kolei tyle razy, ile jest ustawień jego sesji.',
      },
      { result: term('wszystkie podziały na dwie grupy dowolnej wielkości', 2 ** s.n), expr: [term('etykiety dla jednej sesji', 2), 'do potęgi', term('liczba sesji', s.n)] },
    ];
  },
  readouts(s): Readout[] {
    const count = listCount(s.n, s.k, s.ordered);
    const c = nChooseK(s.n, s.k);
    const out: Readout[] =
      s.view === 'trojkat'
        ? [
            // w widoku trójkąta listy nie widać — odczyty mówią o drogach kulki
            { label: `dróg do koszyka w ramce („${fmtInt(s.n)} po ${fmtInt(s.k)}”)`, text: fmtInt(c), value: c, tag: 'koszyk-k', strong: true },
            { label: 'wszystkich dróg', text: fmtInt(2 ** s.n), value: 2 ** s.n },
          ]
        : [
      { label: s.ordered ? 'rzędów na liście (wybory po kolei)' : 'rzędów na liście (przydziały)', text: fmtInt(count), value: count, tag: 'lista', strong: true },
      { label: 'różnych zbiorów sesji „po”', text: fmtInt(c), value: c },
      { label: 'każdy zbiór jest na liście', text: s.ordered ? fmtCount(factorial(s.k), 'raz', 'razy', 'razy') : fmtCount(1, 'raz', 'razy', 'razy') },
          ];
    if (s.clamped) out.push({ label: 'uwaga', text: `k nie może być większe niż n — liczymy dla k = ${fmtInt(s.k)}` });
    return out;
  },
};
