/**
 * Lekcja 3.1 — pułapki (sceny płaskie, obszar ok. 667 × 450 px):
 *   1. „jedna kolumna mówi, że wszyscy mają tę samą szansę” — 1000 sesji z generatora Stacji, szanse
 *      jednakowe albo według sprzętu; słupki 0/1 nie do odróżnienia, dopiero rozbicie pokazuje różnice;
 *   2. „AVG(awaria) z tabeli próbek” — wiersz = sesja albo wiersz = próbka co 10 s (rachunek na stałych
 *      z model.ts, bo świat nie ma generatora długości sesji z „awaria kończy sesję”).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LiveFormula, Readout, Trap } from '../../engine/types';
import { CRASH_CHANCE, HARDWARE, HARDWARE_SHARES, generateSessions } from '../../world';
import { CRASH_ALL, STREAM_TRAP_MIX, T2, T2_RATE, rowsView } from './model';
import { sesji, term } from './scene';

/** Kamera pułapek. */
const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 15.5, viewWidth: 23 };

// ───────────────────────────── 1. jednakowe szanse czy według sprzętu ─────────────────────────────

export const T1_SESSIONS = 1000;

export interface MixState {
  mode: 'rowne' | 'sprzet';
  split: boolean;
  hardware: Uint8Array;
  crash: Uint8Array;
}

/** Odsetek awarii w grupie (null = cała tabela; inaczej numer klasy sprzętu). */
export function groupShare(s: Pick<MixState, 'hardware' | 'crash'>, hw: number | null): { n: number; crashes: number; share: number } {
  let n = 0;
  let crashes = 0;
  for (let i = 0; i < s.crash.length; i++) {
    if (hw !== null && s.hardware[i] !== hw) continue;
    n += 1;
    crashes += s.crash[i];
  }
  return { n, crashes, share: n > 0 ? crashes / n : 0 };
}

const G = { y0: -4.4, h: 8.2, bw: 0.9, off: 0.55, centers: [-7.6, -1.6, 3.4, 8.4] };

function mixView(s: MixState) {
  const blocks: BlockItem[] = [];
  const labels: LabelItem[] = [
    {
      key: 'tytul',
      pos: [0, 6.85, 0],
      text: `${sesji(T1_SESSIONS)}: ${s.mode === 'rowne' ? 'każda ma tę samą szansę awarii' : 'szansa awarii zależy od sprzętu'}`,
      style: 'title',
      keepLit: true,
    },
  ];
  const groups: Array<{ id: string; name: string; hw: number | null }> = [{ id: 'all', name: 'wszystkie', hw: null }];
  if (s.split) HARDWARE.forEach((h) => groups.push({ id: h.id, name: h.name, hw: h.index }));
  groups.forEach((g, j) => {
    const cx = G.centers[j];
    const r = groupShare(s, g.hw);
    const tags = [g.id === 'all' ? 'wszystkie' : `hw-${g.id}`];
    const h0 = G.h * (1 - r.share);
    const h1 = G.h * r.share;
    if (h0 > 0) blocks.push({ key: `${g.id}-0`, pos: [cx - G.off, G.y0 + h0 / 2, 0], size: [G.bw, h0, 0.3], color: 'blue', tags, info: `${g.name}: bez awarii ${fmtInt(r.n - r.crashes)}` });
    if (h1 > 0) blocks.push({ key: `${g.id}-1`, pos: [cx + G.off, G.y0 + h1 / 2, 0], size: [G.bw, h1, 0.3], color: 'orange', tags, info: `${g.name}: awarie ${fmtInt(r.crashes)}` });
    labels.push({ key: `${g.id}-v`, pos: [cx + G.off, G.y0 + h1 + 0.45, 0], text: fmtPct(r.share, 1), style: 'value', color: 'orange', tags });
    labels.push({ key: `${g.id}-0t`, pos: [cx - G.off, G.y0 - 0.4, 0], text: '0', style: 'muted' });
    labels.push({ key: `${g.id}-1t`, pos: [cx + G.off, G.y0 - 0.4, 0], text: '1', style: 'muted' });
    labels.push({ key: `${g.id}-n`, pos: [cx, G.y0 - 1.15, 0], text: `${g.name}: ${fmtInt(r.n)}`, style: 'normal', tags, keepLit: true });
  });
  if (!s.split) labels.push({ key: 'podpowiedz', pos: [3.4, 0, 0], text: 'włącz rozbicie według sprzętu', style: 'muted' });
  const actors: ActorSpec[] = [
    { kind: 'blocks', id: 'slupki', shape: 'box', items: blocks },
    { kind: 'lines', id: 'podstawa', series: [{ key: 'podstawa', points: [[-9.4, G.y0, 0], [10.2, G.y0, 0]], color: 'ink', width: 1.5 }] },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: FLAT, actors, caption: 'Pary słupków: wartość 0 (niebieski) i 1 (pomarańczowy) w kolumnie awaria; liczba nad pomarańczowym to odsetek awarii w grupie.' };
}

const mixDemo: Demo<MixState> = {
  params: [
    {
      id: 'szanse',
      label: 'Skąd awarie',
      kind: 'choice',
      default: 'rowne',
      options: [
        { value: 'rowne', label: 'jednakowe szanse' },
        { value: 'sprzet', label: 'szanse według sprzętu' },
      ],
    },
    { id: 'rozbij', label: 'Rozbij według sprzętu', kind: 'toggle', default: false },
  ],
  intro: `Dwa światy po ${sesji(T1_SESSIONS)}. W pierwszym każda sesja ma szansę awarii ${fmtNum(CRASH_ALL, 4)}. W drugim szansa zależy od sprzętu: słaby ${fmtPct(CRASH_CHANCE[0])}, średni ${fmtPct(CRASH_CHANCE[1])}, mocny ${fmtPct(CRASH_CHANCE[2])}. Przełączaj światy i porównaj słupki, potem włącz rozbicie.`,
  init(env) {
    const mode = env.params.szanse === 'sprzet' ? 'sprzet' : 'rowne';
    const crashChance: [number, number, number] = mode === 'sprzet' ? CRASH_CHANCE : [CRASH_ALL, CRASH_ALL, CRASH_ALL];
    const t = generateSessions({ sessions: T1_SESSIONS, mode: 'random', hardwareShares: HARDWARE_SHARES, crashChance }, env.rng(STREAM_TRAP_MIX));
    return { mode, split: env.params.rozbij === true, hardware: t.hardware, crash: t.crash };
  },
  view: mixView,
  readouts(s): Readout[] {
    const all = groupShare(s, null);
    const out: Readout[] = [{ label: 'odsetek awarii w całej tabeli', text: fmtPct(all.share, 1), value: all.share, tag: 'wszystkie', strong: true }];
    if (s.split) {
      HARDWARE.forEach((h) => {
        const r = groupShare(s, h.index);
        out.push({ label: `sprzęt ${h.name} (${fmtCount(r.n, 'sesja', 'sesje', 'sesji')})`, text: fmtPct(r.share, 1), value: r.share, tag: `hw-${h.id}` });
      });
    }
    return out;
  },
  formulas(): LiveFormula[] {
    const sh = HARDWARE_SHARES.map((x) => fmtFixed(x, 2));
    const ch = CRASH_CHANCE.map((x) => fmtFixed(x, 2));
    return [
      {
        result: term('szansa awarii ogółem w świecie „według sprzętu”', CRASH_ALL, fmtFixed(CRASH_ALL, 4)),
        expr: [
          term('udział słabego', HARDWARE_SHARES[0], sh[0]),
          '×',
          term('szansa na słabym', CRASH_CHANCE[0], ch[0]),
          '+',
          term('udział średniego', HARDWARE_SHARES[1], sh[1]),
          '×',
          term('szansa na średnim', CRASH_CHANCE[1], ch[1]),
          '+',
          term('udział mocnego', HARDWARE_SHARES[2], sh[2]),
          '×',
          term('szansa na mocnym', CRASH_CHANCE[2], ch[2]),
        ],
        note: 'Tyle samo co szansa każdej sesji w świecie „jednakowe szanse”. Dlatego sama kolumna awarii nie odróżni tych światów.',
      },
    ];
  },
};

// ───────────────────────────── 2. wiersz = sesja czy próbka ─────────────────────────────

export interface RowsState {
  unit: 'sesja' | 'probka';
}

const RV = rowsView();
const BAR = { x0: -9, w: 18, y: 4.3, h: 0.9 };
const STRIP = { x0: -9, pitch: 0.16, size: 0.13 };

function rowsDemoView(s: RowsState) {
  const bySample = s.unit === 'probka';
  const a = bySample ? RV.crashRows : RV.crashSessions;
  const b = bySample ? RV.okRows : RV.okSessions;
  const wa = (BAR.w * a) / (a + b);
  const share = a / (a + b);
  const blocks: BlockItem[] = [
    { key: 'pasek-1', pos: [BAR.x0 + wa / 2, BAR.y, 0], size: [wa, BAR.h, 0.3], color: 'orange', tags: ['awaria'], info: `${fmtInt(a)} wierszy z awarią` },
    { key: 'pasek-0', pos: [BAR.x0 + wa + (BAR.w - wa) / 2, BAR.y, 0], size: [BAR.w - wa, BAR.h, 0.3], color: 'blue', tags: ['bez'], info: `${fmtInt(b)} wierszy bez awarii` },
  ];
  const strip = (key: string, y: number, count: number, color: 'orange' | 'blue', tag: string): void => {
    for (let i = 0; i < count; i++) blocks.push({ key: `${key}-${i}`, pos: [STRIP.x0 + STRIP.pitch * (i + 0.5), y, 0], size: STRIP.size, color, tags: [tag] });
  };
  const nCrash = bySample ? RV.rowsPerCrash : 1;
  const nOk = bySample ? RV.rowsPerOk : 1;
  strip('awaria', 0.6, nCrash, 'orange', 'awaria');
  strip('bez', -2.6, nOk, 'blue', 'bez');
  const rows = (n: number): string => `${fmtInt(n)} ${n === 1 ? 'wiersz' : 'wierszy'}`;
  const labels: LabelItem[] = [
    { key: 'pasek-t', pos: [BAR.x0, BAR.y + 0.95, 0], text: bySample ? `tabela próbek: ${fmtInt(RV.crashRows + RV.okRows)} wierszy` : `tabela sesji: ${fmtInt(T2.sessions)} wierszy`, style: 'title', anchor: 'left' },
    { key: 'pasek-v', pos: [BAR.x0 + BAR.w, BAR.y + 0.95, 0], text: `AVG(awaria) = ${fmtFixed(share, 3)}`, style: 'value', color: 'orange', anchor: 'right', tags: ['awaria'] },
    { key: 'awaria-t', pos: [STRIP.x0, 1.45, 0], text: `jedna sesja z awarią (${fmtInt(T2.minutesCrash)} min): ${rows(nCrash)}`, style: 'normal', anchor: 'left', tags: ['awaria'] },
    { key: 'bez-t', pos: [STRIP.x0, -1.75, 0], text: `jedna sesja bez awarii (${fmtInt(T2.minutesOk)} min): ${rows(nOk)}`, style: 'normal', anchor: 'left', tags: ['bez'] },
    {
      key: 'wniosek',
      pos: [0, -5.4, 0],
      text: bySample ? `sesja z awarią waży ${fmtInt(RV.rowsPerCrash)}, bez awarii ${fmtInt(RV.rowsPerOk)} — krótkie sesje tracą głos` : 'każda sesja waży tyle samo: jeden wiersz',
      style: 'muted',
    },
  ];
  return {
    camera: FLAT,
    actors: [
      { kind: 'blocks', id: 'wiersze', shape: 'box', items: blocks },
      { kind: 'labels', id: 'podpisy', items: labels },
    ] as ActorSpec[],
    caption: `Pasek: udział wierszy z awarią w tabeli. Pod nim: ile wierszy daje jedna sesja (próbka pozycji co ${fmtInt(T2.sampleEverySec)} s).`,
  };
}

const rowsDemo: Demo<RowsState> = {
  params: [
    {
      id: 'wiersz',
      label: 'Jeden wiersz to',
      kind: 'choice',
      default: 'sesja',
      options: [
        { value: 'sesja', label: 'sesja' },
        { value: 'probka', label: `próbka co ${fmtInt(T2.sampleEverySec)} s` },
      ],
    },
  ],
  intro: `${sesji(T2.sessions)}, awarię ma ${fmtPct(T2_RATE)}. Sesja bez awarii trwa średnio ${fmtInt(T2.minutesOk)} min, z awarią ${fmtInt(T2.minutesCrash)} min (awaria ją kończy). Przełącz, co jest jednym wierszem tabeli, i patrz na wynik \`AVG(awaria)\`.`,
  init(env) {
    return { unit: env.params.wiersz === 'probka' ? 'probka' : 'sesja' };
  },
  view: rowsDemoView,
  readouts(s): Readout[] {
    return [
      { label: 'AVG(awaria), wiersz = sesja', text: fmtFixed(RV.bySession, 3), value: RV.bySession, strong: s.unit === 'sesja' },
      { label: 'AVG(awaria), wiersz = próbka', text: fmtFixed(RV.bySample, 3), value: RV.bySample, strong: s.unit === 'probka' },
    ];
  },
  formulas(s): LiveFormula[] {
    if (s.unit === 'sesja') {
      return [
        {
          result: term('AVG(awaria) po sesjach', RV.bySession, fmtFixed(RV.bySession, 3), 'awaria'),
          expr: [term('sesje z awarią', RV.crashSessions, fmtInt(RV.crashSessions), 'awaria'), '/', term('wszystkie sesje', T2.sessions, fmtInt(T2.sessions))],
        },
      ];
    }
    return [
      {
        result: term('wiersze z awarią', RV.crashRows, fmtInt(RV.crashRows), 'awaria'),
        expr: [term('sesje z awarią', RV.crashSessions, fmtInt(RV.crashSessions), 'awaria'), '×', term('próbki w sesji z awarią', RV.rowsPerCrash, fmtInt(RV.rowsPerCrash))],
      },
      {
        result: term('wiersze bez awarii', RV.okRows, fmtInt(RV.okRows), 'bez'),
        expr: [term('sesje bez awarii', RV.okSessions, fmtInt(RV.okSessions), 'bez'), '×', term('próbki w sesji bez awarii', RV.rowsPerOk, fmtInt(RV.rowsPerOk))],
      },
      {
        result: term('AVG(awaria) po próbkach', RV.bySample, fmtFixed(RV.bySample, 3), 'awaria'),
        expr: [term('wiersze z awarią', RV.crashRows, fmtInt(RV.crashRows), 'awaria'), '/', '(', term('wiersze z awarią', RV.crashRows, fmtInt(RV.crashRows), 'awaria'), '+', term('wiersze bez awarii', RV.okRows, fmtInt(RV.okRows), 'bez'), ')'],
      },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

export const traps: Trap[] = [
  {
    id: 'jedna-szansa',
    title: 'Jedna kolumna, jedna szansa?',
    claim: `„Odsetek awarii ${fmtPct(T2_RATE)}, więc każda sesja ma ${fmtPct(T2_RATE)} szans na awarię.”`,
    body: `Kolumna 0/1 wygląda tak samo, gdy wszystkie sesje mają tę samą szansę ${fmtNum(CRASH_ALL, 4)}, i gdy słaby sprzęt ma ${fmtPct(CRASH_CHANCE[0])}, średni ${fmtPct(CRASH_CHANCE[1])}, a mocny ${fmtPct(CRASH_CHANCE[2])}. Przy udziałach ${HARDWARE_SHARES.map((x) => fmtPct(x)).join(' / ')} daje to razem ${fmtFixed(HARDWARE_SHARES[0], 2)} × ${fmtFixed(CRASH_CHANCE[0], 2)} + ${fmtFixed(HARDWARE_SHARES[1], 2)} × ${fmtFixed(CRASH_CHANCE[1], 2)} + ${fmtFixed(HARDWARE_SHARES[2], 2)} × ${fmtFixed(CRASH_CHANCE[2], 2)} = ${fmtFixed(CRASH_ALL, 4)}.\n\nRozkład zero-jedynkowy z jednym p to model, nie fakt o danych. Sama kolumna nie powie, czy p jest wspólne, czy to średnia z kilku grup. Odpowiedź daje dopiero rozbicie według cechy, która może zmieniać szansę. Gdy grupy mają różny skład, ten sam mechanizm potrafi odwrócić porównanie (lekcja 1.14).`,
    watch: 'Przełącz światy i porównaj słupki „wszystkie” — różnią się tylko losowo. Potem włącz rozbicie według sprzętu w obu światach.',
    demo: mixDemo,
    fix: { lessonId: '3.17', text: 'Mieszanki: rozkład jako ważona suma grup' },
  },
  {
    id: 'wiersz-probka',
    title: 'AVG(awaria) z tabeli próbek',
    claim: `„Złączyłem sesje z próbkami pozycji i policzyłem średnią kolumny awaria — ${fmtPct(RV.bySample, 1)}.”`,
    body: `Po złączeniu każda sesja daje tyle wierszy, ile ma próbek. Sesja z awarią jest krótsza (awaria ją kończy), więc ma mniej próbek i mniej waży w średniej. Wychodzi ${fmtInt(RV.crashRows)} / ${fmtInt(RV.crashRows + RV.okRows)} = ${fmtFixed(RV.bySample, 3)} zamiast ${fmtFixed(RV.bySession, 3)}.\n\nŚrednia kolumny 0/1 to odsetek WIERSZY. Zanim nazwiesz ją odsetkiem sesji, sprawdź, czy jeden wiersz to jedna sesja: policz awarie na poziomie sesji, a dopiero potem łącz z innymi tabelami. Ta sama tabela daje różne średnie zależnie od tego, co liczysz jako jeden przypadek (lekcja 1.13).`,
    watch: 'Przełącz „jeden wiersz to” i patrz, jak zmienia się pasek i liczba wierszy jednej sesji.',
    demo: rowsDemo,
    fix: { lessonId: '0.3', text: 'Co jest jednym wierszem' },
  },
];
