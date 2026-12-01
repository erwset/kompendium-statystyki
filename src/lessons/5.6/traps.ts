/**
 * Lekcja 5.6 — pułapki: przeskalowanie lejka z próby zdarzeń, trajektoria z 10% próbek pozycji,
 * złączenie tabel losowanych na różnych poziomach. Obszar pokazu ok. 667 × 450 px.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Color, Demo, Env, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { sampledJoin } from '../../stats/sampling';
import { FUNNEL_CHANCE, FUNNEL_COUNTS, P_MAIN, STREAM_TRAP, TRAP_TRAJ, drawSample, pathLength, populationFor, trapTrack, type Population } from './model';
import { label, pct1 } from './scene';

const CAM_TRAP: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 12, viewWidth: 20 };

interface Bar {
  key: string;
  title: string;
  value: number;
  text: string;
  color: Color;
  tag?: string;
}

/** Poziome paski: tytuł nad paskiem, wartość za jego końcem. `max` — wartość, która wypełnia całą długość. */
function barActors(bars: Bar[], max: number, title: string): ActorSpec[] {
  const x0 = -9;
  const len = 12;
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [label('tytul', [0, 5.6, 0], title, { style: 'title', keepLit: true })];
  bars.forEach((b, k) => {
    const y = 3.4 - k * 2.3;
    const w = Number.isFinite(b.value) && max > 0 ? Math.max(0.03, (b.value / max) * len) : 0.03;
    blocks.push({ key: b.key, pos: [x0 + w / 2, y, 0], size: [w, 0.6, 0.05], color: b.color, ...(b.tag ? { tags: [b.tag] } : {}) });
    labels.push(label(`t-${b.key}`, [x0, y + 0.65, 0], b.title, { anchor: 'left', keepLit: true }));
    labels.push(label(`v-${b.key}`, [x0 + w + 0.2, y, 0], b.text, { anchor: 'left', style: 'value', color: b.color === 'blue' ? 'blue' : 'orange', ...(b.tag ? { tags: [b.tag] } : {}) }));
  });
  return [
    { kind: 'blocks', id: 'paski', shape: 'box', items: blocks },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
}

const pSlider = (def: number) => ({ id: 'szansa', label: 'Szansa zachowania', kind: 'slider' as const, default: def, min: 0.05, max: 0.5, step: 0.05, format: (v: number) => fmtPct(v) });
const pOf = (env: Env): number => (typeof env.params.szansa === 'number' ? env.params.szansa : P_MAIN);

// ───────────────────────────── 1. przeskalowanie ─────────────────────────────

const CHAINS = {
  gw: { name: 'Galeria → Warsztat', events: 2, full: FUNNEL_CHANCE[1] },
  gt: { name: 'Galeria → ukończone zadanie', events: 3, full: FUNNEL_CHANCE[1] * FUNNEL_CHANCE[2] },
} as const;
type ChainId = keyof typeof CHAINS;

interface ScaleState {
  p: number;
  chain: ChainId;
  /** Pozorne przejście z rachunku: prawdziwe × szansa do potęgi (zdarzenia − 1). */
  apparent: number;
  scaled: number;
  /** To samo z jednej próby zdarzeń populacji kroków. */
  drawn: { num: number; den: number };
}

const scaleDemo: Demo<ScaleState> = {
  params: [
    pSlider(P_MAIN),
    { id: 'lancuch', label: 'Przejście w lejku', kind: 'choice', default: 'gw', options: (Object.keys(CHAINS) as ChainId[]).map((c) => ({ value: c, label: CHAINS[c].name })) },
  ],
  init(env) {
    const p = pOf(env);
    const chain: ChainId = env.params.lancuch === 'gt' ? 'gt' : 'gw';
    const c = CHAINS[chain];
    const apparent = c.full * p ** (c.events - 1);
    const pop: Population = populationFor(env);
    const smp = drawSample(pop, 'zdarzenia', p, env.rng(STREAM_TRAP));
    let num = 0;
    let den = 0;
    for (let s = 0; s < smp.vis.length; s++) {
      const b = smp.vis[s];
      if (!(b & 1)) continue;
      den++;
      if (chain === 'gw' ? b & 2 : (b & 6) === 6) num++;
    }
    return { p, chain, apparent, scaled: apparent / p, drawn: { num, den } };
  },
  view(s) {
    const c = CHAINS[s.chain];
    return {
      camera: CAM_TRAP,
      actors: barActors(
        [
          { key: 'pelne', title: 'pełne dane', value: c.full, text: pct1(c.full), color: 'blue' },
          { key: 'proba', title: `próba ${fmtPct(s.p)} zdarzeń (rachunek)`, value: s.apparent, text: pct1(s.apparent), color: 'orange', tag: 'pozorne' },
          { key: 'skala', title: `próba pomnożona przez 1 / ${fmtNum(s.p, 2)}`, value: s.scaled, text: pct1(s.scaled), color: 'orangeSoft', tag: 'przeskalowane' },
        ],
        Math.max(c.full, s.scaled),
        `przejście ${c.name}`,
      ),
      caption: `Niebieski — pełne dane, pomarańczowy — próba zdarzeń, jasnopomarańczowy — próba pomnożona przez odwrotność szansy. Łańcuch ma ${c.events === 2 ? 'dwa zdarzenia' : 'trzy zdarzenia'}.`,
    };
  },
  formulas(s): LiveFormula[] {
    const c = CHAINS[s.chain];
    return [
      {
        result: { label: 'pozorne przejście', value: s.apparent, text: fmtPct(s.apparent, 2), tag: 'pozorne' },
        expr: [
          { label: 'prawdziwe przejście', value: c.full, text: fmtPct(c.full, 1) },
          '×',
          { label: 'szansa', value: s.p, text: fmtNum(s.p, 2) },
          'do potęgi',
          '(',
          { label: 'zdarzenia w łańcuchu', value: c.events, text: fmtInt(c.events) },
          '−',
          '1',
          ')',
        ],
      },
      {
        result: { label: 'potrzebny mnożnik', value: c.full / s.apparent, text: fmtNum(c.full / s.apparent, 1) },
        expr: [{ label: 'prawdziwe przejście', value: c.full, text: fmtPct(c.full, 1) }, '/', { label: 'pozorne przejście', value: s.apparent, text: fmtPct(s.apparent, 2) }],
        note: `Mnożenie przez 1 / szansę = ${fmtNum(1 / s.p, 1)} naprawia tylko łańcuch dwóch zdarzeń.`,
      },
    ];
  },
  readouts(s): Readout[] {
    return [
      { label: 'z jednej próby zdarzeń', text: `${fmtInt(s.drawn.num)} z ${fmtInt(s.drawn.den)} sesji z Galerią` },
      { label: 'po przeskalowaniu', text: pct1(s.scaled), strong: true },
    ];
  },
  intro: 'Przełącz łańcuch na „Galeria → ukończone zadanie” i porównaj paski. Potem zmień szansę.',
};

// ───────────────────────────── 2. trajektoria ─────────────────────────────

interface TrajState {
  p: number;
  xs: number[];
  zs: number[];
  keep: number[];
  full: number;
  kept: number;
}

const trajDemo: Demo<TrajState> = {
  params: [pSlider(P_MAIN)],
  init(env) {
    const p = pOf(env);
    const tr = trapTrack(env);
    const xs = tr.positions.map((q) => q[0]);
    const zs = tr.positions.map((q) => q[2]);
    const r = env.rng(STREAM_TRAP + 1);
    const keep = xs.map(() => (r.float() < p ? 1 : 0));
    return { p, xs, zs, keep, full: pathLength(xs, zs), kept: pathLength(xs, zs, keep) };
  },
  view(s) {
    const cx = (Math.min(...s.xs) + Math.max(...s.xs)) / 2;
    const cz = (Math.min(...s.zs) + Math.max(...s.zs)) / 2;
    const span = Math.max(Math.max(...s.xs) - Math.min(...s.xs), Math.max(...s.zs) - Math.min(...s.zs), 1);
    const k = 10 / span;
    const at = (i: number): [number, number, number] => [(s.xs[i] - cx) * k, -(s.zs[i] - cz) * k, 0];
    const keptIdx = s.keep.flatMap((v, i) => (v ? [i] : []));
    return {
      camera: { ...CAM_TRAP, viewHeight: 12.6 },
      actors: [
        {
          kind: 'lines',
          id: 'drogi',
          series: [
            { key: 'pelna', points: s.xs.map((_, i) => at(i)), color: 'blue', width: 2, tags: ['pelna'] },
            { key: 'proba', points: keptIdx.length > 1 ? keptIdx.map(at) : [at(0), at(0)], color: 'orange', width: 3, tags: ['proba'] },
          ],
        },
        { kind: 'blocks', id: 'probki', shape: 'sphere', items: keptIdx.map((i) => ({ key: i, pos: at(i), size: 0.22, color: 'orange' as Color, tags: ['proba'] })) },
        { kind: 'labels', id: 'podpisy', items: [label('tytul', [0, 5.9, 0], `widok z góry: sesja ${fmtInt(TRAP_TRAJ.duration / 60)} min, zapis co ${fmtInt(TRAP_TRAJ.every)} s`, { style: 'title', keepLit: true })] },
      ],
      caption: `Niebieska linia — droga z zapisu co ${fmtInt(TRAP_TRAJ.every)} s. Pomarańczowe kropki — próbki, które przeżyły losowanie ${fmtPct(s.p)} zdarzeń; pomarańczowa linia łączy je po kolei.`,
    };
  },
  formulas(s): LiveFormula[] {
    const kept = Math.round(s.kept * 10) / 10;
    const full = Math.round(s.full * 10) / 10;
    const cut = Math.round((full - kept) * 10) / 10;
    const loss = cut / full;
    return [
      {
        result: { label: 'zaniżenie długości drogi', value: loss, text: fmtPct(loss), tag: 'proba' },
        expr: [{ label: 'brakująca droga (m)', value: cut, text: fmtFixed(cut, 1), tag: 'proba' }, '/', { label: 'droga z pełnego zapisu (m)', value: full, text: fmtFixed(full, 1), tag: 'pelna' }],
        note: `Brakująca droga = droga z pełnego zapisu − droga z próby = ${fmtFixed(full, 1)} − ${fmtFixed(kept, 1)} = ${fmtFixed(cut, 1)} m.`,
      },
    ];
  },
  readouts(s): Readout[] {
    return [
      { label: 'próbki w pełnym zapisie', text: fmtInt(s.xs.length), value: s.xs.length },
      { label: 'próbki w próbie', text: fmtInt(s.keep.filter((v) => v).length), value: s.keep.filter((v) => v).length },
    ];
  },
  intro: 'Przesuń szansę. Przy małej szansie odcinki między próbkami są długie i ścinają każdy zakręt.',
};

// ───────────────────────────── 3. złączenie ─────────────────────────────

interface JoinState {
  p: number;
  keys: number;
  independent: number;
  hashed: number;
}

const joinDemo: Demo<JoinState> = {
  params: [pSlider(P_MAIN)],
  init(env) {
    const p = pOf(env);
    const keys = FUNNEL_COUNTS[0];
    const j = sampledJoin(keys, p, p, env.rng(STREAM_TRAP + 2));
    return { p, keys, independent: j.independentJoin, hashed: j.hashedJoin };
  },
  view(s) {
    return {
      camera: CAM_TRAP,
      actors: barActors(
        [
          { key: 'pelne', title: 'pełne złączenie: sesje z wejściem do Galerii', value: s.keys, text: fmtInt(s.keys), color: 'blue' },
          { key: 'osobno', title: 'tabele losowane osobno (sesje i zdarzenia)', value: s.independent, text: fmtInt(s.independent), color: 'orange', tag: 'osobno' },
          { key: 'skrot', title: 'obie tabele tym samym skrótem', value: s.hashed, text: fmtInt(s.hashed), color: 'orangeSoft', tag: 'skrot' },
        ],
        s.keys,
        `złączenie po sesji, szansa ${fmtPct(s.p)} w każdej tabeli`,
      ),
      caption: 'Niebieski — złączenie pełnych tabel. Pomarańczowy — tabela sesji i tabela zdarzeń losowane niezależnie. Jasnopomarańczowy — obie tym samym skrótem identyfikatora.',
    };
  },
  formulas(s): LiveFormula[] {
    const exp = s.keys * s.p * s.p;
    return [
      {
        result: { label: 'oczekiwane pary przy losowaniu osobno', value: exp, text: fmtNum(exp, 2), tag: 'osobno' },
        expr: [
          { label: 'sesje z wejściem do Galerii', value: s.keys, text: fmtInt(s.keys) },
          '×',
          { label: 'szansa w tabeli sesji', value: s.p, text: fmtNum(s.p, 2) },
          '×',
          { label: 'szansa w tabeli zdarzeń', value: s.p, text: fmtNum(s.p, 2) },
        ],
      },
    ];
  },
  readouts(s): Readout[] {
    return [
      { label: 'zostało par przy losowaniu osobno', text: fmtPct(s.independent / s.keys, 1), value: s.independent / s.keys, strong: true },
      { label: 'zostało par przy wspólnym skrócie', text: fmtPct(s.hashed / s.keys, 1), value: s.hashed / s.keys },
    ];
  },
  intro: 'Porównaj paski i zmień szansę. Wspólny skrót daje tę samą próbę sesji w obu tabelach.',
};

export const traps: Trap[] = [
  {
    id: 'przeskalowanie',
    title: 'Przeskaluję i będzie dobrze',
    claim: `„Lejek z próby zdarzeń wyszedł ${fmtPct(FUNNEL_CHANCE[1] * P_MAIN)}. Pomnożę przez ${fmtInt(1 / P_MAIN)} i mam prawdziwe ${fmtPct(FUNNEL_CHANCE[1])}.”`,
    body: `Dla jednego przejścia (dwa zdarzenia w łańcuchu) to akurat działa: pozorne przejście = prawdziwe × szansa. Ale mnożnik zależy od długości łańcucha. Przejście Galeria → ukończone zadanie wymaga trzech zdarzeń, więc w próbie wychodzi prawdziwe × szansa × szansa — mnożnik to już ${fmtInt(1 / P_MAIN ** 2)}, nie ${fmtInt(1 / P_MAIN)}. Gdy zdarzenie powtarza się w sesji (kilka wejść do Galerii), sesja zostaje „z Galerią”, jeśli przeżyło którekolwiek wejście — i mnożnika nie znasz wcale. Rozkładów, na przykład liczby wejść do strefy na sesję, nie przeskalujesz żadną liczbą: sesja z trzema wejściami wygląda w próbie jak sesja z jednym albo bez żadnego. Bezpieczniej losować tak, żeby łańcuch nie był rozrywany.`,
    watch: 'Przełącz łańcuch na trzy zdarzenia i porównaj pasek przeskalowany z niebieskim. Odczytaj potrzebny mnożnik.',
    demo: scaleDemo,
    fix: { lessonId: '5.21', text: 'Co przeżywa podpróbkę i co da się przeskalować' },
  },
  {
    id: 'trajektoria',
    title: 'Trajektoria z próbki pozycji',
    claim: `„Pozycje to też wiersze zdarzeń. Wezmę losowe ${fmtPct(P_MAIN)} i policzę z nich długość drogi.”`,
    body: 'Długość drogi to suma odcinków między kolejnymi próbkami jednej sesji — metryka liczona „na sesję”, z kolejnych próbek. Po losowaniu próbek zostają dziury: odcinek w linii prostej między odległymi próbkami ścina każdy zakręt i każdą pętlę, więc droga wychodzi krótsza. Tego nie naprawi żaden mnożnik, bo skrócenie zależy od tego, jak kręta była droga. Próbki pozycji losuj całymi sesjami (albo użytkownikami).',
    watch: 'Porównaj długość niebieskiej i pomarańczowej linii we wzorze. Zmniejsz szansę i patrz, jak rośnie zaniżenie.',
    demo: trajDemo,
    fix: { lessonId: '5.14', text: 'Trajektoria z próbek: ścinanie zakrętów' },
  },
  {
    id: 'zlaczenie',
    title: 'Złączenie tabel losowanych na różnych poziomach',
    claim: `„Tabela sesji jest losowana po sesjach, tabela zdarzeń po zdarzeniach, obie po ${fmtPct(P_MAIN)}. Złączę je po identyfikatorze sesji.”`,
    body: `Wiersz złączenia przeżyje tylko wtedy, gdy przeżyły oba wiersze — każdy we własnym losowaniu, niezależnie. Przy ${fmtPct(P_MAIN)} i ${fmtPct(P_MAIN)} zostaje ${fmtPct(P_MAIN * P_MAIN)} par, a nie ${fmtPct(P_MAIN)}. Do tego wylosowane sesje tracą większość zdarzeń: z każdej zostaje w tabeli zdarzeń tylko ok. ${fmtPct(P_MAIN)} zdarzeń. Po złączeniu sesje z wejściem do Galerii to ok. ${fmtPct(FUNNEL_CHANCE[0] * P_MAIN)} wylosowanych sesji zamiast ${fmtPct(FUNNEL_CHANCE[0])}. Rozwiązanie: losować wszystkie tabele na tym samym poziomie i tym samym wyrażeniem — skrótem identyfikatora sesji albo użytkownika. Wtedy próby są te same i złączenie nic nie gubi.`,
    watch: 'Porównaj pasek „tabele losowane osobno” z paskiem „obie tabele tym samym skrótem”. Wzór pod sceną mówi, ile par zostaje przy losowaniu osobno.',
    demo: joinDemo,
    fix: { lessonId: '5.21', text: 'Podpróbka z dużej bazy: złączenia tabel z próby' },
  },
];
