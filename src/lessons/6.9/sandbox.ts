/**
 * Lekcja 6.9 — piaskownica: trzy rodzaje danych (próbki w sesjach, użytkownicy z wieloma sesjami, szereg minut),
 * jednostka losowania bootstrapu i odczyty: odchylenie z bootstrapu, prawdziwe odchylenie (rachunek i symulacja),
 * iloraz, efekt schematu, efektywna liczebność, pokrycie ze „100 prób z prawdy”.
 */
import { fmtFixed, fmtInt, fmtPct, krotnie } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { bootstrapInterval } from '../../stats/estimate';
import type { Rng } from '../../stats/rng';
import {
  LEVEL_VAR,
  MINUTES,
  NOISE_VAR,
  SERIES_LEVEL,
  TRIES,
  TRUE_MEAN,
  drawSand,
  firstBlockStarts,
  hitsOf,
  sandBoot,
  sandTruth,
  sandTruthMeans,
  sdOf,
  sessionMeans,
  shown,
  unitFor,
  usersOf,
  SESSIONS_PER_USER,
  type DataKind,
  type Interval,
  type SandData,
  type Unit,
} from './model';
import { blokow, razy, columns, compose, histPair, minut, ms, prob, seriesParts, sesji, zLosowan } from './scene';

const STREAM_SAND = 51;
const STREAM_SAND_BOOT = 52;
const STREAM_SAND_TRUTH = 53;
const STREAM_SAND_COVER = 54;
/** Losowań od razu po zmianie suwaka, po akcji „bootstrap” i w każdej próbie pokazu „100 prób”. */
const SAND_B0 = 500;
const SAND_B = 10_000;
/** Losowań w jednej porcji akcji „bootstrap” (porcje losują ten sam ciąg co jedno duże wywołanie). */
const CHUNK = 250;
const COVER_B = 200;
const TRUTH_SIM = 400;
/** Najwięcej kropek na scenie. */
const MAX_DOTS = 1500;

const G_VALUES = [5, 10, 20, 30, 50, 100];
const M_VALUES = [1, 2, 5, 10, 20, 50, 100, 200];
const L_VALUES = [1, 2, 5, 10, 15, 30, 60, 120];

export interface SandState {
  kind: DataKind;
  g: number;
  m: number;
  share: number;
  phi: number;
  block: number;
  unit: Unit;
  data: SandData;
  boot: Float64Array;
  lo: number;
  hi: number;
  truthMeans: Float64Array;
  starts: Uint16Array | null;
  cover: Interval[];
}

const UNIT_TEXT: Record<Unit, string> = { wiersz: 'po wierszach', sesja: 'po sesjach', uzytkownik: 'po użytkownikach', blok: 'po blokach' };
const pick = (v: unknown, list: readonly number[], fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);
const num = (v: unknown, lo: number, hi: number, fallback: number): number => (typeof v === 'number' && v >= lo && v <= hi ? v : fallback);
const truthOf = (kind: DataKind): number => (kind === 'minuty' ? SERIES_LEVEL : TRUE_MEAN);
/** Szary tylko dla metody odradzanej (bootstrap po wierszach), pomarańczowy dla jednostek pasujących do danych. */
export const bootColor = (u: Unit): 'neutral' | 'orange' => (u === 'wiersz' ? 'neutral' : 'orange');
const bootColorText = (u: Unit): string => (u === 'wiersz' ? 'szary — po wierszach, metoda odradzana' : 'pomarańczowy');
const TRUTH_OPACITY = 0.4;
/** Domyślny udział wariancji między sesjami w piaskownicy i udział z kroków (wariancja poziomów / całkowita). */
const SAND_SHARE0 = 0.5;
const STEP_SHARE = LEVEL_VAR / (LEVEL_VAR + NOISE_VAR);

const cache = new Map<string, SandState>();

function settings(p: Record<string, unknown>): Omit<SandState, 'data' | 'boot' | 'lo' | 'hi' | 'truthMeans' | 'starts' | 'cover'> {
  const kind: DataKind = p.kind === 'uzytkownicy' || p.kind === 'minuty' ? p.kind : 'sesje';
  const unitRaw: Unit = p.unit === 'sesja' || p.unit === 'uzytkownik' || p.unit === 'blok' ? p.unit : 'wiersz';
  return {
    kind,
    g: pick(p.g, G_VALUES, 20),
    m: pick(p.m, M_VALUES, 50),
    share: shown(num(p.share, 0, 0.9, SAND_SHARE0), 2),
    phi: shown(num(p.phi, 0, 0.95, 0.8), 2),
    block: pick(p.block, L_VALUES, 30),
    unit: unitFor(kind, unitRaw),
  };
}

/** Wyniki b losowań bootstrapu bieżących danych w wybranej jednostce. */
function bootOf(s: Pick<SandState, 'data' | 'unit' | 'block'>, rngB: Rng, b: number): Float64Array {
  return sandBoot(s.data, s.unit, s.block, rngB, b).distribution;
}

export const sandbox: Demo<SandState> = {
  params: [
    {
      id: 'kind',
      label: 'Dane',
      kind: 'choice',
      default: 'sesje',
      options: [
        { value: 'sesje', label: 'próbki w sesjach' },
        { value: 'uzytkownicy', label: `użytkownicy po ${sesji(SESSIONS_PER_USER)}` },
        { value: 'minuty', label: `szereg ${minut(MINUTES)}` },
      ],
    },
    {
      id: 'unit',
      label: 'Co losuje bootstrap',
      kind: 'choice',
      default: 'wiersz',
      options: (['wiersz', 'sesja', 'uzytkownik', 'blok'] as Unit[]).map((u) => ({ value: u, label: { wiersz: 'wiersze (minuty)', sesja: 'sesje', uzytkownik: 'użytkowników', blok: 'bloki czasu' }[u] })),
      help: 'Jednostka niepasująca do danych zamienia się na najbliższą sensowną (np. sesje w szeregu minut — na bloki).',
    },
    { id: 'g', label: 'Liczba sesji', kind: 'slider', default: 20, values: G_VALUES, format: (v) => fmtInt(v) },
    { id: 'm', label: 'Próbek na sesję', kind: 'slider', default: 50, values: M_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    { id: 'share', label: 'Udział wariancji między sesjami', kind: 'slider', default: SAND_SHARE0, min: 0, max: 0.9, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'block', label: 'Długość bloku', kind: 'slider', default: 30, values: L_VALUES, format: (v) => `${fmtInt(v)} min` },
    { id: 'phi', label: 'Pamięć szeregu (podobieństwo sąsiednich minut)', kind: 'slider', default: 0.8, min: 0, max: 0.95, step: 0.05, format: (v) => fmtFixed(v, 2) },
  ],
  intro: `Wybierz dane i jednostkę losowania. Półprzezroczysty histogram u góry to prawda z generatora (średnie z nowych zestawów danych). Bootstrap jest szary, gdy losuje pojedyncze wiersze (metoda odradzana), a pomarańczowy, gdy losuje sesje, użytkowników albo bloki. „Bootstrap” dolosowuje do ${fmtInt(SAND_B)} losowań, „${prob(TRIES)} z prawdy” sprawdza, jak często przedział obejmuje prawdziwą średnią.\n\nPiaskownica losuje nowy zestaw danych; udział wariancji między sesjami jest tu okrągły: ${fmtPct(SAND_SHARE0)} (w krokach ${fmtPct(STEP_SHARE, 1)}), więc liczby trochę różnią się od kroków.`,
  init(env) {
    const set = settings(env.params);
    const key = `${env.seed}|${JSON.stringify(set)}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const data = drawSand(set.kind, set.g, set.m, set.share, set.phi, env.rng(STREAM_SAND));
    const base = { ...set, data };
    const boot = bootOf(base, env.rng(STREAM_SAND_BOOT), SAND_B0);
    const iv = bootstrapInterval(boot, 0);
    const st: SandState = {
      ...base,
      boot,
      lo: iv.lower,
      hi: iv.upper,
      truthMeans: sandTruthMeans(set.kind, set.g, set.m, set.share, set.phi, env.rng(STREAM_SAND_TRUTH), TRUTH_SIM),
      starts: set.kind === 'minuty' ? firstBlockStarts(env.rng(STREAM_SAND_BOOT), set.unit === 'blok' ? Math.min(set.block, MINUTES) : 1) : null,
      cover: [],
    };
    if (cache.size > 40) cache.clear();
    cache.set(key, st);
    return st;
  },
  actions: [
    {
      id: 'bootstrap',
      label: `bootstrap (${fmtInt(SAND_B)} losowań)`,
      *run(s, env) {
        const r = env.rng(STREAM_SAND_BOOT);
        const parts: Float64Array[] = [];
        let all = new Float64Array(0);
        for (let k = 0; k < SAND_B / CHUNK; k++) {
          parts.push(bootOf(s, r, CHUNK));
          all = new Float64Array(parts.length * CHUNK);
          parts.forEach((p, i) => all.set(p, i * CHUNK));
          const iv = bootstrapInterval(all, 0);
          const next = { ...s, boot: all, lo: iv.lower, hi: iv.upper };
          if (k < SAND_B / CHUNK - 1) yield next;
          else return next;
        }
        return s;
      },
      progress: (s) => s.boot.length / SAND_B,
    },
    {
      id: 'sto',
      label: `${prob(TRIES)} z prawdy`,
      *run(s, env) {
        const parent = env.rng(STREAM_SAND_COVER);
        const truth = truthOf(s.kind);
        let cover: Interval[] = [];
        for (let k = 0; k < TRIES; k++) {
          const r = parent.fork();
          const d = drawSand(s.kind, s.g, s.m, s.share, s.phi, r);
          const res = sandBoot(d, s.unit, s.block, r, COVER_B);
          cover = [...cover, { lo: res.lower, hi: res.upper, hit: res.lower <= truth && truth <= res.upper }];
          if (k < TRIES - 1) yield { ...s, cover };
        }
        return { ...s, cover };
      },
      progress: (s) => s.cover.length / TRIES,
    },
  ],
  view(s): SceneSpec {
    const truth = truthOf(s.kind);
    const t = sandTruth(s.kind, s.g, s.m, s.share, s.phi);
    const spread = Math.max(t.se, sdOf(s.boot), sdOf(s.truthMeans));
    const half = Math.max(0.2, Math.ceil(spread * 4.5 * 10) / 10);
    const domain: [number, number] = [shown(truth - half, 1), shown(truth + half, 1)];
    const hp = histPair({
      domain,
      bin: (2 * half) / 60,
      grey: { values: s.truthMeans, count: s.truthMeans.length, title: `prawda: średnie z ${fmtInt(TRUTH_SIM)} nowych zestawów`, color: 'neutral', tag: 'prawda', opacity: TRUTH_OPACITY },
      orange: { values: s.boot, count: s.boot.length, title: `bootstrap ${UNIT_TEXT[s.unit]}: ${zLosowan(s.boot.length)}`, iv: { lo: s.lo, hi: s.hi }, color: bootColor(s.unit), tag: 'bootstrap' },
      truth: { value: truth, text: `prawdziwa średnia ${ms(truth)}` },
      axisTitle: 'średnia (ms)',
      digits: 2,
    });
    const caption =
      s.cover.length > 0
        ? `Pokaz: ${prob(s.cover.length)} z prawdy, przedział objął prawdę ${razy(hitsOf(s.cover))}. U góry półprzezroczysta prawda, pod nią bootstrap (${bootColorText(s.unit)}).`
        : `U góry półprzezroczysty histogram: średnie z nowych zestawów danych z generatora (prawda). Pod nim wyniki bootstrapu z jednego zestawu (${bootColorText(s.unit)}).`;
    if (s.kind === 'minuty') {
      const L = s.unit === 'blok' ? Math.min(s.block, MINUTES) : 1;
      const sp = seriesParts({ series: s.data.values, L, starts: s.starts!, title: 'średni czas klatki, minuta po minucie', midTitle: `pierwsze losowanie: ${blokow(s.starts!.length)} po ${fmtInt(L)} min` });
      return compose({ tlo: sp.tlo, histTlo: hp.histTlo, szary: hp.szary, pom: hp.pom, osPion: sp.osPion, osGora: sp.osGora, osDol: hp.osDol, lines: [...(sp.lines ?? []), ...(hp.lines ?? [])], labels: [...(sp.labels ?? []), ...(hp.labels ?? [])], caption });
    }
    const per = Math.max(1, Math.min(s.m, Math.floor(MAX_DOTS / s.g)));
    const col = columns({
      values: s.data.values,
      g: s.g,
      means: sessionMeans(s.data.values, s.g),
      perSession: per,
      userOf: s.kind === 'uzytkownicy' ? (k) => s.data.user[k * s.m] : null,
    });
    return compose({
      tlo: col.tlo,
      kropki: col.kropki,
      histTlo: hp.histTlo,
      szary: hp.szary,
      pom: hp.pom,
      osPion: col.osPion,
      osGora: col.osGora,
      osDol: hp.osDol,
      lines: [...col.lines, ...(hp.lines ?? [])],
      labels: [...col.labels, ...(hp.labels ?? [])],
      caption,
    });
  },
  formulas(s): LiveFormula[] {
    if (s.kind !== 'sesje') return [];
    const deff = 1 + (s.m - 1) * s.share;
    const n = s.g * s.m;
    return [
      {
        result: { label: 'efekt schematu', value: deff, text: fmtFixed(deff, 2) },
        expr: [{ label: 'jeden', value: 1, text: '1' }, '+', '(', { label: 'próbki w sesji', value: s.m, text: fmtInt(s.m) }, '−', { label: 'jedna', value: 1, text: '1' }, ')', '×', { label: 'korelacja wewnątrzgrupowa', value: s.share, text: fmtFixed(s.share, 2) }],
      },
      {
        result: { label: 'efektywna liczebność', value: n / deff, text: fmtFixed(n / deff, 1) },
        expr: [{ label: 'liczba wierszy', value: n, text: fmtInt(n) }, '/', { label: 'efekt schematu', value: deff, text: fmtFixed(deff, 2) }],
      },
    ];
  },
  readouts(s): Readout[] {
    const t = sandTruth(s.kind, s.g, s.m, s.share, s.phi);
    const b = sdOf(s.boot);
    const sim = sdOf(s.truthMeans);
    const out: Readout[] = [
      { label: `odchylenie z bootstrapu ${UNIT_TEXT[s.unit]} (ms)`, text: fmtFixed(b, 3), value: b, tag: 'bootstrap', strong: true },
      { label: 'prawdziwe odchylenie średniej, rachunek (ms)', text: fmtFixed(t.se, 3), value: t.se, tag: 'prawda' },
      { label: `prawdziwe odchylenie średniej, symulacja ${fmtInt(TRUTH_SIM)} zestawów (ms)`, text: fmtFixed(sim, 3), value: sim, tag: 'prawda' },
      { label: 'prawda / bootstrap', text: b > 0 ? krotnie(t.se / b, 2) : '—' },
      { label: 'efekt schematu (wariancja średniej / wariancja przy niezależnych wierszach)', text: fmtFixed(t.deff, 2), value: t.deff },
      { label: 'efektywna liczebność', text: fmtFixed(t.neff, 1), value: t.neff },
    ];
    if (s.kind === 'uzytkownicy') out.push({ label: 'liczba użytkowników', text: fmtInt(usersOf(s.g)), value: usersOf(s.g) });
    if (s.cover.length > 0) out.push({ label: 'przedziały, które objęły prawdę', text: `${fmtInt(hitsOf(s.cover))} z ${fmtInt(s.cover.length)}`, tag: 'trafienie' });
    return out;
  },
};

