/**
 * Lekcja 2.1 — pułapki („kiedy to kłamie"), każda z własnym pokazem:
 *   1. złudzenie gracza — częstość przycięć zaraz po serii gładkich wejść jest taka sama jak zawsze
 *                         (liczona ze wszystkich 20 światów, żeby sam przypadek nie udawał efektu),
 *   2. mała próba       — 2 przycięcia na 4 wejścia to nie „50%",
 *   3. serie            — gdy wejścia nie są niezależne, lejek jest dużo szerszy przy tej samej częstości.
 * Sceny pułapek są płaskie (kamera ortograficzna): tu liczy się odczyt, nie przestrzeń.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, parseNumber, plural } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, BlockItem, CameraSpec, Demo, LabelItem, LineSeries, LiveFormula, Readout, Trap, Vec3 } from '../../engine/types';
import { binomialAtLeast, frequencyStandardError } from '../../stats/prob';
import { tunnelTruth } from '../../world';
import {
  CHANCE,
  LONG_RUN,
  STREAM_BURSTY,
  STREAM_SAMPLES,
  WORLDS,
  afterSmoothRun,
  chartPoints,
  countHits,
  drawWorlds,
  followsSmoothRun,
  frequency,
  frequencyAt,
  spreadAt,
  tunnelConfig,
  widthDigits,
} from './model';
import { chartActors, chartPos, przyciec, runningLine, swiatow, wejsc, wejscLoc, type ChartFrame } from './scene';

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 13.4, viewWidth: 22.5 };

// ───────────────────────────── 1. złudzenie gracza ─────────────────────────────

export interface GamblerState {
  /** Długość serii gładkich wejść, po której wybieramy następne wejście. */
  run: number;
  /** Wszystkie światy, każdy po LONG_RUN wejść; pasek na górze sceny pokazuje początek świata 1. */
  worlds: Uint8Array[];
}

export interface GamblerCounts {
  /** Wejścia następujące zaraz po serii gładkich — we wszystkich światach razem. */
  afterAll: number;
  /** Ile z nich miało przycięcie. */
  afterHits: number;
  /** Wszystkie wejścia we wszystkich światach. */
  all: number;
  /** Wszystkie przycięcia. */
  hits: number;
}

/** Zliczenia pokazu — sumowane po światach; serie nie przechodzą z jednego świata do drugiego. */
export function gamblerCounts(s: GamblerState): GamblerCounts {
  const out: GamblerCounts = { afterAll: 0, afterHits: 0, all: 0, hits: 0 };
  for (const w of s.worlds) {
    const a = afterSmoothRun(w, s.run);
    out.afterAll += a.all;
    out.afterHits += a.hits;
    out.all += w.length;
    out.hits += countHits(w);
  }
  return out;
}

/** Tyle pierwszych wejść widać w pasku na górze sceny. */
const RIBBON = 120;
const RIBBON_ROW = 30;
const RIBBON_X0 = -8.7;
const RIBBON_PITCH = 0.6;
const RIBBON_Y0 = 5.3;
const RIBBON_RISE = 0.92;
const BAR_X0 = -8.7;
const BAR_WIDTH = 17.4;
const BAR_HEIGHT = 0.8;

const ribbonPos = (i: number): Vec3 => [RIBBON_X0 + (i % RIBBON_ROW) * RIBBON_PITCH, RIBBON_Y0 - Math.floor(i / RIBBON_ROW) * RIBBON_RISE, 0];

/** Poziomy pasek podzielony na część pomarańczową (przycięcia) i niebieską (gładkie). */
function splitBar(key: string, y: number, hits: number, all: number, hitTags: string[], okTags: string[]): BlockItem[] {
  if (all <= 0) return [];
  const wHit = (hits / all) * BAR_WIDTH;
  const out: BlockItem[] = [];
  if (hits > 0) {
    out.push({ key: `${key}-p`, pos: [BAR_X0 + wHit / 2, y, 0], size: [wHit, BAR_HEIGHT, 0.3], color: 'orange', tags: hitTags, info: `${fmtInt(hits)} z ${fmtInt(all)} z przycięciem` });
  }
  if (all > hits) {
    out.push({
      key: `${key}-g`,
      pos: [BAR_X0 + wHit + (BAR_WIDTH - wHit) / 2, y, 0],
      size: [BAR_WIDTH - wHit, BAR_HEIGHT, 0.3],
      color: 'blue',
      tags: okTags,
      info: `${fmtInt(all - hits)} z ${fmtInt(all)} gładko`,
    });
  }
  return out;
}

const gladkich = (run: number): string => `${fmtInt(run)} ${plural(run, 'gładkim', 'gładkich', 'gładkich')} z rzędu`;
/** „zaraz po gładkim wejściu” (seria długości 1) albo „zaraz po 5 gładkich z rzędu”. */
const zarazPo = (run: number): string => (run === 1 ? 'zaraz po gładkim wejściu' : `zaraz po ${gladkich(run)}`);

/** Długość serii z „kuszącej myśli" — wartość domyślna suwaka. */
const GAMBLER_RUN = 5;

const gamblerDemo: Demo<GamblerState> = {
  params: [
    {
      id: 'run',
      label: 'Długość serii gładkich wejść',
      kind: 'slider',
      default: GAMBLER_RUN,
      min: 1,
      max: 8,
      step: 1,
      format: fmtInt,
      help: 'Wybieramy każde wejście, przed którym tyle wejść z rzędu przeszło gładko.',
    },
  ],
  intro: `${swiatow(WORLDS)} po ${wejsc(LONG_RUN)}, szansa przycięcia ${fmtPct(CHANCE)}. Pokaz wybiera wejścia następujące zaraz po serii gładkich i liczy częstość przycięć tylko wśród nich — we wszystkich światach razem. Pasek na górze pokazuje początek świata 1.`,
  init(env) {
    const run = typeof env.params.run === 'number' ? env.params.run : GAMBLER_RUN;
    return { run, worlds: drawWorlds(env, WORLDS, LONG_RUN, CHANCE) };
  },
  view(s) {
    const entries = s.worlds[0];
    const shown = Math.min(RIBBON, entries.length);
    const balls: BlockItem[] = [];
    const inRun = new Uint8Array(shown);
    for (let i = 0; i < shown; i++) {
      const picked = followsSmoothRun(entries, i, s.run);
      if (picked) for (let j = i - s.run; j < i; j++) inRun[j] = 1;
      const isHit = entries[i] === 1;
      const tags = ['wszystkie', isHit ? 'przyciecie' : 'gladko'];
      if (picked) tags.push('po-serii');
      if (picked && isHit) tags.push('po-serii-przyciecie');
      balls.push({
        key: `w${i}`,
        pos: ribbonPos(i),
        size: picked ? 0.5 : 0.4,
        color: isHit ? 'orange' : 'blue',
        glow: picked,
        tags,
        info: `wejście ${fmtInt(i + 1)}: ${isHit ? 'przycięcie' : 'gładko'}${picked ? ` — ${zarazPo(s.run)}` : ''}`,
      });
    }
    // kreska pod każdą serią gładkich, po której wybraliśmy następne wejście
    const underlines: LineSeries[] = [];
    for (let i = 0; i < shown; i++) {
      if (!inRun[i]) continue;
      let end = i;
      while (end + 1 < shown && inRun[end + 1] && (end + 1) % RIBBON_ROW !== 0) end += 1;
      const a = ribbonPos(i);
      const b = ribbonPos(end);
      underlines.push({
        key: `seria-${i}`,
        points: [
          [a[0] - 0.24, a[1] - 0.36, 0],
          [b[0] + 0.24, b[1] - 0.36, 0],
        ],
        color: 'ink',
        width: 2.5,
        tags: ['serie'],
      });
      i = end;
    }
    const c = gamblerCounts(s);
    const after = { all: c.afterAll, hits: c.afterHits };
    const hits = c.hits;
    const n = c.all;
    const yAfter = 0.3;
    const yAll = -2.6;
    const xChance = BAR_X0 + CHANCE * BAR_WIDTH;
    const labels: LabelItem[] = [
      { key: 'pasek', pos: [RIBBON_X0 - 0.2, RIBBON_Y0 + 0.75, 0], text: `świat 1: pierwsze ${fmtInt(shown)} z ${fmtInt(entries.length)} wejść, po kolei (rzędami)`, style: 'muted', anchor: 'left' },
      {
        key: 'po-serii',
        pos: [BAR_X0 - 0.2, yAfter + 0.85, 0],
        // bez „tylko”: dłuższy podpis nachodzi na częstość po prawej stronie paska
        text: `wejścia ${zarazPo(s.run)}: ${fmtInt(after.all)}`,
        style: 'title',
        anchor: 'left',
        tags: ['po-serii'],
      },
      { key: 'wszystkie', pos: [BAR_X0 - 0.2, yAll + 0.85, 0], text: `wszystkie wejścia: ${fmtInt(n)}`, style: 'title', anchor: 'left', tags: ['wszystkie'] },
      { key: 'szansa', pos: [xChance, yAll - 0.95, 0], text: `prawdziwa szansa ${fmtPct(CHANCE)}`, style: 'muted', anchor: 'top', tags: ['szansa'] },
      {
        key: 'f-wszystkie',
        pos: [BAR_X0 + BAR_WIDTH, yAll + 0.85, 0],
        text: `częstość ${fmtFixed(frequency(hits, n), 3)}`,
        style: 'value',
        color: 'orange',
        anchor: 'right',
        tags: ['wszystkie'],
      },
    ];
    if (after.all > 0) {
      labels.push({
        key: 'f-po-serii',
        pos: [BAR_X0 + BAR_WIDTH, yAfter + 0.85, 0],
        text: `częstość ${fmtFixed(frequency(after.hits, after.all), 3)}`,
        style: 'value',
        color: 'orange',
        anchor: 'right',
        tags: ['po-serii'],
      });
    } else {
      labels.push({ key: 'f-po-serii', pos: [BAR_X0 + BAR_WIDTH, yAfter, 0], text: 'nie było takich wejść', style: 'muted', anchor: 'right' });
    }
    const actors: ActorSpec[] = [
      { kind: 'blocks', id: 'pasek', shape: 'sphere', items: balls },
      {
        kind: 'blocks',
        id: 'slupki',
        shape: 'box',
        items: [
          ...splitBar('po', yAfter, after.hits, after.all, ['po-serii', 'po-serii-przyciecie'], ['po-serii']),
          ...splitBar('wsz', yAll, hits, n, ['wszystkie', 'przyciecie'], ['wszystkie', 'gladko']),
        ],
      },
      {
        kind: 'lines',
        id: 'linie',
        series: [
          ...underlines,
          {
            key: 'szansa',
            points: [
              [xChance, yAfter + BAR_HEIGHT / 2 + 0.15, 0.4],
              [xChance, yAll - BAR_HEIGHT / 2 - 0.4, 0.4],
            ],
            color: 'ink',
            width: 1.5,
            dashed: true,
            tags: ['szansa'],
          },
        ],
      },
      { kind: 'labels', id: 'podpisy', items: labels },
    ];
    return {
      camera: FLAT,
      actors,
      caption: `Lampka: wejście ${zarazPo(s.run)} (seria podkreślona). Dwa paski na dole liczą wszystkie ${swiatow(s.worlds.length)} razem: udział przycięć wśród wybranych wejść i wśród wszystkich.`,
    };
  },
  readouts(s): Readout[] {
    const c = gamblerCounts(s);
    const all = frequency(c.hits, c.all);
    const out: Readout[] = [{ label: `wejść ${zarazPo(s.run)}`, text: fmtInt(c.afterAll), value: c.afterAll, tag: 'po-serii' }];
    if (c.afterAll > 0) {
      const f = frequency(c.afterHits, c.afterAll);
      const se = frequencyStandardError(CHANCE, c.afterAll);
      // różnica dwóch POKAZANYCH liczb — żeby odejmowanie z ekranu zgadzało się co do cyfry
      const shownDiff = parseNumber(fmtFixed(f, 3))! - parseNumber(fmtFixed(all, 3))!;
      out.push(
        { label: 'częstość przycięć zaraz po serii', text: fmtFixed(f, 3), value: f, tag: 'po-serii', strong: true },
        { label: 'częstość przycięć wśród wszystkich wejść', text: fmtFixed(all, 3), value: all, tag: 'wszystkie' },
        { label: 'różnica (po serii − wszystkie)', text: fmtSigned(shownDiff, 3), value: shownDiff },
        { label: 'typowy rozrzut częstości z tylu wybranych wejść (sam przypadek)', text: `±${fmtFixed(se, 3)}`, value: se },
      );
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const c = gamblerCounts(s);
    const after = { all: c.afterAll, hits: c.afterHits };
    const hits = c.hits;
    const n = c.all;
    const out: LiveFormula[] = [];
    if (after.all > 0) {
      const f = frequency(after.hits, after.all);
      out.push({
        result: { label: 'częstość zaraz po serii', value: f, text: fmtFixed(f, 3), tag: 'po-serii' },
        expr: [
          { label: 'przycięcia zaraz po serii gładkich', value: after.hits, text: fmtInt(after.hits), tag: 'po-serii-przyciecie' },
          '/',
          { label: 'wszystkie wejścia zaraz po serii gładkich', value: after.all, text: fmtInt(after.all), tag: 'po-serii' },
        ],
      });
    }
    out.push({
      result: { label: 'częstość ogółem', value: frequency(hits, n), text: fmtFixed(frequency(hits, n), 3), tag: 'wszystkie' },
      expr: [
        { label: 'wszystkie przycięcia', value: hits, text: fmtInt(hits), tag: 'przyciecie' },
        '/',
        { label: 'wszystkie wejścia', value: n, text: fmtInt(n), tag: 'wszystkie' },
      ],
    });
    return out;
  },
};

// ───────────────────────────── 2. mała próba ─────────────────────────────

export interface SmallState {
  /** Liczba wejść w jednej próbie. */
  n: number;
  /** Liczba przycięć w każdej próbie. */
  hits: number[];
}

/** Tyle prób (np. dni) losujemy. */
export const SAMPLES = 200;
/** Od tej częstości próba „wygląda jak 50%" — w pułapce chodzi o 2 przycięcia na 4 wejścia. */
const CLAIM_HITS = 2;
const CLAIM_N = 4;
const CLAIM_FREQ = CLAIM_HITS / CLAIM_N;
const AXIS_X: [number, number] = [-9, 9];
const AXIS_Y = -5;
const STACK_TOP = 8.6;

/** Czy próba ma częstość co najmniej CLAIM_FREQ (porównanie na liczbach całkowitych). */
export const looksLikeClaim = (hits: number, n: number): boolean => hits * CLAIM_N >= CLAIM_HITS * n;

const smallDemo: Demo<SmallState> = {
  params: [{ id: 'n', label: 'Liczba wejść w jednej próbie', kind: 'slider', default: CLAIM_N, values: [4, 8, 20, 40, 100, 400], scale: 'log', format: fmtInt }],
  intro: `${fmtInt(SAMPLES)} prób — na przykład ${fmtInt(SAMPLES)} dni. W każdej tyle wejść, ile ustawisz suwakiem, i zawsze ta sama szansa przycięcia: ${fmtPct(CHANCE)}. Każda kulka to częstość policzona z jednej próby.`,
  init(env) {
    const n = typeof env.params.n === 'number' ? env.params.n : CLAIM_N;
    return { n, hits: drawWorlds(env, SAMPLES, n, CHANCE, false, STREAM_SAMPLES).map((w) => countHits(w)) };
  },
  view(s) {
    const x = linearScale([0, 1], AXIS_X);
    // sąsiednie wyniki łączymy w koszyki, gdy możliwych wyników jest więcej niż ok. 50
    const binSize = Math.max(1, Math.round(s.n / 50));
    const binOf = (hits: number): number => Math.floor(hits / binSize);
    const perBin = new Map<number, number>();
    for (const h of s.hits) perBin.set(binOf(h), (perBin.get(binOf(h)) ?? 0) + 1);
    const room = ((AXIS_X[1] - AXIS_X[0]) * binSize) / s.n;
    const d = Math.min(0.32, room * 0.9);
    const cols = Math.max(1, Math.min(6, Math.floor((room * 0.9) / d)));
    const maxRows = Math.max(...[...perBin.values()].map((c) => Math.ceil(c / cols)));
    const rise = Math.min(d, STACK_TOP / maxRows);
    const rank = new Map<number, number>();
    const balls: BlockItem[] = s.hits.map((h, k) => {
      const b = binOf(h);
      const r = rank.get(b) ?? 0;
      rank.set(b, r + 1);
      const center = x(((b + 0.5) * binSize - 0.5) / s.n);
      const claim = looksLikeClaim(h, s.n);
      return {
        key: k,
        pos: [center + ((r % cols) - (cols - 1) / 2) * d, AXIS_Y + 0.25 + d / 2 + Math.floor(r / cols) * rise, 0],
        size: d * 0.92,
        color: claim ? 'accent' : 'neutral',
        tags: claim ? ['proby', 'mylace'] : ['proby'],
        info: `próba ${fmtInt(k + 1)}: ${fmtInt(h)} z ${fmtInt(s.n)} wejść z przycięciem, częstość ${fmtFixed(h / s.n, 2)}`,
      };
    });
    const top = AXIS_Y + STACK_TOP + 1.1;
    return {
      camera: { ...FLAT, viewHeight: 13.6, position: [0, 0.4, 30], target: [0, 0.4, 0] },
      actors: [
        { kind: 'blocks', id: 'proby', shape: 'sphere', items: balls },
        {
          kind: 'axis',
          id: 'os',
          from: [AXIS_X[0], AXIS_Y, 0],
          to: [AXIS_X[1], AXIS_Y, 0],
          ticks: axisTicks([0, 1], 10, (v) => fmtFixed(v, 1)),
          title: 'częstość przycięć w jednej próbie',
        },
        {
          kind: 'lines',
          id: 'linie',
          series: [
            {
              key: 'szansa',
              points: [
                [x(CHANCE), AXIS_Y, -0.4],
                [x(CHANCE), top, -0.4],
              ],
              color: 'ink',
              width: 1.5,
              dashed: true,
              tags: ['szansa'],
            },
            {
              key: 'prog',
              points: [
                [x(CLAIM_FREQ), AXIS_Y, -0.4],
                [x(CLAIM_FREQ), top, -0.4],
              ],
              color: 'accent',
              width: 1.5,
              tags: ['mylace'],
            },
          ],
        },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            { key: 'szansa', pos: [x(CHANCE), top + 0.1, 0], text: `prawdziwa szansa ${fmtPct(CHANCE)}`, style: 'muted', anchor: 'bottom', tags: ['szansa'] },
            { key: 'prog', pos: [x(CLAIM_FREQ) + 0.1, top - 0.5, 0], text: `częstość ${fmtFixed(CLAIM_FREQ, 2)} lub więcej`, style: 'muted', color: 'accent', anchor: 'left', tags: ['mylace'] },
          ],
        },
      ],
      caption: `${fmtInt(SAMPLES)} prób po ${wejsc(s.n)}. Fioletowe kulki: próby, w których częstość wyszła ${fmtFixed(CLAIM_FREQ, 2)} albo więcej, choć szansa wynosi ${fmtPct(CHANCE)}.`,
    };
  },
  readouts(s): Readout[] {
    const misleading = s.hits.filter((h) => looksLikeClaim(h, s.n)).length;
    const exact = binomialAtLeast(Math.ceil(CLAIM_FREQ * s.n), s.n, CHANCE);
    return [
      { label: `próby z częstością ${fmtFixed(CLAIM_FREQ, 2)} lub większą`, text: `${fmtInt(misleading)} z ${fmtInt(s.hits.length)}`, tag: 'mylace' },
      { label: 'odsetek takich prób w tym losowaniu', text: fmtPct(misleading / s.hits.length, 1), value: misleading / s.hits.length, tag: 'mylace', strong: true },
      { label: 'odsetek takich prób z rachunku, bez losowania', text: exact < 0.0005 ? `mniej niż ${fmtPct(0.0005, 2)}` : fmtPct(exact, 1), tag: 'mylace' },
      { label: 'najmniejsza częstość wśród prób', text: fmtFixed(Math.min(...s.hits) / s.n, 2), value: Math.min(...s.hits) / s.n },
      { label: 'największa częstość wśród prób', text: fmtFixed(Math.max(...s.hits) / s.n, 2), value: Math.max(...s.hits) / s.n },
    ];
  },
  formulas(s): LiveFormula[] {
    const misleading = s.hits.filter((h) => looksLikeClaim(h, s.n)).length;
    return [
      {
        result: { label: 'odsetek mylących prób', value: misleading / s.hits.length, text: fmtPct(misleading / s.hits.length, 1), tag: 'mylace' },
        expr: [
          { label: `próby z częstością ${fmtFixed(CLAIM_FREQ, 2)} lub większą`, value: misleading, text: fmtInt(misleading), tag: 'mylace' },
          '/',
          { label: 'wszystkie próby', value: s.hits.length, text: fmtInt(s.hits.length), tag: 'proby' },
        ],
      },
    ];
  },
};

// ───────────────────────────── 3. przycięcia chodzą seriami ─────────────────────────────

export interface BurstyState {
  bursty: boolean;
  /** Światy z wejściami niezależnymi. */
  independent: Uint8Array[];
  /** Światy, w których przycięcia chodzą seriami (ta sama długofalowa częstość). */
  serial: Uint8Array[];
}

/** Liczba wejść w każdym świecie pokazu. */
export const BURSTY_N = 2000;
/** Tyle miejsc po przecinku, żeby iloraz szerokości lejka dało się sprawdzić z pokazanych liczb. */
const BURSTY_DIGITS = widthDigits(BURSTY_N);
const BURSTY_FRAME: ChartFrame = { x0: -8.4, x1: 8.6, y0: -2.2, y1: 5.6, z: 0, nDomain: [10, BURSTY_N], fDomain: [0, 0.7] };
const BURSTY_POINTS = chartPoints(BURSTY_FRAME.nDomain[0], BURSTY_N, [], 0, 45);
/** Pasek pod wykresem: tyle pierwszych wejść świata 1, w dwóch rzędach (serie przycięć muszą się w nim zmieścić). */
const STRIP = 120;
const STRIP_ROW = 60;

/** Najniższa albo najwyższa częstość wśród światów w kolejnych punktach wykresu. */
function envelope(worlds: Uint8Array[], pick: 'min' | 'max'): Vec3[] {
  return BURSTY_POINTS.map((n) => {
    let best = pick === 'min' ? Infinity : -Infinity;
    for (const w of worlds) {
      const f = frequencyAt(w, n);
      best = pick === 'min' ? Math.min(best, f) : Math.max(best, f);
    }
    return chartPos(BURSTY_FRAME, n, best, 0.02);
  });
}

const burstyDemo: Demo<BurstyState> = {
  params: [
    {
      id: 'bursty',
      label: 'Przycięcia chodzą seriami',
      kind: 'toggle',
      default: false,
      help: `Po przycięciu następne przycięcie ma szansę ${fmtPct(tunnelTruth(tunnelConfig(CHANCE, true)).chanceAfterStutter)}, po gładkim wejściu — ${fmtPct(tunnelTruth(tunnelConfig(CHANCE, true)).chanceAfterSmooth)}. Na długim dystansie przycięć jest dalej ${fmtPct(CHANCE)}.`,
    },
  ],
  intro: `${swiatow(WORLDS)} po ${wejsc(BURSTY_N)}. Przełącznik zmienia tylko to, czy wynik wejścia zależy od poprzedniego. Długofalowa częstość przycięć zostaje ta sama.`,
  init(env) {
    return {
      bursty: env.params.bursty === true,
      independent: drawWorlds(env, WORLDS, BURSTY_N, CHANCE, false, STREAM_BURSTY),
      serial: drawWorlds(env, WORLDS, BURSTY_N, CHANCE, true, STREAM_BURSTY + 500),
    };
  },
  view(s) {
    const active = s.bursty ? s.serial : s.independent;
    const other = s.bursty ? s.independent : s.serial;
    const series: LineSeries[] = [
      { key: 'inne-min', points: envelope(other, 'min'), color: 'neutral', width: 1.5, dashed: true, tags: ['drugi'] },
      { key: 'inne-max', points: envelope(other, 'max'), color: 'neutral', width: 1.5, dashed: true, tags: ['drugi'] },
    ];
    active.forEach((w, k) => {
      if (k > 0) series.push({ key: `swiat-${k}`, points: runningLine(BURSTY_FRAME, w, BURSTY_N, BURSTY_POINTS), color: 'orange', width: 1.5, opacity: 0.5, tags: ['swiaty'] });
    });
    const sp = spreadAt(active, BURSTY_N);
    const top = chartPos(BURSTY_FRAME, BURSTY_N, sp.max, 0.08);
    series.push({ key: 'lejek', points: [chartPos(BURSTY_FRAME, BURSTY_N, sp.min, 0.08), top], color: 'accent', width: 4, tags: ['lejek'] });
    series.push({ key: 'swiat-0', points: runningLine(BURSTY_FRAME, active[0], BURSTY_N, BURSTY_POINTS), color: 'orange', width: 3, tags: ['swiaty', 'swiat-1'] });
    // pasek zaczyna się tuż przed pierwszym przycięciem świata 1 — inaczej przy seriach bywa cały niebieski
    const firstHit = active[0].indexOf(1);
    const stripStart = firstHit < 0 ? 0 : Math.max(0, Math.min(firstHit - 6, BURSTY_N - STRIP));
    const strip: BlockItem[] = [];
    for (let k = 0; k < STRIP; k++) {
      const i = stripStart + k;
      const isHit = active[0][i] === 1;
      strip.push({
        key: `w${k}`,
        pos: [BURSTY_FRAME.x0 + 0.1 + (k % STRIP_ROW) * 0.285, -5.05 - Math.floor(k / STRIP_ROW) * 0.5, 0],
        size: 0.26,
        color: isHit ? 'orange' : 'blue',
        tags: ['swiat-1'],
        info: `świat 1, wejście ${fmtInt(i + 1)}: ${isHit ? 'przycięcie' : 'gładko'}`,
      });
    }
    return {
      // trochę szerszy kadr: tytuł osi pionowej z lewej i podpis „szansa” z prawej nie dotykają krawędzi sceny
      camera: { ...FLAT, viewWidth: 23.2 },
      actors: [
        ...chartActors(
          BURSTY_FRAME,
          {
            series,
            labels: [
              { key: 'lejek', pos: [top[0], top[1] + 0.25, top[2]], text: `lejek: ${fmtFixed(sp.width, BURSTY_DIGITS)}`, style: 'value', color: 'accent', anchor: 'bottom', tags: ['lejek'] },
              { key: 'pasek', pos: [BURSTY_FRAME.x0, -4.5, 0], text: `świat 1 (gruba linia): wejścia od ${fmtInt(stripStart + 1)} do ${fmtInt(stripStart + STRIP)}, po kolei w dwóch rzędach`, style: 'muted', anchor: 'left', tags: ['swiat-1'] },
            ],
            dots: strip,
          },
          { chance: CHANCE },
        ),
      ],
      caption: `${s.bursty ? 'Przycięcia chodzą seriami' : 'Wejścia niezależne'}. Szare przerywane linie: brzegi lejka w drugim wariancie — ${s.bursty ? 'bez serii' : 'z seriami'}.`,
    };
  },
  readouts(s): Readout[] {
    const ind = spreadAt(s.independent, BURSTY_N);
    const ser = spreadAt(s.serial, BURSTY_N);
    const now = s.bursty ? ser : ind;
    return [
      { label: `średnia częstość z ${fmtInt(WORLDS)} światów (teraz)`, text: fmtFixed(now.mean, 3), value: now.mean, tag: 'swiaty' },
      { label: `szerokość lejka po ${wejscLoc(BURSTY_N)} (teraz)`, text: fmtFixed(now.width, BURSTY_DIGITS), value: now.width, tag: 'lejek', strong: true },
      { label: 'średnia częstość: bez serii / z seriami', text: `${fmtFixed(ind.mean, 3)} / ${fmtFixed(ser.mean, 3)}` },
      { label: 'szerokość lejka: bez serii / z seriami', text: `${fmtFixed(ind.width, BURSTY_DIGITS)} / ${fmtFixed(ser.width, BURSTY_DIGITS)}` },
    ];
  },
  formulas(s): LiveFormula[] {
    const ind = spreadAt(s.independent, BURSTY_N);
    const ser = spreadAt(s.serial, BURSTY_N);
    return [
      {
        result: { label: 'ile razy szerszy lejek z seriami', value: ser.width / ind.width, text: fmtNum(ser.width / ind.width, 1) },
        expr: [
          { label: 'szerokość lejka z seriami', value: ser.width, text: fmtFixed(ser.width, BURSTY_DIGITS), tag: s.bursty ? 'lejek' : 'drugi' },
          '/',
          { label: 'szerokość lejka bez serii', value: ind.width, text: fmtFixed(ind.width, BURSTY_DIGITS), tag: s.bursty ? 'drugi' : 'lejek' },
        ],
        note: 'Oba warianty są policzone zawsze — przełącznik zmienia tylko to, który widać w kolorze.',
      },
    ];
  },
};

// ───────────────────────────── lista pułapek ─────────────────────────────

const ATLEAST = binomialAtLeast(CLAIM_HITS, CLAIM_N, CHANCE);
const BURST = tunnelTruth(tunnelConfig(CHANCE, true));

export const traps: Trap[] = [
  {
    id: 'zludzenie-gracza',
    title: 'Złudzenie gracza',
    claim: `„${fmtInt(GAMBLER_RUN)} wejść z rzędu przeszło gładko. Przycięcie już się należy — następne wejście ma na nie większą szansę niż ${fmtPct(CHANCE)}.”`,
    body: `Tunel nie pamięta poprzednich wejść. Jeśli wejścia są [[niezależność|niezależne]] (independent), szansa przycięcia przy następnym wejściu wynosi dalej ${fmtPct(CHANCE)} — po ${gladkich(GAMBLER_RUN)}, po ${gladkich(2 * GAMBLER_RUN)}, po samych przycięciach też.\n\nSkąd złudzenie? Z błędnego czytania prawa wielkich liczb. Częstość zbliża się do ${fmtFixed(CHANCE, 2)} nie dlatego, że los „oddaje” zaległe przycięcia. Zbliża się, bo stara seria tonie w rosnącej liczbie nowych wejść: ${gladkich(GAMBLER_RUN)} to dużo na tle ${fmtInt(2 * GAMBLER_RUN)} wejść i prawie nic na tle ${fmtInt(LONG_RUN)}.\n\nTen błąd ma nazwę: [[złudzenie gracza]] (gambler's fallacy).`,
    watch: 'W górnym pasku lampka świeci nad każdym wejściem, które następuje zaraz po serii gładkich. Porównaj dwa paski na dole: udział przycięć wśród wybranych wejść i wśród wszystkich. Potem przesuń suwak. Różnica między częstościami skacze raz w górę, raz w dół i mieści się w tym, co daje sam przypadek (odczyt „typowy rozrzut”) — nie rośnie razem z długością serii. Przy dłuższej serii wybranych wejść jest mniej, więc rozrzut jest większy. Sprawdź kilka razy „Nowym ziarnem”.',
    demo: gamblerDemo,
    fix: { lessonId: '2.4', text: 'niezależność: kiedy wcześniejszy wynik niczego nie zmienia, a kiedy zmienia' },
  },
  {
    id: 'mala-proba',
    title: 'Mała próba',
    claim: `„Wczoraj ${fmtInt(CLAIM_HITS)} z ${fmtInt(CLAIM_N)} wejść miały przycięcie. Czyli szansa przycięcia to teraz ${fmtPct(CLAIM_FREQ)}.”`,
    body: `${fmtInt(CLAIM_HITS)} / ${fmtInt(CLAIM_N)} = ${fmtFixed(CLAIM_FREQ, 2)} to poprawnie policzona częstość — ale z ${fmtInt(CLAIM_N)} wejść. Częstość z tak małej [[próba|próby]] (sample) skacze tak mocno, że prawie nic nie mówi o szansie.\n\nPrzy niezmienionej szansie ${fmtPct(CHANCE)} co najmniej ${przyciec(CLAIM_HITS)} na ${fmtInt(CLAIM_N)} wejścia wypadają w około ${fmtPct(ATLEAST)} takich czwórek — częściej niż co trzeci raz.\n\nZanim powiesz „szansa się zmieniła”, zapytaj: jak często taki wynik wychodzi, gdy nic się nie zmieniło?`,
    watch: `Fioletowe kulki to próby, w których częstość wyszła ${fmtFixed(CLAIM_FREQ, 2)} albo więcej, choć szansa wynosi ${fmtPct(CHANCE)}. Zwiększaj liczbę wejść w próbie: fioletowe znikają, a kulki zbijają się wokół ${fmtFixed(CHANCE, 2)}.`,
    demo: smallDemo,
    fix: { lessonId: '5.20', text: 'ile wejść trzeba zebrać, żeby częstość była wiarygodna' },
  },
  {
    id: 'serie',
    title: 'Wejścia nie zawsze są niezależne',
    claim: `„Mam ${wejsc(BURSTY_N)}, więc częstość znam dokładnie. Liczy się tylko to, ile wejść zebrałem.”`,
    body: `Wszystko w tej lekcji zakładało, że wejścia są niezależne: wynik jednego nic nie mówi o następnym. W telemetrii często tak nie jest. Przycięcia przychodzą seriami — kilka wejść pod rząd trafia na ten sam przeciążony serwer albo pochodzi z tej samej sesji.\n\nWtedy ${fmtInt(10)} wejść z jednej serii mówi niewiele więcej niż jedno. Długofalowa częstość zostaje ta sama (${fmtPct(CHANCE)}), ale częstość z próby skacze dużo mocniej, niż wynikałoby z liczby wejść. Lejek jest szerszy, a próba warta mniej, niż wygląda.\n\nW pokazie: po przycięciu następne przycięcie ma szansę ${fmtPct(BURST.chanceAfterStutter)}, po gładkim wejściu ${fmtPct(BURST.chanceAfterSmooth)}; seria przycięć trwa średnio ${fmtNum(BURST.meanStutterRun, 1)} wejścia.`,
    watch: 'Włącz przełącznik. W pasku na dole przycięcia zlepiają się w serie. Średnia częstość ze wszystkich światów prawie się nie zmienia, a lejek robi się kilka razy szerszy. Szare przerywane linie pokazują brzegi lejka w drugim wariancie.',
    demo: burstyDemo,
    fix: { lessonId: '5.8', text: 'obserwacje z jednej serii lub sesji są do siebie podobne — ile jest „naprawdę” niezależnych obserwacji' },
  },
];
