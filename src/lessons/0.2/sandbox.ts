/**
 * Lekcja 0.2 — piaskownica: wybierz kolumnę i inny, równie poprawny zapis; scena pokazuje stary i nowy
 * zapis tych samych sesji, odczyty mówią, czy średnia przeżyła przekodowanie. Suwak liczby sesji pokazuje,
 * że więcej danych nie naprawia działania niedozwolonego. Te same sesje co w krokach (strumień kroków).
 */
import { fmtCount, fmtInt, fmtNum, NO_VALUE } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, Demo, LabelItem, LineSeries, Readout, SceneSpec } from '../../engine/types';
import {
  BUILD_NAMES,
  CLASS_CODES,
  CLASS_NAMES,
  COLUMNS,
  ORIGIN_SHIFT,
  ROT,
  ROWS,
  STRONG_SLIDER,
  TZ_SHIFT,
  classCodes,
  ZONE_CODES,
  ZONE_NAMES,
  angleGap,
  arrowMean,
  avg,
  drawTable,
  fmtClock,
  kindOf,
  middleClasses,
  middleValue,
  modes,
  mod360,
  nearestZones,
  type ColId,
  type Numbering,
  type Table,
} from './model';
import { CAM, arrow, deg, dialCircle, onDial, stripPiece, type Strip } from './scene';

// ───────────────────────────── zapisy kolumn ─────────────────────────────

type Recode =
  | { name: string; type: 'affine'; a: number; b: number; unit: string }
  | { name: string; type: 'codes'; codes: number[] }
  | { name: string; type: 'rotate'; r: number };

interface ColumnSetup {
  /** Pierwotny zapis. */
  base: Recode;
  alts: [Recode, Recode];
}

const aff = (name: string, a: number, b: number, unit: string): Recode => ({ name, type: 'affine', a, b, unit });
const cod = (name: string, codes: number[]): Recode => ({ name, type: 'codes', codes });

/** Numery stref w numeracji (indeks strefy → numer). */
const zoneNb = (nb: Numbering): number[] => ZONE_CODES[nb];
/** Build: numer wydania, kolejny numer, dzień roku wydania (przykładowe daty). */
const BUILD_DAY = [45, 120];

/** Zapis kodami z nazwą zbudowaną z kodów („kody 0, 1, 10"). */
const codN = (prefix: string, codes: number[]): Recode => cod(`${prefix} ${codes.map(fmtInt).join(', ')}`, codes);
const yesNo = (yes: number, no: number): Recode => cod(`tak = ${fmtInt(yes)}, nie = ${fmtInt(no)}`, [no, yes]);
const utc = (h: number): Recode => aff(`godzina w UTC${h === 0 ? '' : h > 0 ? `+${fmtInt(h)}` : fmtNum(h)}`, 1, h, 'h');
const rot = (r: number): Recode => ({ name: r === 0 ? 'zero na północy' : `zero obrócone o ${fmtInt(r)}°`, type: 'rotate', r });
/** Inne zapisy: drugie przesunięcie strefy czasowej, drugi obrót zera, mnożniki jednostek. */
const TZ_OTHER = -5;
const ROT_OTHER = 90;

export const SETUPS: Record<ColId, ColumnSetup> = {
  czas_klatki_ms: { base: aff('milisekundy', 1, 0, 'ms'), alts: [aff('sekundy', 0.001, 0, 's'), aff('mikrosekundy', 1000, 0, 'µs')] },
  liczba_przyciec: { base: aff('sztuki', 1, 0, ''), alts: [aff('dziesiątki przycięć', 0.1, 0, ''), aff('setki przycięć', 0.01, 0, '')] },
  awaria: { base: yesNo(1, 0), alts: [yesNo(0, 1), yesNo(2, 1)] },
  powrot: { base: yesNo(1, 0), alts: [yesNo(0, 1), yesNo(2, 1)] },
  strefa_startu: { base: cod('numery w kolejności Stacji', zoneNb('stacja')), alts: [cod('numery alfabetycznie', zoneNb('alfabet')), cod('numery według wielkości', zoneNb('wielkosc'))] },
  klasa_sprzetu: { base: codN('kody', [...CLASS_CODES]), alts: [codN('kody', CLASS_CODES.map((c) => c + 1)), codN('kody', classCodes(STRONG_SLIDER.max))] },
  build: { base: codN('numer wydania', [4, 5]), alts: [codN('kolejne wydanie', [1, 2]), codN('dzień roku wydania', BUILD_DAY)] },
  czas_startu: { base: utc(0), alts: [utc(TZ_SHIFT), utc(TZ_OTHER)] },
  pozycja_konca: { base: aff('x w metrach', 1, 0, 'm'), alts: [aff(`x od nowego początku (x = ${fmtNum(ORIGIN_SHIFT[0])} m)`, 1, -ORIGIN_SHIFT[0], 'm'), aff('x w centymetrach', 100, 0, 'cm')] },
  kierunek_patrzenia_deg: { base: rot(0), alts: [rot(ROT), rot(ROT_OTHER)] },
};

/** Poziomy kolumn kodowanych (indeks poziomu dla każdej sesji) i ich nazwy. */
function levels(t: Table, col: ColId): { idx: number[]; names: string[] } | null {
  switch (col) {
    case 'awaria':
      return { idx: t.crash, names: ['nie', 'tak'] };
    case 'powrot':
      return { idx: t.ret, names: ['nie', 'tak'] };
    case 'strefa_startu':
      return { idx: t.zone, names: ZONE_NAMES };
    case 'klasa_sprzetu':
      return { idx: t.hw, names: CLASS_NAMES };
    case 'build':
      return { idx: t.build, names: BUILD_NAMES };
    default:
      return null;
  }
}

/** Wartości w pierwotnych jednostkach (przed zapisem). */
function rawValues(t: Table, col: ColId): number[] {
  switch (col) {
    case 'czas_klatki_ms':
      return t.frameT.map((v) => v / 10);
    case 'liczba_przyciec':
      return t.stutters;
    case 'czas_startu':
      return t.start.map((m) => m / 60);
    case 'pozycja_konca':
      return t.posT.map((p) => p[0] / 10);
    case 'kierunek_patrzenia_deg':
      return t.yaw;
    default:
      return levels(t, col)!.idx;
  }
}

/** Wartości w danym zapisie. */
export function encode(t: Table, col: ColId, r: Recode): number[] {
  const raw = rawValues(t, col);
  if (r.type === 'affine') return raw.map((v) => r.a * v + r.b);
  if (r.type === 'codes') return raw.map((k) => r.codes[k]);
  return raw.map((v) => mod360(v + r.r));
}

/**
 * Średnia z nowego zapisu przeliczona na stary zapis: liniowo (affine), po kole (obrót) albo — dla kodów —
 * przez łamaną łączącą kolejne poziomy (nowy kod → stary kod). Dla kategorii bez kolejności: null.
 */
export function backToBase(col: ColId, base: Recode, r: Recode, m: number): number | null {
  if (r.type === 'affine' && base.type === 'affine') return ((m - r.b) / r.a) * base.a + base.b;
  if (r.type === 'rotate' && base.type === 'rotate') return mod360(m - r.r + base.r);
  if (r.type === 'codes' && base.type === 'codes') {
    if (kindOf(col) === 'kategoria') return null;
    const pts = r.codes.map((c, k) => [c, base.codes[k]]).sort((p, q) => p[0] - q[0]);
    for (let k = 1; k < pts.length; k++) {
      const [x0, y0] = pts[k - 1];
      const [x1, y1] = pts[k];
      if (m <= x1 + 1e-12) return y0 + ((m - x0) / (x1 - x0)) * (y1 - y0);
    }
    return pts[pts.length - 1][1];
  }
  return null;
}

// ───────────────────────────── stan ─────────────────────────────

export interface SandboxState {
  col: ColId;
  alt: 0 | 1;
  n: number;
  t: Table;
}

const N_SLIDER = { min: 10, max: 500, step: 10 };

export interface SandboxResult {
  base: number[];
  next: number[];
  m0: number;
  m1: number;
  back: number | null;
  survived: boolean;
  /** Dla kategorii: strefy najbliższe średniej w obu numeracjach. */
  near?: [number[], number[]];
}

export function sandboxResult(s: SandboxState): SandboxResult {
  const set = SETUPS[s.col];
  const alt = set.alts[s.alt];
  const base = encode(s.t, s.col, set.base);
  const next = encode(s.t, s.col, alt);
  const m0 = avg(base);
  const m1 = avg(next);
  const back = backToBase(s.col, set.base, alt, m1);
  if (s.col === 'strefa_startu' && set.base.type === 'codes' && alt.type === 'codes') {
    const nb0 = numberingOf(set.base.codes);
    const nb1 = numberingOf(alt.codes);
    const near: [number[], number[]] = [nearestZones(m0, nb0), nearestZones(m1, nb1)];
    return { base, next, m0, m1, back, near, survived: near[0].join() === near[1].join() };
  }
  const survived = back !== null && (s.col === 'kierunek_patrzenia_deg' ? angleGap(back, m0) < 1e-9 : Math.abs(back - m0) < 1e-9 * Math.max(1, Math.abs(m0)));
  return { base, next, m0, m1, back, survived };
}

const numberingOf = (codes: number[]): Numbering => (['stacja', 'alfabet', 'wielkosc'] as Numbering[]).find((nb) => ZONE_CODES[nb].join() === codes.join())!;

// ───────────────────────────── tekst liczb ─────────────────────────────

function valueText(col: ColId, r: Recode, v: number): string {
  // średnia chwila startu to godzina zegarowa, tak jak w kroku 6 i w wartości środkowej
  if (col === 'czas_startu' && r.type === 'affine') return v < 0 ? `${fmtClock(v * 60 + 24 * 60)} poprzedniego dnia` : fmtClock(v * 60);
  if (r.type === 'rotate') return deg(v);
  if (r.type === 'affine') return `${fmtNum(v, Math.abs(v) < 0.1 ? 5 : 2)}${r.unit ? ` ${r.unit}` : ''}`;
  return fmtNum(v, 2);
}

function modeText(s: SandboxState): string {
  const kind = kindOf(s.col);
  const lv = levels(s.t, s.col);
  if (lv) {
    const m = modes(lv.idx);
    return `${m.values.map((k) => lv.names[k]).join(' i ')} (${m.values.length > 1 ? 'remis, po ' : ''}${fmtCount(m.count, 'sesja', 'sesje', 'sesji')})`;
  }
  if (kind === 'zliczenie') {
    const m = modes(s.t.stutters);
    return `${m.values.map(fmtInt).join(' i ')} (${m.values.length > 1 ? 'remis, po ' : ''}${fmtCount(m.count, 'sesja', 'sesje', 'sesji')})`;
  }
  if (kind === 'czas') return `${NO_VALUE} (dwa starty co do minuty to przypadek)`;
  return `${NO_VALUE} (najpierw trzeba zebrać wartości w koszyki — lekcja 0.4)`;
}

function middleText(s: SandboxState): string {
  const kind = kindOf(s.col);
  const lv = levels(s.t, s.col);
  if (kind === 'porzadkowa' && lv) {
    const m = middleClasses(lv.idx);
    return m.length === 1 ? lv.names[m[0]] : `między ${lv.names[m[0]]} a ${lv.names[m[1]]}`;
  }
  if (kind === 'ciagla' || kind === 'zliczenie') return valueText(s.col, SETUPS[s.col].base, middleValue(rawValues(s.t, s.col)));
  if (kind === 'czas') return fmtClock(middleValue(s.t.start));
  if (kind === 'kierunek') return `${NO_VALUE} (koło nie ma początku ani końca)`;
  return `${NO_VALUE} (wartości nie mają kolejności)`;
}

// ───────────────────────────── obraz ─────────────────────────────

const DIAL = { r: 3.6, a: [-5.6, 0.6] as [number, number], b: [5.6, 0.6] as [number, number] };

function dialScene(s: SandboxState, res: SandboxResult): SceneSpec {
  const set = SETUPS[s.col];
  const alt = set.alts[s.alt];
  const r = alt.type === 'rotate' ? alt.r : 0;
  const am = arrowMean(s.t.yaw);
  const series: LineSeries[] = [dialCircle('tarcza-a', DIAL.a, DIAL.r), dialCircle('tarcza-b', DIAL.b, DIAL.r)];
  const op = Math.max(0.15, Math.min(1, 12 / s.n));
  const labels: LabelItem[] = [];
  for (const [side, c, zero] of [['a', DIAL.a, 0], ['b', DIAL.b, r]] as Array<[string, [number, number], number]>) {
    s.t.yaw.forEach((y, i) => series.push({ ...arrow(`${side}-${i}`, c, DIAL.r * 0.8, y, 'blue', 1.4), opacity: op }));
    if (am.deg !== null) series.push(arrow(`${side}-strzalki`, c, DIAL.r * 0.95, am.deg, 'accent', 4));
    [0, 90, 180, 270].forEach((v) => {
      const p = onDial(c, DIAL.r + 0.55, v - zero);
      labels.push({ key: `${side}-t${v}`, pos: [p[0], p[1], 0.3] as [number, number, number], text: `${fmtInt(v)}°`, style: 'muted' as const });
    });
  }
  series.push(arrow('a-zwykla', DIAL.a, DIAL.r, res.m0, 'orange', 3, [], true));
  if (res.back !== null) series.push(arrow('b-zwykla', DIAL.b, DIAL.r, res.back, 'orange', 3, [], true));
  labels.push(
    { key: 'a-l', pos: [DIAL.a[0], -4.4, 0.3], text: `${set.base.name}: ${deg(res.m0)}`, style: 'normal' as const, color: 'orange' as const },
    { key: 'b-l', pos: [DIAL.b[0], -4.4, 0.3], text: `${alt.name}: ${deg(res.m1)}`, style: 'normal' as const, color: 'orange' as const },
  );
  return {
    camera: CAM,
    actors: [
      { kind: 'lines', id: 'tarcze', series },
      { kind: 'labels', id: 'podpisy', items: labels },
    ],
    caption: 'Te same kierunki na dwóch tarczach. Przerywana strzałka: zwykła średnia liczb; gruba: średnia strzałek.',
  };
}

function stripOf(id: string, y: number, values: number[], col: ColId, r: Recode): Strip {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = hi > lo ? (hi - lo) * 0.05 : 1;
  const domain: [number, number] = [lo - pad, hi + pad];
  const fmt = col === 'czas_startu' ? (v: number) => fmtNum(v, 1) : (v: number) => fmtNum(v, 4);
  return {
    id,
    y,
    x0: -4.2,
    x1: 10.8,
    domain,
    ticks:
      r.type === 'codes'
        ? [...new Set(r.codes)]
            .filter((c) => c >= lo && c <= hi)
            .sort((a, b) => a - b)
            .map((c) => ({ t: (c - domain[0]) / (domain[1] - domain[0]), label: col === 'strefa_startu' ? `${fmtNum(c)} ${ZONE_NAMES[r.codes.indexOf(c)]}` : fmtNum(c) }))
        : axisTicks(domain, 5, fmt),
    items: values.map((v, i) => ({ key: `${id}-${i}`, value: v, color: 'blue', info: `sesja ${fmtInt(i + 1)}` })),
    block: 0.32,
    maxH: 3.4,
  };
}

function stripScene(s: SandboxState, res: SandboxResult): SceneSpec {
  const set = SETUPS[s.col];
  const alt = set.alts[s.alt];
  const a = stripOf('stary', 3.2, res.base, s.col, set.base);
  const b = stripOf('nowy', -3.8, res.next, s.col, alt);
  const actors: ActorSpec[] = [
    ...stripPiece('stary', a, `${s.col}: ${set.base.name}`, `średnia ${valueText(s.col, set.base, res.m0)}`, res.m0, 1, [], -11.75),
    ...stripPiece('nowy', b, `${s.col}: ${alt.name}`, `średnia ${valueText(s.col, alt, res.m1)}`, res.m1, 1, [], -11.75),
  ];
  return {
    camera: CAM,
    actors,
    caption: 'Górna oś: pierwotny zapis kolumny, dolna: inny, równie poprawny zapis tych samych sesji. Kreska to średnia.',
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'kolumna', label: 'Kolumna', kind: 'choice', default: 'strefa_startu', options: COLUMNS.map((c) => ({ value: c.id, label: c.id })) },
    {
      id: 'zapis',
      label: 'Inny zapis',
      help: 'Każda kolumna ma dwa inne, równie poprawne zapisy; ich nazwy stoją w odczytach i na scenie.',
      kind: 'choice',
      default: '0',
      options: [
        { value: '0', label: 'pierwszy inny zapis' },
        { value: '1', label: 'drugi inny zapis' },
      ],
    },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: ROWS, min: N_SLIDER.min, max: N_SLIDER.max, step: N_SLIDER.step, format: fmtInt },
  ],
  intro: `Wybierz kolumnę i inny, równie poprawny zapis. Sprawdź: przy których kolumnach średnia przeżywa przekodowanie, a przy których nie? Czy więcej sesji coś zmienia? Porównaj też klasy sprzętu z kodami przesuniętymi o jeden i z kodem ${fmtInt(STRONG_SLIDER.max)} dla klasy mocny.`,
  init(env) {
    const c = env.params.kolumna;
    const col = (COLUMNS.find((x) => x.id === c)?.id ?? 'strefa_startu') as ColId;
    const alt = env.params.zapis === '1' ? 1 : 0;
    const n = typeof env.params.n === 'number' ? env.params.n : ROWS;
    return { col, alt, n, t: drawTable(env, n) };
  },
  view(s) {
    const res = sandboxResult(s);
    return s.col === 'kierunek_patrzenia_deg' ? dialScene(s, res) : stripScene(s, res);
  },
  readouts(s): Readout[] {
    const res = sandboxResult(s);
    const set = SETUPS[s.col];
    const alt = set.alts[s.alt];
    const out: Readout[] = [
      { label: 'rodzaj kolumny', text: kindName(s.col) },
      { label: 'pierwotny zapis → inny zapis', text: `${set.base.name} → ${alt.name}` },
      { label: 'średnia w pierwotnym zapisie', text: valueText(s.col, set.base, res.m0) },
      { label: 'średnia w innym zapisie', text: valueText(s.col, alt, res.m1) },
    ];
    if (res.near) {
      out.push({ label: 'strefa najbliżej średniej: przed → po', text: `${res.near[0].map((z) => ZONE_NAMES[z]).join(' / ')} → ${res.near[1].map((z) => ZONE_NAMES[z]).join(' / ')}` });
    } else if (res.back !== null) {
      out.push({ label: 'średnia z innego zapisu przeliczona z powrotem', text: valueText(s.col, set.base, res.back) });
    }
    out.push({
      label: 'werdykt',
      text: res.survived ? 'średnia przeżyła to przekodowanie' : 'średnia nie przeżyła tego przekodowania',
      strong: true,
    });
    if (s.col === 'klasa_sprzetu' && s.alt === 0) {
      out.push({
        label: 'uwaga',
        text: `przesunięcie wszystkich kodów o 1 przeżywa każda średnia. Działanie jest dozwolone dopiero wtedy, gdy przeżywa każdy poprawny zapis — sprawdź drugi zapis (kod ${fmtInt(STRONG_SLIDER.max)} dla klasy ${CLASS_NAMES[CLASS_NAMES.length - 1]}).`,
      });
    }
    if (s.col === 'build') out.push({ label: 'uwaga', text: 'przy dwóch poziomach każdy zapis z zachowaniem kolejności tylko przesuwa i rozciąga średnią — to w gruncie rzeczy odsetek wyższej wersji' });
    if (s.col === 'kierunek_patrzenia_deg') {
      const am = arrowMean(s.t.yaw);
      out.push({ label: 'średnia strzałek (w obu zapisach ten sam kierunek)', text: am.deg === null ? `${NO_VALUE} (strzałki się znoszą)` : deg(am.deg, 0) });
    }
    out.push({ label: 'najczęstsza wartość (dominanta)', text: modeText(s) });
    out.push({ label: 'wartość środkowa', text: middleText(s) });
    return out;
  },
};

function kindName(col: ColId): string {
  const names: Record<string, string> = {
    ciagla: 'zmienna ciągła',
    zliczenie: 'zliczenie',
    taknie: 'zmienna tak/nie',
    kategoria: 'zmienna kategoryczna',
    porzadkowa: 'zmienna porządkowa',
    czas: 'znacznik czasu',
    pozycja: 'pozycja 3D (tu: współrzędna x)',
    kierunek: 'dane kołowe (kierunek)',
  };
  return names[kindOf(col)];
}
