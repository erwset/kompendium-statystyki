/**
 * Lekcja 2.5 — pułapki („kiedy to kłamie”), każda z pokazem na scenie płaskiej:
 *   1. średnia z odsetków zamiast średniej ważonej,
 *   2. spadek ogólnego odsetka wzięty za poprawę (dwa drzewa: przed i po zmianie składu),
 *   3. gałęzie, które nie obejmują wszystkich sesji.
 */
import { fmtFixed, fmtInt, fmtList } from '../../engine/format';
import type { BlockItem, Demo, LabelItem, LineSeries, LiveFormula, Readout, SceneSpec, Trap, Vec3 } from '../../engine/types';
import type { PerHardware } from '../../world';
import { CHANCES, HW_NAMES, SESSIONS, SHARES_AFTER, SHARES_NOW, STREAM_TRAP, drawWorld, overall, paths, simpleMean, tally, type Tally } from './model';
import { FLAT, FLAT_PPU, HW_ID, f2, f4, labelWidth, pct0, pct2, spread, weightChart } from './scene';

const GEN = ['słabego sprzętu', 'średniego sprzętu', 'mocnego sprzętu'];
const LOC = ['słabym sprzęcie', 'średnim sprzęcie', 'mocnym sprzęcie'];

/** Wzór „udział × szansa, zsumowane po wybranych grupach”. */
function pathsFormula(shares: readonly number[], chances: readonly number[], label: string, groups: number[] = [0, 1, 2]): LiveFormula {
  const expr: LiveFormula['expr'] = [];
  groups.forEach((k, j) => {
    if (j > 0) expr.push('+');
    expr.push({ label: `udział ${GEN[k]}`, value: shares[k], text: f2(shares[k]), tag: HW_ID[k] }, '×', { label: `szansa awarii na ${LOC[k]}`, value: chances[k], text: f2(chances[k]), tag: `awaria-${HW_ID[k]}` });
  });
  const p = paths(shares, chances);
  const r = groups.reduce((a, k) => a + p[k], 0);
  return { result: { label, value: r, text: f4(r), tag: 'wynik' }, expr, note: `Ścieżki: ${groups.map((k) => f4(p[k])).join(' + ')} = ${f4(r)}, czyli ${pct2(r)}.` };
}

const parseMix = (v: unknown, options: Record<string, PerHardware>, fallback: string): { id: string; shares: PerHardware } => {
  const id = typeof v === 'string' && v in options ? v : fallback;
  return { id, shares: options[id] };
};
const mixLabel = (s: readonly number[]): string => s.map((x) => pct0(x)).join(' / ');

// ───────────────────────────── 1. średnia z odsetków ─────────────────────────────

/** Składy do wyboru w pokazie (słaby / średni / mocny). */
const MIXES: Record<string, PerHardware> = {
  lekcja: [...SHARES_NOW],
  kampania: [...SHARES_AFTER],
  mocny: [0.05, 0.05, 0.9],
  slaby: [0.6, 0.3, 0.1],
};
const MIX_NAMES: Record<string, string> = { lekcja: 'z lekcji', kampania: 'po kampanii', mocny: 'prawie sam mocny', slaby: 'dużo słabego' };
const EXTREME = MIXES.mocny;

export interface AvgState {
  mix: string;
  shares: PerHardware;
  equal: boolean;
}

const avgDemo: Demo<AvgState> = {
  params: [
    {
      id: 'sklad',
      label: 'Skład sprzętu (słaby / średni / mocny)',
      kind: 'choice',
      default: 'lekcja',
      options: Object.keys(MIXES).map((k) => ({ value: k, label: `${MIX_NAMES[k]}: ${mixLabel(MIXES[k])}` })),
    },
    { id: 'rowne', label: 'Równe wagi (średnia prosta)', kind: 'toggle', default: false },
  ],
  intro: `Szanse awarii w grupach stoją w miejscu: ${fmtList(CHANCES.map((c) => pct0(c)))}. Zmieniasz skład albo przełączasz na równe wagi. Kreska wyniku pokazuje, co wychodzi.`,
  init(env) {
    const m = parseMix(env.params.sklad, MIXES, 'lekcja');
    return { mix: m.id, shares: m.shares, equal: env.params.rowne === true };
  },
  view(s) {
    const weights = s.equal ? [1, 1, 1] : s.shares;
    const real = overall(s.shares);
    const simple = simpleMean();
    return weightChart({
      weights,
      chances: CHANCES,
      result: s.equal ? simple : real,
      resultLabel: s.equal ? 'równe wagi' : 'prawdziwe wagi',
      refs: s.equal ? [{ key: 'prawdziwy', value: real, text: `prawdziwe wagi: ${pct2(real)}`, tag: 'prawdziwy' }] : [{ key: 'prosta', value: simple, text: `średnia prosta: ${pct2(simple)}`, tag: 'prosta' }],
      title: s.equal ? 'wagi grup: równe, po jednej trzeciej' : `wagi grup: udziały sesji (skład ${MIX_NAMES[s.mix]})`,
      weightText: s.equal ? () => 'jedna trzecia' : undefined,
    });
  },
  readouts(s): Readout[] {
    return [
      { label: 'wynik z prawdziwymi wagami', text: pct2(overall(s.shares)), value: overall(s.shares), tag: 'wynik', strong: true },
      { label: 'średnia prosta (równe wagi)', text: pct2(simpleMean()), value: simpleMean(), tag: 'prosta' },
    ];
  },
  formulas(s): LiveFormula[] {
    return [
      pathsFormula(s.shares, CHANCES, 'ogólny odsetek awarii'),
      {
        result: { label: 'średnia prosta', value: simpleMean(), text: f4(simpleMean()), tag: 'prosta' },
        expr: ['(', ...[0, 1, 2].flatMap((k) => [...(k > 0 ? ['+'] : []), { label: `szansa awarii na ${LOC[k]}`, value: CHANCES[k], text: f2(CHANCES[k]), tag: `awaria-${HW_ID[k]}` }]), ')', '/', { label: 'liczba grup', value: CHANCES.length, text: fmtInt(CHANCES.length) }],
        note: 'Średnia prosta nie zależy od składu: każda grupa liczy się tak samo, choćby miała garstkę sesji.',
      },
    ];
  },
};

// ───────────────────────────── 2. spadek ogólny = poprawa ─────────────────────────────

const AFTER_MIXES: Record<string, PerHardware> = {
  kampania: [...SHARES_AFTER],
  bez: [...SHARES_NOW],
  slaby: [0.4, 0.4, 0.2],
};
const AFTER_NAMES: Record<string, string> = { kampania: 'po kampanii', bez: 'bez zmian', slaby: 'więcej słabego' };

export interface TwoTreesState {
  mix: string;
  before: Tally;
  after: Tally;
  sharesAfter: PerHardware;
}

const TREE_X = [-5.6, 5.6];
const NODE_DX = 3.6;
const TY = { title: 6.4, root: 5.5, rootLine: 5.05, node: 2.4, nodeLine: 2.85, crashLine: -0.55, crash: -1.0, bar: -3.4, barLabel: -4.5 };
const BAR_MAX_W = 9.2;

function sideActors(side: number, t: Tally, shares: readonly number[], title: string, maxCrash: number): { blocks: BlockItem[]; lines: LineSeries[]; labels: LabelItem[] } {
  const cx = TREE_X[side];
  const p = `s${side}`;
  const lines: LineSeries[] = [];
  const labels: LabelItem[] = [{ key: `${p}-t`, pos: [cx, TY.title, 0.1], text: title, style: 'title', keepLit: true }, { key: `${p}-r`, pos: [cx, TY.root, 0.1], text: `${fmtInt(t.n)} sesji`, style: 'normal', keepLit: true, tags: ['sesje'] }];
  const nodeX = [cx - NODE_DX, cx, cx + NODE_DX];
  const nodeTexts = [0, 1, 2].map((k) => `${HW_NAMES[k]} ${fmtInt(t.sizes[k])}`);
  const crashTexts = [0, 1, 2].map((k) => `awarie ${fmtInt(t.crashes[k])}`);
  const ws = nodeTexts.map((s) => labelWidth(s, 'normal', FLAT_PPU));
  const placed = spread(nodeX, ws, cx - 5.5, cx + 5.5);
  for (let k = 0; k < 3; k++) {
    lines.push({
      key: `${p}-l1-${k}`,
      points: [
        [cx, TY.rootLine, 0],
        [nodeX[k], TY.nodeLine, 0],
      ],
      color: 'ink',
      width: 1.5,
      tags: [HW_ID[k]],
    });
    lines.push({
      key: `${p}-l2-${k}`,
      points: [
        [nodeX[k], TY.node - 0.4, 0],
        [nodeX[k], TY.crashLine, 0],
      ],
      color: 'orange',
      width: 1.5,
      tags: [`awaria-${HW_ID[k]}`],
    });
    // podpis środkowej gałęzi stoi wyżej niż boczne, żeby nie wchodził na podpis prawej
    const along = k === 1 ? 0.4 : 0.75;
    const at: Vec3 = [cx + along * (nodeX[k] - cx), TY.rootLine - along * (TY.rootLine - TY.nodeLine), 0.1];
    labels.push({ key: `${p}-e1-${k}`, pos: [at[0] + (k === 1 ? 0.15 : 0), at[1], 0.1], text: `× ${f2(shares[k])}`, style: 'normal', anchor: k === 1 ? 'left' : 'center', keepLit: true, tags: [HW_ID[k]] });
    labels.push({ key: `${p}-n-${k}`, pos: [placed[k], TY.node, 0.1], text: nodeTexts[k], style: 'normal', keepLit: true, tags: [HW_ID[k]] });
    labels.push({ key: `${p}-e2-${k}`, pos: [nodeX[k] + 0.15, (TY.node + TY.crashLine) / 2 - 0.2, 0.1], text: `× ${f2(CHANCES[k])}`, style: 'normal', color: 'orange', anchor: 'left', keepLit: true, tags: [`awaria-${HW_ID[k]}`] });
    labels.push({ key: `${p}-c-${k}`, pos: [placed[k], TY.crash, 0.1], text: crashTexts[k], style: 'normal', color: 'orange', keepLit: true, tags: [`awaria-${HW_ID[k]}`] });
  }
  const w = maxCrash > 0 ? (BAR_MAX_W * t.total) / maxCrash : 0;
  const x0 = cx - BAR_MAX_W / 2;
  const blocks: BlockItem[] = w > 0 ? [{ key: `${p}-bar`, pos: [x0 + w / 2, TY.bar, 0], size: [w, 0.8, 0.2], color: 'orange', tags: ['awaria'], info: `wszystkie awarie: ${fmtInt(t.total)}` }] : [];
  labels.push({ key: `${p}-bl`, pos: [x0, TY.barLabel, 0.1], text: `wszystkie awarie: ${fmtInt(t.total)} (${pct2(t.total / t.n)})`, style: 'value', color: 'orange', anchor: 'left', keepLit: true, tags: ['awaria'] });
  return { blocks, lines, labels };
}

const twoTreesDemo: Demo<TwoTreesState> = {
  params: [
    {
      id: 'po',
      label: 'Skład „po” (słaby / średni / mocny)',
      kind: 'choice',
      default: 'kampania',
      options: Object.keys(AFTER_MIXES).map((k) => ({ value: k, label: `${AFTER_NAMES[k]}: ${mixLabel(AFTER_MIXES[k])}` })),
    },
  ],
  intro: `Dwa tygodnie po ${fmtInt(SESSIONS)} sesji. Szanse awarii w grupach są w obu takie same; zmienia się tylko skład sprzętu.`,
  init(env) {
    const m = parseMix(env.params.po, AFTER_MIXES, 'kampania');
    return { mix: m.id, before: tally(drawWorld(env, SHARES_NOW, SESSIONS, CHANCES, STREAM_TRAP)), after: tally(drawWorld(env, m.shares, SESSIONS, CHANCES, STREAM_TRAP)), sharesAfter: m.shares };
  },
  view(s): SceneSpec {
    const max = Math.max(s.before.total, s.after.total);
    const a = sideActors(0, s.before, SHARES_NOW, 'przed', max);
    const b = sideActors(1, s.after, s.sharesAfter, `po (${AFTER_NAMES[s.mix]})`, max);
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'paski', shape: 'box', items: [...a.blocks, ...b.blocks] },
        { kind: 'lines', id: 'galezie', series: [...a.lines, ...b.lines] },
        { kind: 'labels', id: 'podpisy', items: [...a.labels, ...b.labels] },
      ],
      caption: s.sharesAfter.every((x, k) => x === SHARES_NOW[k])
        ? 'Ten sam skład przed i po: oba drzewa są identyczne, pasek wszystkich awarii też.'
        : 'Dwa drzewa: pierwsze gałęzie (skład) różne, drugie (szanse awarii w grupach) takie same. Pomarańczowy pasek na dole: wszystkie awarie.',
    };
  },
  readouts(s): Readout[] {
    const r0 = s.before.total / s.before.n;
    const r1 = s.after.total / s.after.n;
    return [
      { label: 'odsetek awarii przed', text: pct2(r0), value: r0, tag: 'awaria' },
      { label: 'odsetek awarii po', text: pct2(r1), value: r1, tag: 'awaria', strong: true },
      { label: 'zmiana szansy awarii w każdej grupie', text: 'brak' },
    ];
  },
  formulas(s): LiveFormula[] {
    const r0 = overall(SHARES_NOW);
    const r1 = overall(s.sharesAfter);
    return [
      pathsFormula(SHARES_NOW, CHANCES, 'odsetek awarii przed'),
      pathsFormula(s.sharesAfter, CHANCES, 'odsetek awarii po'),
      {
        result: { label: 'zmiana w punktach procentowych', value: (r1 - r0) * 100, text: fmtFixed((r1 - r0) * 100, 2), tag: 'awaria' },
        expr: [{ label: 'po (w procentach)', value: r1 * 100, text: fmtFixed(r1 * 100, 2) }, '−', { label: 'przed (w procentach)', value: r0 * 100, text: fmtFixed(r0 * 100, 2) }],
      },
    ];
  },
};

// ───────────────────────────── 3. gałęzie nie obejmują wszystkich ─────────────────────────────

/** Grupa pomijana w kuszącej myśli: średni sprzęt. */
const SKIPPED = 1;
const KEPT = [0, 2];
const KEPT_SHARE = SHARES_NOW[0] + SHARES_NOW[2];
const KEPT_SUM = paths(SHARES_NOW, CHANCES)[0] + paths(SHARES_NOW, CHANCES)[2];

export interface SkipState {
  skip: boolean;
}

const skipDemo: Demo<SkipState> = {
  params: [{ id: 'pomin', label: `Pomiń ${HW_NAMES[SKIPPED]} sprzęt`, kind: 'toggle', default: true }],
  intro: 'Przełącznik usuwa jedną gałąź z drzewa. Patrz, co dzieje się z wynikiem i z tym, jaką część sesji obejmują pozostałe gałęzie.',
  init(env) {
    return { skip: env.params.pomin !== false };
  },
  view(s) {
    const groups = s.skip ? KEPT : [0, 1, 2];
    const share = groups.reduce((a, k) => a + SHARES_NOW[k], 0);
    const r = groups.reduce((a, k) => a + paths(SHARES_NOW, CHANCES)[k], 0);
    return weightChart({
      weights: SHARES_NOW,
      chances: CHANCES,
      skip: s.skip ? SKIPPED : null,
      result: r,
      resultLabel: s.skip ? 'wynik bez jednej gałęzi' : 'wynik',
      refs: s.skip ? [{ key: 'pelny', value: overall(SHARES_NOW), text: `wszystkie gałęzie: ${pct2(overall(SHARES_NOW))}`, tag: 'pelny' }] : [],
      note: `gałęzie obejmują ${pct0(share)} sesji`,
      title: 'wagi grup: udziały sesji',
    });
  },
  readouts(s): Readout[] {
    const groups = s.skip ? KEPT : [0, 1, 2];
    const share = groups.reduce((a, k) => a + SHARES_NOW[k], 0);
    return [
      { label: 'suma udziałów w drzewie', text: f2(share), value: share, tag: 'wynik' },
      { label: 'wynik z tych gałęzi', text: pct2(groups.reduce((a, k) => a + paths(SHARES_NOW, CHANCES)[k], 0)), value: groups.reduce((a, k) => a + paths(SHARES_NOW, CHANCES)[k], 0), tag: 'wynik', strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const groups = s.skip ? KEPT : [0, 1, 2];
    const share = groups.reduce((a, k) => a + SHARES_NOW[k], 0);
    return [
      pathsFormula(SHARES_NOW, CHANCES, s.skip ? 'wynik bez jednej gałęzi' : 'ogólny odsetek awarii', groups),
      {
        result: { label: 'suma udziałów w drzewie', value: share, text: f2(share) },
        expr: groups.flatMap((k, j) => [...(j > 0 ? ['+'] : []), { label: `udział ${GEN[k]}`, value: SHARES_NOW[k], text: f2(SHARES_NOW[k]), tag: HW_ID[k] }]),
        note: s.skip ? 'Udziały nie dają 1: część sesji wypadła z rachunku, a jej awarie razem z nią.' : 'Udziały dają 1: każda sesja jest w dokładnie jednej gałęzi.',
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const NOW = overall(SHARES_NOW);
const AFTER = overall(SHARES_AFTER);
const EXTREME_P = paths(EXTREME, CHANCES);

export const traps: Trap[] = [
  {
    id: 'srednia-odsetkow',
    title: 'Średnia z odsetków',
    claim: `„Awaryjność klas to ${fmtList(CHANCES.map((c) => pct0(c)))}, więc średnio ${pct0(simpleMean())} sesji ma awarię.”`,
    body: `Średnia prosta traktuje każdą klasę tak samo, a klasy mają różną liczbę sesji. Ogólny odsetek to średnia ważona: każdy odsetek grupy mnożymy przez udział grupy i dodajemy. Przy składzie z lekcji wychodzi ${pct2(NOW)}, nie ${pct2(simpleMean())}.\n\nPrzy nierównym składzie różnica bywa duża. Przy składzie ${mixLabel(EXTREME)} prawdziwy wynik to ${EXTREME_P.map(f4).join(' + ')} = ${f4(overall(EXTREME))}, a średnia prosta dalej wynosi ${f4(simpleMean())}. Średnia prosta na pewno zgadza się z wynikiem ogólnym tylko przy równych grupach; przy innym składzie może się z nim zgodzić najwyżej przypadkiem.`,
    watch: 'Przełączaj „równe wagi” i patrz na kreskę wyniku. Potem wybierz skład „prawie sam mocny”: kreska prawdziwego wyniku przesuwa się w lewo, w stronę odsetka mocnego sprzętu, a średnia prosta stoi w miejscu.',
    demo: avgDemo,
    fix: { lessonId: '1.13', text: 'średnia ważona i średnia ze średnich: jakie wagi kryje każda średnia' },
  },
  {
    id: 'spadek-poprawa',
    title: 'Spadek ogólny = poprawa',
    claim: `„Ogólny odsetek awarii spadł z ${pct2(NOW)} do ${pct2(AFTER)} — nowy build jest stabilniejszy.”`,
    body: `Ogólny odsetek zależy od dwóch rzeczy: od szans awarii w grupach i od składu. Tu szanse w grupach stoją w miejscu (${fmtList(CHANCES.map((c) => pct0(c)))}), a zmienił się skład sprzętu: przybyło mocnego, ubyło słabego. Spadek to [[efekt składu]], nie poprawa.\n\nZanim przypiszesz spadek buildowi, porównaj szanse awarii w każdej grupie osobno. Jeśli w żadnej grupie nic się nie ruszyło, build nie ma z tym nic wspólnego.`,
    watch: 'Porównaj oba drzewa: druga warstwa gałęzi (szanse w grupach) jest identyczna, pierwsza (skład) — inna. Pasek wszystkich awarii po prawej jest krótszy. Wybierz skład „więcej słabego”: ten sam build daje nagle więcej awarii.',
    demo: twoTreesDemo,
    fix: { lessonId: '11.12', text: 'rozkład zmiany metryki: ile to skład, a ile zmiana wewnątrz grup (wyrównywanie składu — lekcja 11.11)' },
  },
  {
    id: 'pominieta-galaz',
    title: 'Gałęzie nie obejmują wszystkich',
    claim: `„Policzę ogólny odsetek ze ${GEN[0].split(' ')[0]} i ${GEN[2]}, ${HW_NAMES[SKIPPED]} pominę.”`,
    body: `Prawdopodobieństwo całkowite działa tylko wtedy, gdy gałęzie tworzą podział: każda sesja należy do dokładnie jednej grupy. Bez średniego sprzętu udziały dają ${f2(SHARES_NOW[0])} + ${f2(SHARES_NOW[2])} = ${f2(KEPT_SHARE)}, nie 1. Suma ${KEPT.map((k) => f4(paths(SHARES_NOW, CHANCES)[k])).join(' + ')} = ${f4(KEPT_SUM)} opisuje więc tylko ${pct0(KEPT_SHARE)} sesji i gubi wszystkie awarie z pominiętej grupy.\n\nSzybki test: zanim dodasz ścieżki, sprawdź, czy udziały grup sumują się do 1.`,
    watch: 'Włącz i wyłącz pomijanie. Środkowa część paska wag szarzeje, kreska wyniku przesuwa się daleko w lewo, a podpis pod osią mówi, jaką część sesji obejmują gałęzie.',
    demo: skipDemo,
    fix: { lessonId: '2.3', text: 'zdarzenia rozłączne: części, które razem dają całość' },
  },
];
