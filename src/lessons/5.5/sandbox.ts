/**
 * Lekcja 5.5 — piaskownica: liczba sesji dnia (skala log), szansa, klucz decyzji (losowo w kliencie / skrót sesji /
 * skrót użytkownika), sól, numer dnia i liczba symulowanych dni.
 *
 * Użytkownicy: ten sam rozkład sesji na użytkownika co w krokach, przeskalowany do liczby sesji
 * (przy 1 000 sesjach: 80 × 1, 50 × 3, 40 × 6, 20 × 12, 10 × 29).
 * Dzień: w kliencie każdy dzień losuje nowe liczby (kolejny potomek strumienia), przy skrócie sesji każdy dzień ma
 * nowe identyfikatory sesji, przy skrócie użytkownika identyfikatory są te same — więc i próba ta sama.
 * Akcja liczy porcjami rozkład liczby sesji w próbie przez wybraną liczbę dni (skrót z nową solą = nowe losowanie).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { axisTicks, linearScale } from '../../engine/scales';
import type { ActorSpec, Demo, Env, LabelItem, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  LEVEL,
  N_SESSIONS,
  RATE,
  SALT,
  SESSION_ID0,
  STREAM_SANDBOX,
  STREAM_DAY,
  USER_GROUPS,
  clientNumbers,
  expected,
  hashNumbers,
  sdCount,
  sdUsers,
  shown,
  simBand,
  simulateDays,
  simulateUserDays,
  userSizes,
  type UserGroup,
} from './model';
import { CAM_MAIN, dni, flatHist, label, sesji, uzytk } from './scene';

const N_VALUES = [1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000];
const P_VALUES = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];
const DAYS_VALUES = [100, 200, 500, 1000, 2000, 5000];
const SALT_RANGE = { min: SALT - 10, max: SALT + 10 };
const DAY_MAX = 7;
const CHUNK = 250;

export type Key = 'klient' | 'sesja' | 'uzytkownik';

export interface SandboxState {
  N: number;
  p: number;
  key: Key;
  salt: number;
  day: number;
  groups: UserGroup[];
  /** Liczba sesji w próbie w wybranym dniu. */
  count: number;
  /** Użytkownicy z co najmniej jedną sesją w próbie: w wybranym dniu i wspólni z dniem 1. */
  users: number;
  common: number;
  daysAsked: number;
  sims: Int32Array;
  done: number;
}

const pick = (v: unknown, list: readonly number[], fallback: number): number => (typeof v === 'number' && list.includes(v) ? v : fallback);
const pctFmt = (v: number): string => fmtPct(v, v < 0.01 ? 1 : 0);

/** Grupy przeskalowane do N sesji. */
export const scaledGroups = (N: number): UserGroup[] => USER_GROUPS.map((g) => ({ users: Math.round((g.users * N) / N_SESSIONS), sessions: g.sessions }));

/** Liczby 0–1 sesji w danym dniu (numer od 1). */
function sessionNumbers(env: Env, N: number, key: Key, salt: number, day: number): Float64Array {
  if (key === 'sesja') return hashNumbers(N, salt, SESSION_ID0 + (day - 1) * N);
  // dzień 1 „losowo w kliencie” = ta sama funkcja i strumień co krok 1 (przy domyślnej liczbie sesji te same liczby)
  if (day === 1) return clientNumbers(N, env.rng(STREAM_DAY));
  const parent = env.rng(STREAM_SANDBOX);
  let r = parent.fork();
  for (let d = 1; d < day; d++) r = parent.fork();
  return clientNumbers(N, r);
}

/** Który użytkownik ma sesję w próbie (1/0) i ile sesji weszło. */
function dayDecision(env: Env, N: number, p: number, key: Key, salt: number, day: number, sizes: Uint8Array): { inUser: Uint8Array; count: number } {
  const inUser = new Uint8Array(sizes.length);
  let count = 0;
  if (key === 'uzytkownik') {
    const h = hashNumbers(sizes.length, salt);
    for (let u = 0; u < sizes.length; u++)
      if (h[u] < p) {
        inUser[u] = 1;
        count += sizes[u];
      }
    return { inUser, count };
  }
  const v = sessionNumbers(env, N, key, salt, day);
  let i = 0;
  for (let u = 0; u < sizes.length; u++)
    for (let j = 0; j < sizes[u]; j++, i++)
      if (v[i] < p) {
        inUser[u] = 1;
        count++;
      }
  return { inUser, count };
}

function init(env: Env): SandboxState {
  const N = pick(env.params.N, N_VALUES, N_SESSIONS);
  const p = pick(env.params.p, P_VALUES, RATE);
  const key: Key = env.params.key === 'sesja' || env.params.key === 'uzytkownik' ? env.params.key : 'klient';
  const salt = typeof env.params.salt === 'number' ? Math.round(env.params.salt) : SALT;
  const day = typeof env.params.day === 'number' ? Math.min(DAY_MAX, Math.max(1, Math.round(env.params.day))) : 1;
  const daysAsked = pick(env.params.days, DAYS_VALUES, 1000);
  const groups = scaledGroups(N);
  const sizes = userSizes(groups);
  const today = dayDecision(env, N, p, key, salt, day, sizes);
  const first = day === 1 ? today : dayDecision(env, N, p, key, salt, 1, sizes);
  let users = 0;
  let common = 0;
  for (let u = 0; u < sizes.length; u++) {
    users += today.inUser[u];
    common += today.inUser[u] & first.inUser[u];
  }
  return { N, p, key, salt, day, groups, count: today.count, users, common, daysAsked, sims: new Int32Array(daysAsked), done: 0 };
}

/** Rozrzut ze wzoru dla bieżącego klucza (pokazany z jednym miejscem). */
const sdOf = (s: SandboxState): number => shown(s.key === 'uzytkownik' ? sdUsers(s.groups, s.p) : sdCount(s.N, s.p), 1);
const expOf = (s: SandboxState): number => shown(expected(s.N, s.p), 1);

function view(s: SandboxState): SceneSpec {
  const e = expOf(s);
  const sd = Math.max(0.5, sdOf(s));
  const lo = Math.max(0, Math.floor(e - 5 * sd));
  const hi = Math.ceil(e + 5 * sd);
  const domain: [number, number] = [lo, Math.max(lo + 10, hi)];
  const X0 = -10.4;
  const X1 = 10.4;
  const base = -6.8;
  const H = 11;
  const x = linearScale(domain, [X0, X1]);
  const clampX = (v: number): number => x(Math.min(domain[1], Math.max(domain[0], v)));
  const bins = Math.min(60, Math.max(10, domain[1] - domain[0]));
  const hist = flatHist('h', s.sims.subarray(0, s.done), domain, bins, { x0: X0, x1: X1, y0: base, height: H }, 'orange', undefined, 'dni');
  const b0 = clampX(e - 2 * sd);
  const b1 = clampX(e + 2 * sd);
  const lines = [
    { key: 'oczekiwana', points: [[x(e), base, 0.3], [x(e), base + H + 0.5, 0.3]] as Array<[number, number, number]>, color: 'ink' as const, width: 2, dashed: true, tags: ['oczekiwana'] },
    { key: 'dzien', points: [[clampX(s.count), base, 0.35], [clampX(s.count), base + H * 0.75, 0.35]] as Array<[number, number, number]>, color: 'orange' as const, width: 3, tags: ['dzien'] },
  ];
  const labels: LabelItem[] = [
    label('tytul', [X0, 9.9, 0], `${sesji(s.N)}, szansa ${pctFmt(s.p)}, ${s.key === 'klient' ? 'losowo w kliencie' : s.key === 'sesja' ? 'skrót sesji' : 'skrót użytkownika'}`, { style: 'title', anchor: 'left', keepLit: true }),
    label('dzien', [clampX(s.count) + (s.count < e ? -0.15 : 0.15), base + H * 0.75 + 0.35, 0], `dzień ${fmtInt(s.day)}: ${fmtInt(s.count)}`, { anchor: s.count < e ? 'right' : 'left', color: 'orange', tags: ['dzien'] }),
    label('legenda', [X1, -9.9, 0], `pas: zasięg błędu (19 z 20), czyli oczekiwana ± 2 typowe rozrzuty`, { style: 'muted', anchor: 'right', tags: ['pas'] }),
  ];
  const actors: ActorSpec[] = [
    { kind: 'plane', id: 'pas', center: [(b0 + b1) / 2, base + H / 2, -0.2], size: [Math.max(0.01, b1 - b0), H + 0.4], normal: 'z', color: 'accent', opacity: 0.18, tags: ['pas'] },
    { kind: 'blocks', id: 'histogram', shape: 'box', items: hist },
    { kind: 'axis', id: 'os', from: [X0, base - 0.05, 0], to: [X1, base - 0.05, 0], ticks: axisTicks(domain, 7, (v) => fmtInt(v)), title: 'liczba sesji w próbie jednego dnia' },
    { kind: 'lines', id: 'kreski', series: lines },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  const caption = s.done === 0 ? `Kliknij „Policz dni”, żeby zobaczyć rozkład z ${dni(s.daysAsked)}. Pomarańczowa kreska: wynik wybranego dnia.` : `Histogram liczby sesji w próbie z ${dni(s.done)}. Pomarańczowa kreska: wynik dnia ${fmtInt(s.day)}.`;
  return { camera: CAM_MAIN, actors, caption };
}

function formulas(s: SandboxState): LiveFormula[] {
  const e = expOf(s);
  const sd = sdOf(s);
  const pTerm = { label: 'szansa', value: s.p, text: fmtNum(s.p, 3) };
  const qTerm = { label: '(1 − szansa)', value: 1 - s.p, text: fmtNum(1 - s.p, 3) };
  const out: LiveFormula[] = [
    { result: { label: 'oczekiwana liczebność', value: e, text: fmtNum(e, 1), tag: 'oczekiwana' }, expr: [{ label: 'liczba sesji', value: s.N, text: fmtInt(s.N) }, '×', pTerm] },
  ];
  if (s.key === 'uzytkownik') {
    const ss = s.groups.reduce((a, g) => a + g.users * g.sessions * g.sessions, 0);
    out.push({ result: { label: 'rozrzut (całe kolumny użytkowników)', value: sd, text: fmtFixed(sd, 1), tag: 'pas' }, expr: ['pierwiastek z (', pTerm, '×', qTerm, '×', { label: 'suma kwadratów liczby sesji użytkowników', value: ss, text: fmtInt(ss) }, ')'] });
  } else {
    out.push({ result: { label: 'rozrzut liczebności', value: sd, text: fmtFixed(sd, 1), tag: 'pas' }, expr: ['pierwiastek z (', { label: 'liczba sesji', value: s.N, text: fmtInt(s.N) }, '×', pTerm, '×', qTerm, ')'] });
  }
  if (sd > 0) {
    const d = shown((s.count - e) / sd, 2);
    out.push({
      result: { label: 'odległość wyniku dnia w rozrzutach', value: d, text: fmtNum(d, 2), tag: 'dzien' },
      expr: ['(', { label: 'wynik dnia', value: s.count, text: fmtInt(s.count), tag: 'dzien' }, '−', { label: 'oczekiwana', value: e, text: fmtNum(e, 1) }, ')', '/', { label: 'rozrzut', value: sd, text: fmtFixed(sd, 1) }],
    });
  }
  return out;
}

function readouts(s: SandboxState): Readout[] {
  const e = expOf(s);
  const sd = sdOf(s);
  const out: Readout[] = [
    { label: 'oczekiwana liczebność', text: fmtNum(e, 1), value: e, tag: 'oczekiwana' },
    { label: 'typowy rozrzut ze wzoru', text: fmtFixed(sd, 1), value: sd, tag: 'pas' },
    { label: 'zasięg błędu (19 z 20): oczekiwana ± 2 typowe rozrzuty', text: `${fmtFixed(Math.max(0, e - 2 * sd), 1)}–${fmtFixed(e + 2 * sd, 1)}`, tag: 'pas' },
    { label: `wynik dnia ${fmtInt(s.day)}`, text: sesji(s.count), value: s.count, tag: 'dzien', strong: true },
    { label: 'użytkownicy z sesją w próbie', text: uzytk(s.users), value: s.users },
  ];
  if (s.day > 1) out.push({ label: 'z nich byli w próbie także w dniu 1', text: `${fmtInt(s.common)} z ${fmtInt(s.users)}`, strong: true });
  if (s.done > 0) {
    const [a, b] = simBand(s.sims.subarray(0, s.done), LEVEL);
    out.push({ label: `pas ${fmtPct(LEVEL)} z symulacji (${dni(s.done)})`, text: `${fmtInt(a)}–${fmtInt(b)}`, strong: true, tag: 'dni' });
  } else out.push({ label: `pas ${fmtPct(LEVEL)} z symulacji`, text: 'jeszcze nie policzony' });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'N', label: 'Liczba sesji dnia', kind: 'slider', default: N_SESSIONS, min: N_VALUES[0], max: N_VALUES[N_VALUES.length - 1], values: N_VALUES, scale: 'log', format: (v) => sesji(v) },
    { id: 'p', label: 'Szansa wejścia do próby', kind: 'slider', default: RATE, min: P_VALUES[0], max: P_VALUES[P_VALUES.length - 1], values: P_VALUES, scale: 'log', format: pctFmt },
    {
      id: 'key',
      label: 'Klucz decyzji',
      kind: 'choice',
      default: 'klient',
      options: [
        { value: 'klient', label: 'losowo w kliencie' },
        { value: 'sesja', label: 'skrót sesji' },
        { value: 'uzytkownik', label: 'skrót użytkownika' },
      ],
    },
    { id: 'salt', label: 'Sól skrótu', help: 'Liczba całkowita. Inna sól = inny zestaw sesji albo użytkowników.', kind: 'slider', default: SALT, min: SALT_RANGE.min, max: SALT_RANGE.max, step: 1, format: (v) => String(Math.round(v)) },
    { id: 'day', label: 'Dzień', help: 'Kolejny dzień: w kliencie nowe liczby, przy skrócie sesji nowe sesje, przy skrócie użytkownika ci sami użytkownicy.', kind: 'slider', default: 1, min: 1, max: DAY_MAX, step: 1, format: (v) => `dzień ${fmtInt(v)}` },
    { id: 'days', label: 'Liczba symulowanych dni', kind: 'slider', default: 1000, min: DAYS_VALUES[0], max: DAYS_VALUES[DAYS_VALUES.length - 1], values: DAYS_VALUES, scale: 'log', format: (v) => dni(v) },
  ],
  init,
  view,
  formulas,
  readouts,
  actions: [
    {
      id: 'dni',
      label: 'Policz dni',
      *run(s, env) {
        const r = env.rng(STREAM_SANDBOX + 1).fork();
        let sims = new Int32Array(s.daysAsked);
        let done = 0;
        while (done < s.daysAsked) {
          const n = Math.min(CHUNK, s.daysAsked - done);
          const part = s.key === 'uzytkownik' ? simulateUserDays(n, s.groups, s.p, r) : simulateDays(n, s.N, s.p, r);
          sims = sims.slice();
          sims.set(part, done);
          done += n;
          if (done < s.daysAsked) yield { ...s, sims, done };
        }
        return { ...s, sims, done };
      },
      progress: (s) => s.done / s.daysAsked,
    },
  ],
  intro: `Sprawdź: przy skrócie użytkownika zmień dzień — ci sami użytkownicy zostają w próbie; zmień sól — wchodzą inni. Porównaj szerokość histogramu dla klucza „sesja” i „użytkownik” przy ${fmtPct(RATE)}.`,
};
