/**
 * Lekcja 0.2 — pułapki z pokazami (sceny płaskie, obszar ok. 667 × 450 px):
 *   1. „kod liczbowy to liczba" — średni kod błędu zależy od numeracji, liczności i dominanta nie,
 *   2. „średni kierunek to średnia kątów" — dwa kąty po dwóch stronach zera,
 *   3. „średnia pozycja błędów pokaże, gdzie szukać" — dwa skupiska, średnia pośrodku.
 * Dane pokazów są stałe (bez losowania): pułapka ma pokazać mechanizm, nie szum.
 */
import { fmtCount, fmtInt, fmtNum, NO_VALUE } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LineSeries, Readout, Trap, Vec3 } from '../../engine/types';
import { zoneAt } from '../../world';
import { CLOCK_PAIR, angleGap, arrowMean, avg, fmtClock, modes, mod360 } from './model';
import { arrow, deg, dialCircle, lab, mapActors, onDial, onMap, type MapFrame } from './scene';

/** Kamera płaska pułapek: x ∈ [−12; 12], y ∈ [−8,1; 8,1]. */
export const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 16.2, viewWidth: 24 };

// ───────────────────────────── 1. kody błędów ─────────────────────────────

/** Typy błędów z tygodnia: liczność i kod w starej i nowej numeracji. */
export const ERRORS = [
  { name: 'brak tekstury', count: 12, old: 2100, now: 3400 },
  { name: 'zerwane połączenie', count: 8, old: 1500, now: 3100 },
  { name: 'błąd skryptu', count: 5, old: 3200, now: 1200 },
  { name: 'przepełnienie pamięci', count: 3, old: 4100, now: 4800 },
  { name: 'awaria klienta', count: 2, old: 1800, now: 4500 },
];
const CODE_DOMAIN: [number, number] = [1000, 5000];

/** Średni kod błędu w numeracji (ważony licznością). */
export function meanCode(which: 'old' | 'now'): number {
  const n = ERRORS.reduce((a, e) => a + e.count, 0);
  return ERRORS.reduce((a, e) => a + e.count * e[which], 0) / n;
}
const ERR_N = ERRORS.reduce((a, e) => a + e.count, 0);
const ERR_MODE = modes(ERRORS.flatMap((e, k) => Array<number>(e.count).fill(k)));

interface CodesState {
  which: 'old' | 'now';
}

const codeX = (c: number): number => -9 + ((c - CODE_DOMAIN[0]) / (CODE_DOMAIN[1] - CODE_DOMAIN[0])) * 19;
const maxCount = Math.max(...ERRORS.map((e) => e.count));

const codesDemo: Demo<CodesState> = {
  params: [
    {
      id: 'numeracja',
      label: 'Numeracja kodów',
      kind: 'choice',
      default: 'old',
      options: [
        { value: 'old', label: 'stara numeracja' },
        { value: 'now', label: 'nowa numeracja' },
      ],
    },
  ],
  intro: `Te same ${fmtCount(ERR_N, 'błąd', 'błędy', 'błędów')} z tygodnia, dwie numeracje kodów. Przełącz numerację i patrz: co się zmienia, a co zostaje.`,
  init: (env) => ({ which: env.params.numeracja === 'now' ? 'now' : 'old' }),
  view(s) {
    const labels: LabelItem[] = [];
    const bars: BlockItem[] = [];
    const onAxis: BlockItem[] = [];
    ERRORS.forEach((e, k) => {
      const y = 5.6 - 1.15 * k;
      const w = (e.count / maxCount) * 9.5;
      labels.push(lab(`n-${k}`, -11.75, y, `${e.name} · kod ${fmtInt(e[s.which])}`, { style: 'normal', tags: [`blad-${k}`] }));
      bars.push({ key: `b-${k}`, pos: [-2.9 + w / 2, y, 0], size: [w, 0.6, 0.1], color: 'blue', tags: [`blad-${k}`], info: `${e.name}: ${fmtInt(e.count)}` });
      labels.push(lab(`c-${k}`, -2.9 + w + 0.2, y, fmtInt(e.count), { style: 'value', tags: [`blad-${k}`] }));
      const h = e.count * 0.18;
      onAxis.push({ key: `a-${k}`, pos: [codeX(e[s.which]), -3.2 + h / 2, 0], size: [0.4, h, 0.1], color: 'blue', tags: [`blad-${k}`], info: `${e.name}: kod ${fmtInt(e[s.which])}` });
    });
    const m = meanCode(s.which);
    labels.push({ key: 'srednia', pos: [codeX(m), -0.3, 0.3], text: `średni kod: ${fmtInt(m)}`, style: 'value', color: 'accent', anchor: 'bottom', tags: ['srednia'] });
    const line: LineSeries = { key: 'srednia', points: [[codeX(m), -3.3, 0.2], [codeX(m), -0.5, 0.2]], color: 'accent', width: 3, tags: ['srednia'] };
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'paski', shape: 'box', items: bars },
        { kind: 'blocks', id: 'kody', shape: 'box', items: onAxis },
        { kind: 'axis', id: 'os-kodow', from: [-9, -3.2, 0], to: [10, -3.2, 0], ticks: axisTicks(CODE_DOMAIN, 4, fmtInt), title: 'kod błędu' },
        { kind: 'lines', id: 'linie', series: [line] },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'U góry: ile było błędów każdego typu. Na dole te same błędy na osi kodów; kreska to średni kod.',
    };
  },
  readouts(s): Readout[] {
    const m = meanCode(s.which);
    return [
      { label: 'średni kod błędu', text: fmtInt(m), value: Math.round(m), tag: 'srednia', strong: true },
      { label: 'najczęstszy typ błędu (dominanta)', text: `${ERRORS[ERR_MODE.values[0]].name}: ${fmtInt(ERR_MODE.count)} z ${fmtInt(ERR_N)}` },
      { label: 'liczności typów', text: ERRORS.map((e) => fmtInt(e.count)).join(', ') },
    ];
  },
};

// ───────────────────────────── 2. kierunki ─────────────────────────────

/** Kąty z cytatu pułapki i z wyjaśnienia (dwa kąty po dwóch stronach zera). */
export const T2_CLAIM = { a: 355, b: 1 };
export const T2_BODY = [359, 1] as const;
/** Para do wypróbowania we wstępie pokazu i przykład godziny w opisie suwaka. */
const T2_TRY = [350, 10];
const HELP_DEG = 345;
const DIAL = { c: [-5.4, -0.3] as [number, number], r: 4.2 };

interface DirState {
  a: number;
  b: number;
  hours: boolean;
}

/** Kąt jako napis: stopnie albo godzina doby (15° = 1 godzina). */
const asText = (v: number, hours: boolean): string => (hours ? fmtClock(mod360(v) * 4) : deg(v, 1));

const dirDemo: Demo<DirState> = {
  params: [
    { id: 'a', label: 'Kierunek A', help: `W trybie godzin ${fmtInt(360 / 24)}° to jedna godzina (${fmtInt(HELP_DEG)}° = ${fmtClock(HELP_DEG * 4)}).`, kind: 'slider', default: T2_CLAIM.a, min: 0, max: 359, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'b', label: 'Kierunek B', kind: 'slider', default: T2_CLAIM.b, min: 0, max: 359, step: 1, format: (v) => `${fmtInt(v)}°` },
    { id: 'godziny', label: 'Pokaż jako godziny doby', kind: 'toggle', default: false },
  ],
  intro: `Ustaw dwa kierunki po dwóch stronach zera (np. ${T2_TRY.map((v) => `${fmtInt(v)}°`).join(' i ')}). Przerywana strzałka to zwykła średnia liczb, gruba — średnia strzałek. Przełącznik zamienia kąty na godziny doby: kłopot jest ten sam.`,
  init: (env) => ({
    a: typeof env.params.a === 'number' ? env.params.a : T2_CLAIM.a,
    b: typeof env.params.b === 'number' ? env.params.b : T2_CLAIM.b,
    hours: env.params.godziny === true,
  }),
  view(s) {
    const plain = (s.a + s.b) / 2;
    const am = arrowMean([s.a, s.b]);
    const series: LineSeries[] = [
      dialCircle('tarcza', DIAL.c, DIAL.r),
      arrow('a', DIAL.c, DIAL.r * 0.8, s.a, 'blue', 2.5, ['kierunki']),
      arrow('b', DIAL.c, DIAL.r * 0.8, s.b, 'blue', 2.5, ['kierunki']),
      arrow('zwykla', DIAL.c, DIAL.r, plain, 'orange', 3, ['zwykla'], true),
    ];
    if (am.deg !== null) series.push(arrow('strzalki', DIAL.c, DIAL.r * 0.95, am.deg, 'accent', 4.5, ['strzalki']));
    const labels: LabelItem[] = [0, 90, 180, 270].map((v) => {
      const p = onDial(DIAL.c, DIAL.r + 0.55, v);
      return { key: `t-${v}`, pos: [p[0], p[1], 0.3] as Vec3, text: s.hours ? fmtClock(v * 4) : `${fmtInt(v)}°`, style: 'muted' as const };
    });
    const x = 1.6;
    labels.push(
      lab('l-a', x, 4.4, `A: ${asText(s.a, s.hours)}`, { style: 'normal', color: 'blue', tags: ['kierunki'] }),
      lab('l-b', x, 3.6, `B: ${asText(s.b, s.hours)}`, { style: 'normal', color: 'blue', tags: ['kierunki'] }),
      lab('l-z', x, 2.4, `zwykła średnia: ${asText(plain, s.hours)}`, { style: 'normal', color: 'orange', tags: ['zwykla'] }),
      lab('l-s', x, 1.6, am.deg === null ? 'średnia strzałek: brak (znoszą się)' : `średnia strzałek: ${asText(am.deg, s.hours)}`, { style: 'normal', color: 'accent', tags: ['strzalki'] }),
    );
    if (am.deg !== null) labels.push(lab('l-g', x, 0.4, `rozjazd: ${deg(angleGap(plain, am.deg), 0)}`, { style: 'normal' }));
    return {
      camera: FLAT,
      actors: [
        { kind: 'lines', id: 'tarcza', series },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: 'Cienkie strzałki: dwa kierunki. Przerywana: zwykła średnia liczb. Gruba: średnia strzałek.',
    };
  },
  readouts(s): Readout[] {
    const plain = (s.a + s.b) / 2;
    const am = arrowMean([s.a, s.b]);
    return [
      { label: 'zwykła średnia liczb', text: asText(plain, s.hours), tag: 'zwykla' },
      { label: 'średnia strzałek', text: am.deg === null ? `${NO_VALUE} (strzałki wskazują przeciwne strony i się znoszą)` : asText(am.deg, s.hours), tag: 'strzalki', strong: true },
      { label: 'odległość kierunków A i B na kole', text: deg(angleGap(s.a, s.b), 0) },
    ];
  },
};

// ───────────────────────────── 3. średnia pozycja błędów ─────────────────────────────

/** Błędy z tygodnia: trzy w Galerii i trzy na Tarasie (x, z w metrach; y = 0). */
export const T3_POINTS: Vec3[] = [
  [-7.4, 0, 5.2],
  [-6.6, 0, 5.4],
  [-7.1, 0, 5.8],
  [6.8, 0, 5.2],
  [7.3, 0, 5.6],
  [7.0, 0, 5.8],
];
export const T3_MEAN: Vec3 = [0, 1, 2].map((k) => avg(T3_POINTS.map((p) => p[k]))) as Vec3;
/** Koszyki mapy: kwadraty o boku tylu metrów. */
export const T3_BIN = 5;
const T3_MAP: MapFrame = { cx: -4.6, cy: 0, s: 0.68 };

interface PosState {
  bins: boolean;
}

function binCounts(): Array<{ x: number; z: number; count: number }> {
  const m = new Map<string, { x: number; z: number; count: number }>();
  for (const p of T3_POINTS) {
    const bx = Math.floor(p[0] / T3_BIN) * T3_BIN;
    const bz = Math.floor(p[2] / T3_BIN) * T3_BIN;
    const k = `${bx}/${bz}`;
    const cur = m.get(k) ?? { x: bx, z: bz, count: 0 };
    m.set(k, { ...cur, count: cur.count + 1 });
  }
  return [...m.values()];
}

const fmtXZ = (p: Vec3): string => `(${fmtNum(p[0], 1)}; ${fmtNum(p[1], 1)}; ${fmtNum(p[2], 1)})`;
export const T3_MEAN_ZONE = zoneAt(T3_MEAN)?.name ?? null;
const errorsIn = (name: string | null): number => T3_POINTS.filter((p) => (zoneAt(p)?.name ?? null) === name).length;
const groups = (): string => {
  const names = [...new Set(T3_POINTS.map((p) => zoneAt(p)?.name ?? 'poza strefami'))];
  return names.map((n) => `${n}: ${fmtInt(T3_POINTS.filter((p) => (zoneAt(p)?.name ?? 'poza strefami') === n).length)}`).join(', ');
};

const posDemo: Demo<PosState> = {
  params: [
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: 'srednia',
      options: [
        { value: 'srednia', label: 'średnia pozycja' },
        { value: 'koszyki', label: 'mapa w koszykach' },
      ],
    },
  ],
  intro: `${fmtCount(T3_POINTS.length, 'błąd', 'błędy', 'błędów')} z tygodnia na rzucie Stacji. Porównaj średnią pozycję z mapą, na której policzono błędy w kwadratach ${fmtInt(T3_BIN)} × ${fmtInt(T3_BIN)} m.`,
  init: (env) => ({ bins: env.params.widok === 'koszyki' }),
  view(s) {
    const pts: BlockItem[] = T3_POINTS.map((p, i) => ({ key: `e-${i}`, pos: onMap(T3_MAP, p[0], p[2], 0.2), size: 0.42, color: 'blue', tags: ['bledy'], info: `błąd ${fmtInt(i + 1)}: ${fmtXZ(p)}` }));
    const actors: ActorSpec[] = [...mapActors('mapa', T3_MAP)];
    const labels: LabelItem[] = [];
    if (s.bins) {
      const cells: ActorSpec[] = binCounts().map((c) => ({
        kind: 'plane' as const,
        id: `kosz-${c.x}-${c.z}`,
        center: onMap(T3_MAP, c.x + T3_BIN / 2, c.z + T3_BIN / 2, 0.05),
        size: [T3_BIN * T3_MAP.s, T3_BIN * T3_MAP.s] as [number, number],
        normal: 'z' as const,
        color: 'orange' as const,
        opacity: 0.2 + 0.15 * c.count,
        outline: true,
        tags: ['koszyki'],
      }));
      actors.push(...cells);
      binCounts().forEach((c) => {
        const p = onMap(T3_MAP, c.x + T3_BIN / 2, c.z + T3_BIN / 2 + 1.6);
        labels.push({ key: `k-${c.x}-${c.z}`, pos: [p[0], p[1], 0.4], text: `${fmtInt(c.count)} w koszyku`, style: 'value', tags: ['koszyki'] });
      });
    } else {
      pts.push({ key: 'srednia', pos: onMap(T3_MAP, T3_MEAN[0], T3_MEAN[2], 0.3), size: 0.6, color: 'accent', tags: ['srednia'], info: `średnia pozycja ${fmtXZ(T3_MEAN)}` });
    }
    labels.push(
      lab('l1', 3.4, 5.6, '● błąd', { style: 'normal', color: 'blue' }),
      lab('l2', 3.4, 4.8, s.bins ? '■ koszyk z błędami' : '● średnia pozycja', { style: 'normal', color: s.bins ? 'orange' : 'accent' }),
      lab('l3', 3.4, 3.4, `średnia = ${fmtXZ(T3_MEAN)}`, { style: 'normal' }),
      lab('l4', 3.4, 2.6, T3_MEAN_ZONE ? `wypada w strefie ${T3_MEAN_ZONE}` : 'wypada poza strefami', { style: 'normal', color: 'accent' }),
      lab('l5', 3.4, 1.8, `błędów w tej strefie: ${fmtInt(errorsIn(T3_MEAN_ZONE))}`, { style: 'normal' }),
    );
    actors.push({ kind: 'blocks', id: 'bledy', shape: 'sphere', items: pts }, { kind: 'labels', id: 'podpisy', items: labels });
    return {
      camera: FLAT,
      actors,
      caption: s.bins ? 'Mapa w koszykach: widać dwa skupiska błędów.' : 'Kropki to błędy, większa kropka — ich średnia pozycja.',
    };
  },
  readouts(): Readout[] {
    return [
      { label: 'średnia pozycja błędów', text: fmtXZ(T3_MEAN), tag: 'srednia' },
      { label: 'strefa, w której wypada średnia', text: T3_MEAN_ZONE ?? 'poza strefami', strong: true },
      { label: 'błędy w tej strefie', text: fmtInt(errorsIn(T3_MEAN_ZONE)), value: errorsIn(T3_MEAN_ZONE) },
      { label: 'gdzie naprawdę były błędy', text: groups() },
    ];
  },
};

// ───────────────────────────── lista ─────────────────────────────

const codeClaim = `„Średni kod błędu wzrósł z ${fmtInt(meanCode('old'))} do ${fmtInt(meanCode('now'))}, więc błędy są poważniejsze”.`;

export const traps: Trap[] = [
  {
    id: '0.2-t1',
    title: 'Kod liczbowy to liczba',
    claim: codeClaim,
    body: `Kody błędów, numery stref i \`id_uzytkownika\` to nazwy zapisane cyframi. Ich numeracja jest umowna: ktoś mógł ją ułożyć alfabetycznie, według podsystemu albo kolejności zgłoszeń. W pokazie są te same błędy przed i po zmianie numeracji — średni kod skacze z ${fmtInt(meanCode('old'))} do ${fmtInt(meanCode('now'))}, a nie zmienił się ani jeden błąd. Kod błędu to [[zmienna kategoryczna]]: wolno liczyć, ile jest błędów każdego typu, i wskazać najczęstszy typ ([[dominanta]]).`,
    watch: 'Przełącz numerację. Zobacz, że paski liczności i najczęstszy typ zostają, a kreska średniego kodu skacze.',
    demo: codesDemo,
    fix: { lessonId: '1.12', text: 'Liczności i odsetki typów w tabelach krzyżowych' },
  },
  {
    id: '0.2-t2',
    title: 'Średni kierunek to średnia kątów',
    claim: `„Średni kierunek patrzenia w Arenie to ${deg((T2_CLAIM.a + T2_CLAIM.b) / 2, 0)}”.`,
    body: `${T2_BODY.map((v) => `${fmtInt(v)}°`).join(' i ')} to prawie ten sam kierunek — różnią się o ${deg(angleGap(T2_BODY[0], T2_BODY[1]), 0)}. Ich zwykła średnia to ${deg((T2_BODY[0] + T2_BODY[1]) / 2, 0)}, czyli kierunek przeciwny. Kąty to [[dane kołowe]]: po 359° wraca 0°, a zwykła średnia nie wie o tym zawinięciu. Kierunek średni bierz ze strzałek: dodaj strzałki i odczytaj kierunek wypadkowej. Z godziną doby jest tak samo: ${CLOCK_PAIR.map((h) => fmtClock(h * 60)).join(' i ')} to nie „średnio ${fmtClock(((CLOCK_PAIR[0] + CLOCK_PAIR[1]) / 2) * 60)}”.`,
    watch: 'Ustaw A i B po dwóch stronach zera, potem po tej samej stronie. Patrz, kiedy przerywana strzałka rozjeżdża się z grubą. Włącz godziny doby.',
    demo: dirDemo,
    fix: { lessonId: '12.9', text: 'Statystyka kierunków i pór doby' },
  },
  {
    id: '0.2-t3',
    title: 'Średnia pozycja błędów pokaże, gdzie szukać',
    claim: `„Środek wszystkich błędów leży ${T3_MEAN_ZONE ? `w strefie ${T3_MEAN_ZONE}` : 'między strefami'}, więc problem jest tam”.`,
    body: `Błędy są w dwóch miejscach: ${groups()}. Średnia pozycja ${fmtXZ(T3_MEAN)} wypada pośrodku, ${T3_MEAN_ZONE ? `w strefie ${T3_MEAN_ZONE}` : 'poza strefami'}, gdzie błędów było ${fmtInt(errorsIn(T3_MEAN_ZONE))}. Średnia pozycja to poprawny rachunek, ale jeden punkt nie opisze chmury, która ma dwa skupiska. Zanim cokolwiek uśrednisz, narysuj punkty albo policz je w koszykach na mapie.`,
    watch: 'Przełącz widok na „mapa w koszykach”: dwa skupiska, a w miejscu średniej — pusto.',
    demo: posDemo,
    fix: { lessonId: '1.15', text: 'Jak opisać chmurę pozycji' },
  },
];
