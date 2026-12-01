/**
 * Lekcja 2.7 — sesje z prawdziwym problemem wydajności i wynikiem detektora.
 *
 * Prawda:
 *   - sesja ma problem z szansą „częstość problemu",
 *   - detektor alarmuje z szansą „czułość", gdy problem jest, i z szansą „odsetek fałszywych
 *     alarmów", gdy go nie ma,
 *   - kolejne sprawdzenia tej samej sesji są od siebie niezależne (zależą tylko od stanu sesji).
 *
 * Tryb 'exact' („dokładne udziały"): liczby zaokrąglone do całych sesji, losowe jest tylko KTÓRE.
 * Kontrola: 2000 sesji, 1%, 95%, 5% → 20 problemów, 19 alarmów prawdziwych, 99 fałszywych.
 */
import type { Rng } from '../stats/rng';
import { DEFAULT_DETECTOR, MAX_SCANS, type DetectorConfig } from './defaults';
import { checkChance, checkCount, drawFlags } from './util';

function resolveDetector(config: Partial<DetectorConfig>): DetectorConfig {
  const cfg = { ...DEFAULT_DETECTOR, ...config };
  checkCount('liczba sesji', cfg.sessions);
  if (cfg.mode !== 'random' && cfg.mode !== 'exact') throw new Error(`Stacja: nieznany tryb losowania ${String(cfg.mode)}`);
  checkChance('częstość problemu', cfg.problemRate);
  checkChance('czułość', cfg.sensitivity);
  checkChance('odsetek fałszywych alarmów', cfg.falseAlarmRate);
  if (!Number.isInteger(cfg.scans) || cfg.scans < 1 || cfg.scans > MAX_SCANS) {
    throw new Error(`Stacja: liczba sprawdzeń musi być liczbą całkowitą 1…${MAX_SCANS}, dostałem ${cfg.scans}`);
  }
  return cfg;
}

export interface DetectorData {
  /** Liczba sesji. */
  n: number;
  /** Ustawienia, z których powstały dane (po uzupełnieniu domyślnymi). */
  config: DetectorConfig;
  /** Czy sesja ma prawdziwy problem (1/0). */
  problem: Uint8Array;
  /** Wynik pierwszego sprawdzenia: czy zadzwonił alarm (1/0). To samo co alarms[0]. */
  alarm: Uint8Array;
  /** Wyniki kolejnych sprawdzeń; alarms[k][i] = czy k-te sprawdzenie sesji i dało alarm. */
  alarms: Uint8Array[];
}

/**
 * Generuje sesje i wyniki detektora.
 *
 * Problemy i każde sprawdzenie mają osobne strumienie losowości, a o przydziale decyduje stała
 * (dla danego ziarna) kolejka sesji. Skutek: przesunięcie suwaka czułości nie zmienia tego, które
 * sesje są chore, a zwiększenie częstości problemu dokłada chore sesje do już istniejących.
 *
 * W trybie 'exact' drugie i dalsze sprawdzenia trzymają dokładne udziały osobno w każdej grupie
 * wyznaczonej przez stan sesji i wyniki wcześniejszych sprawdzeń (np. z 19 alarmów prawdziwych
 * drugi alarm dostaje round(19 × 0,95) = 18, a z 99 fałszywych round(99 × 0,05) = 5).
 */
export function generateDetector(config: Partial<DetectorConfig>, rng: Rng): DetectorData {
  const cfg = resolveDetector(config);
  const n = cfg.sessions;
  const rProblem = rng.fork(1);
  const everyone = new Uint8Array(n);
  const problem = drawFlags(cfg.mode, everyone, [cfg.problemRate], rProblem);

  // Numer grupy = stan sesji (bit 0) + wyniki dotychczasowych sprawdzeń (kolejne bity).
  const group = Uint8Array.from(problem);
  const alarms: Uint8Array[] = [];
  for (let k = 0; k < cfg.scans; k++) {
    const rates = new Array<number>(1 << (k + 1));
    for (let g = 0; g < rates.length; g++) rates[g] = (g & 1) === 1 ? cfg.sensitivity : cfg.falseAlarmRate;
    const alarm = drawFlags(cfg.mode, group, rates, rng.fork(2 + k));
    alarms.push(alarm);
    for (let i = 0; i < n; i++) group[i] |= alarm[i] << (k + 1);
  }
  return { n, config: cfg, problem, alarm: alarms[0], alarms };
}

/** Zliczenia z danych detektora dla jednego sprawdzenia — cztery pola tabeli 2×2 i ich sumy. */
export interface DetectorCounts {
  /** Liczba sesji branych pod uwagę. */
  sessions: number;
  /** Sesje z problemem („chore"). */
  problems: number;
  /** Sesje bez problemu („zdrowe"). */
  healthy: number;
  /** Alarmy prawdziwe: problem jest i alarm zadzwonił. */
  trueAlarms: number;
  /** Alarmy fałszywe: problemu nie ma, a alarm zadzwonił. */
  falseAlarms: number;
  /** Przeoczenia: problem jest, alarmu nie było. */
  missed: number;
  /** Zdrowe sesje bez alarmu. */
  quiet: number;
  /** Wszystkie alarmy = prawdziwe + fałszywe. */
  alarms: number;
}

/**
 * Zlicza wyniki wybranego sprawdzenia.
 *
 * @param scan   numer sprawdzenia (0 = pierwsze)
 * @param among  opcjonalne zawężenie świata: liczone są tylko sesje z 1 w tej tablicy
 *               (np. `data.alarms[0]`, żeby policzyć drugi alarm wśród sesji z pierwszym alarmem)
 */
export function countDetector(data: DetectorData, scan = 0, among?: ArrayLike<number>): DetectorCounts {
  const alarm = data.alarms[scan];
  if (!alarm) throw new Error(`Stacja: nie ma sprawdzenia numer ${scan}`);
  let sessions = 0;
  let problems = 0;
  let trueAlarms = 0;
  let falseAlarms = 0;
  for (let i = 0; i < data.n; i++) {
    if (among && !among[i]) continue;
    sessions++;
    if (data.problem[i]) {
      problems++;
      trueAlarms += alarm[i];
    } else {
      falseAlarms += alarm[i];
    }
  }
  const healthy = sessions - problems;
  return {
    sessions,
    problems,
    healthy,
    trueAlarms,
    falseAlarms,
    missed: problems - trueAlarms,
    quiet: healthy - falseAlarms,
    alarms: trueAlarms + falseAlarms,
  };
}

/** Prawda o detektorze: szanse wynikające wprost z ustawień (bez zaokrągleń i bez losowania). */
export interface DetectorTruth {
  /** Szansa (problem i alarm) = częstość problemu × czułość. */
  problemAndAlarm: number;
  /** Szansa (brak problemu i alarm) = (1 − częstość problemu) × odsetek fałszywych alarmów. */
  healthyAndAlarm: number;
  /** Szansa alarmu = suma dwóch powyższych. */
  alarm: number;
  /** Szansa problemu pod warunkiem alarmu = (problem i alarm) / alarm. */
  problemGivenAlarm: number;
  /**
   * Szansa problemu po kolejnych alarmach z rzędu: [po 1 alarmie, po 2, …] — tyle pozycji,
   * ile sprawdzeń. Wynik jednego kroku jest „częstością problemu" dla następnego.
   */
  problemGivenAlarms: number[];
}

export function detectorTruth(config: Partial<DetectorConfig> = {}): DetectorTruth {
  const cfg = resolveDetector(config);
  const problemAndAlarm = cfg.problemRate * cfg.sensitivity;
  const healthyAndAlarm = (1 - cfg.problemRate) * cfg.falseAlarmRate;
  const alarm = problemAndAlarm + healthyAndAlarm;
  const problemGivenAlarms: number[] = [];
  let belief = cfg.problemRate; // przekonanie przed alarmem
  for (let k = 0; k < cfg.scans; k++) {
    const hit = belief * cfg.sensitivity;
    const falseHit = (1 - belief) * cfg.falseAlarmRate;
    belief = hit + falseHit > 0 ? hit / (hit + falseHit) : NaN;
    problemGivenAlarms.push(belief);
  }
  return {
    problemAndAlarm,
    healthyAndAlarm,
    alarm,
    problemGivenAlarm: alarm > 0 ? problemAndAlarm / alarm : NaN,
    problemGivenAlarms,
  };
}
