/**
 * Lekcja 12.11 — jakość danych. Jeden dzień Stacji (prawda) i usterki dopisane generatorami z world/selection.ts.
 * Raport liczy sześć kafelków przy dowolnym zestawie sprawdzeń (włączonych naprawach).
 */
import type { Env } from '../../engine/types';
import { mean } from '../../stats/describe';
import {
  type PerHardware, HOURLY_RHYTHM, addBotsAndTesters, drawCategories, drawSessionDurations, generateSessions, injectDuplicates,
  mixClientVersions, normalizeShares, skewClocks, srmChiSquare,
} from '../../world';

export const N = 10_000;
export const HW_SHARES: PerHardware = [0.25, 0.45, 0.3];
export const CRASH: PerHardware = [0.27, 0.14, 0.07];
export const FRAME_MS: PerHardware = [25, 20, 16];
export const FRAME_SD = 2;
export const DUR_MEDIAN = 12, DUR_SIGMA = 0.9;
export const MAX_EXTRA = 2;
export const BOT_MIN = 60, BOT_HOUR = 3, TESTER_MIN = 2, TESTER_HOURS: [number, number] = [10, 16];
export const SKEW_MAX_H = 3, DRIFT_SD_MIN = 0.5, SKEW_LIMIT_MIN = 5, PLAYERS = 4000;
export const WEEK = 7, PER_DAY = 10_000, TRUE_EFFECT = -2;
export const COMPLETE_8AM = 0.97;
/** Próg wstrzymania testu przy kontroli proporcji próby — jak w lekcji 14.18 (chi-kwadrat > 10,83). */
export const SRM_LEVEL = 0.001;
export const STREAM_DATA = 1;
export const DEFAULT_SEED_12_11 = 49; // przebieg domyślny: średnia z niepustych 19,66 ms, prawda 20,05 ms, udział 1.7 średnio 69,4%
export const HW_NAMES = ['słaby', 'średni', 'mocny'] as const;

export interface Config {
  dupCrash: number; dupOther: number; bots: number; testers: number; skewShare: number;
  miss: PerHardware; adoption: number; tilt: number;
}
export const DEFAULT_CONFIG: Config = {
  dupCrash: 0.2, dupOther: 0.03, bots: 50, testers: 30, skewShare: 0.1, miss: [0.3, 0.08, 0.02], adoption: 0.3, tilt: 0.04,
};

export const CHECKS = ['dedup', 'test', 'server', 'strata', 'version', 'srm'] as const;
export type CheckId = (typeof CHECKS)[number];
export type Fixes = Record<CheckId, boolean>;
export const NO_FIXES: Fixes = { dedup: false, test: false, server: false, strata: false, version: false, srm: false };
export const ALL_FIXES: Fixes = { dedup: true, test: true, server: true, strata: true, version: true, srm: true };

/** Kotwice bez losowania (specyfikacja). */
export const ANCHOR_CRASH = HW_SHARES.reduce((a, s, k) => a + s * CRASH[k], 0);
export const ANCHOR_FRAME = HW_SHARES.reduce((a, s, k) => a + s * FRAME_MS[k], 0);
export const ANCHOR_MISS = HW_SHARES.reduce((a, s, k) => a + s * DEFAULT_CONFIG.miss[k], 0);
const MEAN_EXTRA = (1 + MAX_EXTRA) / 2;
const EXP_CRASH_ROWS = N * ANCHOR_CRASH * (1 + DEFAULT_CONFIG.dupCrash * MEAN_EXTRA);
const EXP_ROWS = EXP_CRASH_ROWS + N * (1 - ANCHOR_CRASH) * (1 + DEFAULT_CONFIG.dupOther * MEAN_EXTRA) + DEFAULT_CONFIG.bots + DEFAULT_CONFIG.testers;
/** Oczekiwany odsetek awarii w surowym raporcie (kopie i ruch testowy) i po samej deduplikacji. */
export const ANCHOR_RAW_CRASH = EXP_CRASH_ROWS / EXP_ROWS;
export const ANCHOR_DEDUP_CRASH = (N * ANCHOR_CRASH) / (N + DEFAULT_CONFIG.bots + DEFAULT_CONFIG.testers);
export const PEAK_TRUE = HOURLY_RHYTHM.indexOf(Math.max(...HOURLY_RHYTHM)); // rytm ma jedno maksimum (20)
/** Udział nowej wersji w dniu k od wdrożenia (k = 0…6) = 1 − (1 − tempo)^(k + 1). */
export const adoptionDay = (k: number, a: number): number => 1 - Math.pow(1 - a, k + 1);
export const ANCHOR_SHARE = Array.from({ length: WEEK }, (_, k) => adoptionDay(k, DEFAULT_CONFIG.adoption)).reduce((a, b) => a + b, 0) / WEEK;

export interface Data {
  cfg: Config;
  hw: Uint8Array; crash: Uint8Array; frame: Float64Array; frameObs: Float64Array; extra: Uint8Array;
  dur: Float64Array; serverHour: Float64Array; clientHour: Float64Array; offsetMin: Float64Array;
  botDur: number[]; testerDur: number[]; testerHour: number[];
  dayShare: number[];
  control: number; treatment: number;
  crashCount: number;
}

const wrap24 = (h: number): number => ((h % 24) + 24) % 24;

export function buildData(env: Env, cfg: Config = DEFAULT_CONFIG): Data {
  const r = env.rng(STREAM_DATA);
  const [rs, rDur, rFrame, rMiss, rDupC, rDupO, rBots, rHour, rUser, rSkew, rVer, rTest] = Array.from({ length: 12 }, (_, k) => r.fork(k + 1));
  const t = generateSessions({ sessions: N, mode: 'exact', hardwareShares: HW_SHARES, crashChance: CRASH }, rs);
  const { hardware: hw, crash } = t;
  const dur = drawSessionDurations(N, rDur, DUR_MEDIAN, DUR_SIGMA);
  const frame = new Float64Array(N), frameObs = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    frame[i] = FRAME_MS[hw[i]] + rFrame.normal(0, FRAME_SD);
    frameObs[i] = rMiss.float() < cfg.miss[hw[i]] ? NaN : frame[i];
  }
  // duplikaty: osobno sesje z awarią i bez (dwie szanse)
  const extra = new Uint8Array(N);
  for (const [flag, chance, rr] of [[1, cfg.dupCrash, rDupC], [0, cfg.dupOther, rDupO]] as const) {
    const idx: number[] = [];
    for (let i = 0; i < N; i++) if (crash[i] === flag) idx.push(i);
    const d = injectDuplicates(idx.length, { duplicateChance: chance, maxExtraCopies: MAX_EXTRA }, rr);
    idx.forEach((i, j) => (extra[i] = d.extraCopies[j]));
  }
  const bt = addBotsAndTesters([], { bots: cfg.bots, botValue: BOT_MIN, testers: cfg.testers, testerValue: TESTER_MIN }, rBots);
  const botDur: number[] = [], testerDur: number[] = [], testerHour: number[] = [];
  bt.source.forEach((s, k) => (s === 1 ? botDur : testerDur).push(bt.values[k]));
  for (let k = 0; k < testerDur.length; k++) testerHour.push(rTest.int(TESTER_HOURS[0], TESTER_HOURS[1]) + rTest.float());
  const hourCat = drawCategories('exact', N, normalizeShares('rytm doby', HOURLY_RHYTHM), rHour);
  const serverHour = new Float64Array(N), serverMin = new Float64Array(N), user = new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    serverHour[i] = hourCat[i] + rHour.float();
    serverMin[i] = serverHour[i] * 60;
    user[i] = rUser.int(0, PLAYERS - 1);
  }
  const sk = skewClocks(serverMin, user, { skewedUserShare: cfg.skewShare, maxSkewHours: SKEW_MAX_H, driftSdMin: DRIFT_SD_MIN }, rSkew);
  const clientHour = new Float64Array(N);
  for (let i = 0; i < N; i++) clientHour[i] = wrap24(sk.observedTime[i] / 60);
  const days = new Float64Array(WEEK * PER_DAY);
  for (let i = 0; i < days.length; i++) days[i] = Math.floor(i / PER_DAY);
  const mix = mixClientVersions(days, { deployDay: 0, adoptionPerDay: cfg.adoption }, rVer);
  const dayShare = Array.from({ length: WEEK }, (_, d) => {
    let s = 0;
    for (let i = d * PER_DAY; i < (d + 1) * PER_DAY; i++) s += mix.actualBuild[i];
    return s / PER_DAY;
  });
  const treatment = Math.round((N * (1 - cfg.tilt)) / 2);
  let crashCount = 0;
  for (let i = 0; i < N; i++) crashCount += crash[i];
  return { cfg, hw, crash, frame, frameObs, extra, dur, serverHour, clientHour, offsetMin: sk.offsetMin, botDur, testerDur, testerHour, dayShare, control: N - treatment, treatment, crashCount };
}

export interface Report {
  sessions: number; crashes: number; crashRate: number; frameMean: number;
  hourly: number[]; peakHours: number[]; meanShare: number; effect: number;
  control: number; treatment: number; chi2: number; p: number; srmHold: boolean;
}

/** Udział zaokrąglony do trzech miejsc — tak, jak go pokazujemy (0,694); efekt liczymy z pokazanego. */
export const shownShare = (x: number): number => Math.round(x * 1000) / 1000;
export const round2 = (x: number): number => Math.round(x * 100) / 100;

/** Średnia czasu klatki z niepustych w każdej klasie sprzętu (wśród prawdziwych sesji). */
export function frameByHw(d: Data): number[] {
  const s = [0, 0, 0], c = [0, 0, 0];
  for (let i = 0; i < N; i++) if (!Number.isNaN(d.frameObs[i])) { s[d.hw[i]] += d.frameObs[i]; c[d.hw[i]]++; }
  return s.map((v, k) => v / c[k]);
}

const cache = new WeakMap<Data, Map<string, Report>>();
const keyOf = (f: Fixes): string => CHECKS.map((c) => (f[c] ? 1 : 0)).join('');

export function report(d: Data, f: Fixes): Report {
  let m = cache.get(d);
  if (!m) cache.set(d, (m = new Map()));
  const key = keyOf(f), hit = m.get(key);
  if (hit) return hit;
  const hourly = new Array<number>(24).fill(0);
  let sessions = 0, crashes = 0, fSum = 0, fCnt = 0;
  const hwRows = [0, 0, 0], hwSum = [0, 0, 0], hwCnt = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const w = 1 + (f.dedup ? 0 : d.extra[i]);
    sessions += w;
    crashes += w * d.crash[i];
    hourly[Math.floor(f.server ? d.serverHour[i] : d.clientHour[i])] += w;
    hwRows[d.hw[i]] += w;
    if (!Number.isNaN(d.frameObs[i])) { fSum += w * d.frameObs[i]; fCnt += w; hwSum[d.hw[i]] += w * d.frameObs[i]; hwCnt[d.hw[i]] += w; }
  }
  if (!f.test) {
    sessions += d.botDur.length + d.testerDur.length;
    hourly[BOT_HOUR] += d.botDur.length;
    for (const h of d.testerHour) hourly[Math.floor(h)]++;
  }
  const realRows = hwRows[0] + hwRows[1] + hwRows[2];
  // w warstwach: średnie klas zaokrąglone tak, jak je pokazujemy (dwa miejsca), ważone udziałem klasy w wierszach
  const frameMean = f.strata ? hwRows.reduce((a, r, k) => a + (r / realRows) * round2(hwSum[k] / hwCnt[k]), 0) : fSum / fCnt;
  const top = Math.max(...hourly);
  const peakHours = hourly.flatMap((c, h) => (c === top ? [h] : []));
  const meanShare = d.dayShare.reduce((a, b) => a + b, 0) / WEEK;
  const srm = srmChiSquare(d.control, d.treatment, 0.5);
  const rep: Report = {
    sessions, crashes, crashRate: crashes / sessions, frameMean, hourly: hourly.map((c) => c / sessions), peakHours, meanShare,
    effect: f.version ? TRUE_EFFECT : TRUE_EFFECT * shownShare(meanShare),
    control: d.control, treatment: d.treatment, chi2: srm.statistic, p: srm.pValue, srmHold: f.srm && srm.pValue < SRM_LEVEL,
  };
  m.set(key, rep);
  return rep;
}

/** Prawda dnia (znana tylko w symulacji). */
export function truthOf(d: Data): { sessions: number; crashRate: number; frameMean: number } {
  return { sessions: N, crashRate: d.crashCount / N, frameMean: mean(d.frame) };
}

/** Odsetek awarii w wierszach z duplikatami, bez ruchu testowego. */
export function crashRateInDupRows(d: Data): number {
  let rows = 0, c = 0;
  for (let i = 0; i < N; i++) { rows += 1 + d.extra[i]; c += (1 + d.extra[i]) * d.crash[i]; }
  return c / rows;
}

/** Puste i wiersze w każdej klasie sprzętu (po deduplikacji i filtrze, czyli wśród prawdziwych sesji). */
export function missingByHw(d: Data): { empty: number[]; rows: number[]; totalEmpty: number } {
  const empty = [0, 0, 0], rows = [0, 0, 0];
  for (let i = 0; i < N; i++) { rows[d.hw[i]]++; if (Number.isNaN(d.frameObs[i])) empty[d.hw[i]]++; }
  return { empty, rows, totalEmpty: empty[0] + empty[1] + empty[2] };
}

/** Sesje, w których |czas klienta − czas serwera| > 5 min. */
export function skewedSessions(d: Data): number {
  let k = 0;
  for (let i = 0; i < N; i++) if (Math.abs(d.offsetMin[i]) > SKEW_LIMIT_MIN) k++;
  return k;
}

/** Fragment tabeli wierszy: sesja z awarią i kopiami, sesja bez awarii z kopiami, sesja bez kopii. */
export function dupSample(d: Data): Array<{ id: number; copy: number; hour: number; crash: number }> {
  const pick = [
    d.crash.findIndex((c, i) => c === 1 && d.extra[i] > 0),
    d.crash.findIndex((c, i) => c === 0 && d.extra[i] > 0),
    d.extra.findIndex((e) => e === 0),
  ].filter((i) => i >= 0);
  pick.sort((a, b) => a - b);
  return pick.flatMap((i) => Array.from({ length: 1 + d.extra[i] }, (_, c) => ({ id: i, copy: c, hour: d.serverHour[i], crash: d.crash[i] })));
}

/** Pułapka SRM: grupa testowa (sesje o numerach nieparzystych) gubi część swoich sesji z awarią. */
export function lossySplit(d: Data, loss: number): { control: number; treatment: number; crashC: number; crashT: number; lost: number } {
  let control = 0, treatment = 0, crashC = 0, crashT = 0;
  for (let i = 0; i < N; i++) {
    if (i % 2 === 0) { control++; crashC += d.crash[i]; } else { treatment++; crashT += d.crash[i]; }
  }
  const lost = Math.round(loss * crashT);
  return { control, treatment: treatment - lost, crashC, crashT: crashT - lost, lost };
}

export const durationBins = (d: Data, f: Fixes, bin: number, max: number): { real: number[]; test: number[] } => {
  const nb = Math.round(max / bin), real = new Array<number>(nb).fill(0), test = new Array<number>(nb).fill(0);
  for (let i = 0; i < N; i++) { const b = Math.floor(d.dur[i] / bin); if (b < nb) real[b] += 1 + (f.dedup ? 0 : d.extra[i]); }
  if (!f.test) for (const v of [...d.botDur, ...d.testerDur]) { const b = Math.floor(v / bin); if (b < nb) test[b]++; }
  return { real, test };
};

export const fixesAt = (phase: number): Fixes => ({
  dedup: phase >= 3, test: phase >= 4, server: phase >= 5, strata: phase >= 6, version: phase >= 7, srm: phase >= 8,
});
