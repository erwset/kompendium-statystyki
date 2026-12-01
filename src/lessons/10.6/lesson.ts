// Lekcja 10.6 — Wykrywanie anomalii: karta kontrolna, budżet fałszywych alarmów, progi sezonowe, odporny rozrzut, karta CUSUM.
import { ease } from '../../engine/anim';
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtNum, fmtPct, fmtSigned, verbFor } from '../../engine/format';
import type { Env, FormulaTerm, Lesson, LiveFormula, OverlaySpec, PredictTask, SceneSpec, Step } from '../../engine/types';
import { mad, sum } from '../../stats/describe';
import { normalSf } from '../../stats/dist';
import {
  BASE_WEEKS, CUSUM_H, CUSUM_K, DAYS_WEEK, DEFAULT_SEED_106, EVENING, H_DAY, H_WEEK, INCIDENT_DAY, INCIDENT_HOURS, INCIDENT_SIZE,
  CUSUM_H_RULE, K_RULE, SIM_FINAL_CUS, SIM_FINAL_THR, SIM_RULE_CUS, SIM_RULE_THR,
  K_BUDGET, K_EXACT, K_FINAL, K_OLD, LEVEL, NOISE_SD, SIM_ESTIMATED, STEP_HOUR, STEP_SIZE, TOTAL_SD, BUDGET,
  baseResiduals, cusumArl, drawData, expectedShown, hourName, hoursToAlarm, inRange, incidentHours, isReal,
  limitsOf, roundTo, runOf, staticExpected, stepNo, tailShown, type Events, type Run, type Setup,
} from './model';
import { DAILY_PATTERN } from '../../world';
import { chartScene, counter, fmtMs } from './scene';
import { sandbox } from './sandbox';
import { sheet } from './sheet';
import { tasks } from './tasks';
import { traps } from './traps';

export interface State { phase: number; raw: readonly number[] }
const B = BASE_WEEKS * H_WEEK, BASE_DAYS = BASE_WEEKS * DAYS_WEEK, MISSED_DAYS = 2, MAD_SHOWN = 1.4826;

// ───────────── stałe pokazywane (bez losowania) ─────────────
const T = (label: string, value: number, d: number, tag?: string): FormulaTerm => ({ label, value: roundTo(value, d), text: fmtFixed(value, d), ...(tag ? { tag } : {}) });
const SE = staticExpected(K_OLD);
const PER_DAY = roundTo(SE.total / DAYS_WEEK, 3), EVE_DAY = roundTo(SE.evening / DAYS_WEEK, 3);
const STATIC_TOTAL = roundTo(DAYS_WEEK * PER_DAY, 2), STATIC_EVE = roundTo(DAYS_WEEK * EVE_DAY, 2);
/** Przykład do wzoru w kroku 2: połowa pasa stałej reguły (prawdziwe odchylenie) i godzina szczytu. */
const STATIC_HALF = roundTo(K_OLD * TOTAL_SD, 2), PEAK_RHYTHM = roundTo(DAILY_PATTERN[20], 2), PEAK_CHANCE = SE.perHour[20] / DAYS_WEEK;
export const E_OLD = roundTo(expectedShown(K_OLD), 3), E_FINAL = roundTo(expectedShown(K_FINAL), 3);
export const ARL0 = Math.round(cusumArl(0)), CUS_WEEK = roundTo(H_WEEK / ARL0, 3), BOTH_WEEK = roundTo(E_FINAL + CUS_WEEK, 3);
export const ARL1 = roundTo(cusumArl(STEP_SIZE / NOISE_SD), 1);
const SHIFT_SD = STEP_SIZE / NOISE_SD, GROWTH = SHIFT_SD - CUSUM_K, HOURS_GUESS = CUSUM_H / GROWTH;
/** Reguła po symulacji: łączne fałszywe alarmy (z pokazanych liczb) i średni czas wykrycia pogorszenia przy progu sumy CUSUM_H_RULE. */
const SIM_RULE_SUM = roundTo(SIM_RULE_THR + SIM_RULE_CUS, 2), SIM_FINAL_SUM = roundTo(SIM_FINAL_THR + SIM_FINAL_CUS, 2);
export const ARL_RULE = cusumArl(SHIFT_SD, CUSUM_K, CUSUM_H_RULE);
/** Szansa przekroczenia górnej i dolnej granicy po zmianie (do wzoru w kroku 7). */
const upperChance = (k: number): number => roundTo(normalSf(k - SHIFT_SD), 4);
const lowerChance = (k: number): number => roundTo(normalSf(k + SHIFT_SD), 4);
const PER_CHECK = roundTo(BUDGET / H_WEEK, 6), PER_SIDE = roundTo(BUDGET / (2 * H_WEEK), 6);
const EVE = `${EVENING[0]}:00–${EVENING[1]}:00`;
const STEP_TXT = `${fmtSigned(STEP_SIZE, 1)} ms`;

// ───────────── parametry i ustawienia faz ─────────────
export const kOf = (env: Env): number => {
  const v = Number(env.params.k ?? K_BUDGET);
  return Number.isFinite(v) ? Math.round(Math.min(4, Math.max(2, v)) * 20) / 20 : K_BUDGET;
};
const incOf = (env: Env): boolean => env.params.incydent !== false;
const shiftOf = (env: Env): boolean => env.params.pogorszenie !== false;
export function setupAt(phase: number, env: Env): Setup {
  const ev: Events = { incident: phase >= 6 && incOf(env), step: phase >= 7 && shiftOf(env) ? STEP_SIZE : 0, spike: false };
  const base = { baseWeeks: BASE_WEEKS, ev };
  if (phase <= 2) return { ...base, mode: 'stale', spread: 'sd', k: K_OLD };
  if (phase <= 4) return { ...base, mode: 'sezonowe', spread: 'sd', k: K_OLD };
  if (phase === 5) return { ...base, mode: 'sezonowe', spread: 'sd', k: kOf(env) };
  if (phase <= 7) return { ...base, mode: 'sezonowe', spread: 'mad', k: kOf(env) };
  return { ...base, mode: 'sezonowe', spread: 'mad', k: K_RULE, ch: CUSUM_H_RULE };
}
export const runAt = (s: State, env: Env, phase = s.phase): Run => runOf(s.raw, setupAt(Math.max(1, phase), env));

// ───────────── liczby z danych (pokazywane) ─────────────
const alarmsTxt = (n: number): string => fmtCount(n, 'alarm', 'alarmy', 'alarmów');
const afterTxt = (h: number | null, who: string): string => (h === null ? `${who} nie zaalarmowała do końca tygodnia` : `${who} zaalarmowała po ${fmtCountCase(h, 'godzinie', 'godzinach')}`);
function oldNumbers(s: State, env: Env): { c: number; sd: number; half: number; n: number; eve: number } {
  const { a } = runAt(s, env, 1);
  const c = roundTo(a.lim.center[0], 2), sd = roundTo(a.lim.spread[0], 2);
  return { c, sd, half: roundTo(K_OLD * sd, 2), n: a.alarms.length, eve: a.alarms.filter((t) => inRange(t % H_DAY, EVENING)).length };
}
const PEAK_HOUR = 20;
function seasonNumbers(s: State, env: Env): { sum20: number; c20: number; s3: number; half: number; n: number } {
  const { xs, a } = runAt(s, env, 3);
  const sum20 = roundTo(sum(xs.slice(0, B).filter((_v, t) => t % H_DAY === PEAK_HOUR)), 2), s3 = roundTo(a.lim.spread[0], 2);
  return { sum20, c20: roundTo(sum20 / BASE_DAYS, 2), s3, half: roundTo(K_OLD * s3, 2), n: a.alarms.length };
}
function robustNumbers(s: State, env: Env): { sSd: number; madS: number; rob: number; k: number; halfSd: number; halfRob: number } {
  const { xs } = runAt(s, env, 6), k = kOf(env);
  const sSd = roundTo(limitsOf(xs, B, 'sezonowe', 'sd').spread[0], 2), madS = roundTo(mad(baseResiduals(xs, B, 'mad')), 4);
  const rob = roundTo(MAD_SHOWN * madS, 2);
  return { sSd, madS, rob, k, halfSd: roundTo(k * sSd, 2), halfRob: roundTo(k * rob, 2) };
}
function cusumNumbers(s: State, env: Env, phase = 7): { thr: number | null; cus: number | null; at: number | null } {
  const { a } = runAt(s, env, phase);
  const at = a.cusum.alarms.find((t) => t >= STEP_HOUR && a.cusum.upper[t] > CUSUM_H) ?? null;
  return { thr: hoursToAlarm(a.alarms), cus: hoursToAlarm(a.cusum.alarms), at };
}
/** Szansa alarmu w godzinie po zmianie = górna + dolna (z pokazanych, 4 miejsca). */
const thrChance = (k: number): number => roundTo(upperChance(k) + lowerChance(k), 4);
const thrArl = (k: number): number => roundTo(1 / thrChance(k), 1);

// ───────────── wzory ─────────────
const expectedFormula = (k: number, tag?: string): LiveFormula => ({
  result: T('oczekiwane fałszywe alarmy na tydzień', expectedShown(k), 3, tag),
  expr: [T('liczba sprawdzeń', H_WEEK, 0), '×', T('strony', 2, 0), '×', T(`szansa wyjścia ponad ${fmtFixed(k, 2)} rozrzutu`, tailShown(k), 6)],
});
function formulasAt(phase: number, s: State, env: Env): LiveFormula[] {
  if (phase === 1) {
    const o = oldNumbers(s, env);
    return [
      { result: T('górna granica', o.c + o.half, 2, 'pas'), expr: [T('średnia', o.c, 2, 'srodek'), '+', T('k', K_OLD, 0), '×', T('odchylenie', o.sd, 2)] },
      { result: T('dolna granica', o.c - o.half, 2, 'pas'), expr: [T('średnia', o.c, 2, 'srodek'), '−', T('k', K_OLD, 0), '×', T('odchylenie', o.sd, 2)] },
    ];
  }
  if (phase === 2) return [
    { result: T('oczekiwane alarmy na tydzień', STATIC_TOTAL, 2, 'alarm'), expr: [T('dni w tygodniu', DAYS_WEEK, 0), '×', T(`oczekiwane alarmy na dobę (suma ${fmtInt(H_DAY)} godzin)`, PER_DAY, 3)],
      note: `Dla każdej godziny doby liczymy szansę, że jej rytm plus szum (${fmtFixed(NOISE_SD, 1)} ms) wyjdzie poza ${fmtInt(LEVEL)} ± ${fmtFixed(STATIC_HALF, 2)} ms. O ${PEAK_HOUR}:00 rytm to ${fmtSigned(PEAK_RHYTHM, 2)} ms, więc wystarczy szum ${fmtSigned(STATIC_HALF - PEAK_RHYTHM, 2)} ms: szansa ${fmtFixed(PEAK_CHANCE, 2)}. Suma tych szans po ${fmtInt(H_DAY)} godzinach to ${fmtFixed(PER_DAY, 3)}.` },
    { result: T(`w tym ${EVE}`, STATIC_EVE, 2, 'alarm'), expr: [T('dni w tygodniu', DAYS_WEEK, 0), '×', T(`oczekiwane alarmy na dobę o ${EVE}`, EVE_DAY, 3)] },
  ];
  if (phase === 3) {
    const n = seasonNumbers(s, env);
    return [
      { result: T(`środek o ${PEAK_HOUR}:00`, n.c20, 2, 'srodek'), expr: [T(`suma wartości o ${PEAK_HOUR}:00`, n.sum20, 2), '/', T('liczba dni', BASE_DAYS, 0)] },
      { result: T('połowa pasa', n.half, 2, 'pas'), expr: [T('k', K_OLD, 0), '×', T('rozrzut', n.s3, 2)] },
    ];
  }
  if (phase === 4) return [expectedFormula(K_OLD, 'alarm'), expectedFormula(K_FINAL)];
  if (phase === 5) {
    const k = kOf(env);
    return [
      { result: T('szansa na sprawdzenie', PER_CHECK, 6), expr: [T('budżet', BUDGET, 0), '/', T('liczba sprawdzeń', H_WEEK, 0)] },
      { result: T('szansa na stronę', PER_SIDE, 6), expr: [T('budżet', BUDGET, 0), '/ (', T('strony', 2, 0), '×', T('liczba sprawdzeń', H_WEEK, 0), ')'] },
      expectedFormula(k, 'alarm'),
    ];
  }
  if (phase === 6) {
    const r = robustNumbers(s, env);
    return [
      { result: T('rozrzut odporny', r.rob, 2), expr: [T('przelicznik', MAD_SHOWN, 4), '×', T('MAD', r.madS, 4)] },
      { result: T('połowa pasa z odchylenia', r.halfSd, 2, 'granice-odchylenie'), expr: [T('k', r.k, 2), '×', T('rozrzut z odchylenia', r.sSd, 2)] },
      { result: T('połowa pasa odporna', r.halfRob, 2, 'pas'), expr: [T('k', r.k, 2), '×', T('rozrzut odporny', r.rob, 2)] },
    ];
  }
  if (phase === 7) {
    const k = kOf(env), c = cusumNumbers(s, env), out: LiveFormula[] = [
      { result: T('szansa alarmu na godzinę po zmianie', thrChance(k), 4),
        expr: [T(`szansa, że szum wyjdzie ponad (próg − przesunięcie), czyli ponad ${fmtFixed(k, 2)} − ${fmtNum(SHIFT_SD)} rozrzutu`, upperChance(k), 4), '+', T('szansa wyjścia pod dolną granicę', lowerChance(k), 4)],
        note: `Pod dolną granicę szum musi zejść o ${fmtFixed(k, 2)} + ${fmtNum(SHIFT_SD)} rozrzutu, więc dolna granica dokłada tylko ${fmtFixed(lowerChance(k), 4)}.` },
      { result: T('średni czas do alarmu karty progowej (h)', thrArl(k), 1), expr: [T('jedna godzina', 1, 0), '/', T('szansa alarmu na godzinę po zmianie', thrChance(k), 4)] },
      { result: T('przyrost sumy na godzinę', GROWTH, 1, 'gorna'), expr: [T('przesunięcie w rozrzutach', SHIFT_SD, 0), '−', T('luz', CUSUM_K, 1)] },
      { result: T('godziny do progu (z grubsza)', HOURS_GUESS, 0), expr: [T('próg', CUSUM_H, 0), '/', T('przyrost na godzinę', GROWTH, 1)] },
    ];
    if (c.at !== null) {
      const { a } = runAt(s, env, 7), prev = a.cusum.alarms.includes(c.at - 1) ? 0 : a.cusum.upper[c.at - 1];
      const p = roundTo(prev, 2), z = roundTo(a.z[c.at], 2);
      out.push({ result: T(`suma górna o ${hourName(c.at)}`, p + z - CUSUM_K, 2, 'gorna'), expr: [T('suma przed chwilą', p, 2), '+', T('odchylenie w rozrzutach', z, 2), '−', T('luz', CUSUM_K, 1)],
        note: `Większe z (0, wynik) to wynik; ponad ${fmtNum(CUSUM_H)} — alarm.` });
    }
    return out;
  }
  if (phase === 8) return [
    expectedFormula(K_FINAL),
    { result: T('fałszywe alarmy CUSUM na tydzień', CUS_WEEK, 3), expr: [T('godziny w tygodniu', H_WEEK, 0), '/', T('średni czas do fałszywego alarmu (h)', ARL0, 0)] },
    { result: T('razem na tydzień', BOTH_WEEK, 3, 'alarm'), expr: [T('karta progowa', E_FINAL, 3), '+', T('karta CUSUM', CUS_WEEK, 3)] },
  ];
  return [];
}

// ───────────── obraz ─────────────
const CAPTIONS: Record<number, string> = {
  0: 'Tydzień obserwacji: średni czas klatki w Arenie co godzinę, od poniedziałku do niedzieli.',
  1: 'Pas: granice starej reguły. Pomarańczowe kropki: alarmy.',
  2: 'U góry: okres bazowy. Linia środka i pas policzone z niego.',
  3: 'Pas faluje z rytmem doby: każda godzina ma własny środek.',
  4: `Te same granice; licznik pokazuje rachunek dla progu ${fmtNum(K_OLD)} rozrzutów.`,
  5: 'Suwak „próg k” przesuwa granice; licznik liczy oczekiwane fałszywe alarmy.',
  6: 'Pas: granice odporne. Przerywane linie: granice z odchylenia.',
  7: 'Na dole: sumy CUSUM i ich próg. Przerywana pionowa kreska: początek pogorszenia.',
  8: `Odpowiedź: progi sezonowe z odpornym rozrzutem, karta progowa (k = ${fmtFixed(K_RULE, 2)}) i karta CUSUM (próg sumy ${fmtNum(CUSUM_H_RULE)}).`,
};
function tableAt(phase: number, s: State, env: Env, run: Run): OverlaySpec | null {
  if (phase === 0) return null;
  const { a } = run, ev = setupAt(phase, env).ev, n = a.alarms.length, real = a.alarms.filter((t) => isReal(t, ev)).length;
  if (phase <= 2) {
    const o = oldNumbers(s, env);
    const rows: Array<[string, string, boolean?]> = [['próg k', fmtInt(K_OLD)], ['granice (ms)', `${fmtMs(o.c)} ± ${fmtMs(o.half)}`], ['alarmy w tym tygodniu', fmtInt(o.n), true], [`w tym ${EVE}`, fmtInt(o.eve)]];
    if (phase === 2) rows.push(['oczekiwane na tydzień (wzór)', fmtFixed(STATIC_TOTAL, 2)], [`w tym ${EVE} (wzór)`, fmtFixed(STATIC_EVE, 2)]);
    return counter(rows);
  }
  if (phase <= 4) {
    const r = seasonNumbers(s, env);
    const rows: Array<[string, string, boolean?]> = [['próg k', fmtInt(K_OLD)], ['rozrzut (ms)', fmtFixed(r.s3, 2)], ['alarmy w tym tygodniu', fmtInt(n), true]];
    if (phase === 4) rows.push(['oczekiwane na tydzień (wzór)', fmtFixed(E_OLD, 3), true]);
    return counter(rows);
  }
  if (phase === 5) {
    const k = kOf(env);
    return counter([['próg k', fmtFixed(k, 2)], ['oczekiwane na tydzień (wzór)', fmtFixed(expectedShown(k), 3), true], ['alarmy w tym tygodniu', fmtInt(n), true], ['w tym prawdziwe', fmtInt(real)]]);
  }
  if (phase === 6) {
    const r = robustNumbers(s, env);
    return counter([['próg k', fmtFixed(r.k, 2)], ['rozrzut z odchylenia (ms)', fmtFixed(r.sSd, 2)], ['rozrzut odporny (ms)', fmtFixed(r.rob, 2), true], ['alarmy w tym tygodniu', fmtInt(n)]]);
  }
  const c = cusumNumbers(s, env, phase), hrs = (h: number | null): string => (h === null ? 'brak' : `po ${fmtInt(h)} h`);
  const rows: Array<[string, string, boolean?]> = [
    ['próg k', fmtFixed(setupAt(phase, env).k, 2)],
    ['karta progowa: alarmy', `${fmtInt(n)} (prawdziwe ${fmtInt(real)})`],
    ['karta CUSUM: alarmy', `${fmtInt(a.cusum.alarms.length)} (prawdziwe ${fmtInt(a.cusum.alarms.filter((t) => isReal(t, ev)).length)})`],
  ];
  if (ev.step) rows.push(['progowa: pierwszy po zmianie', hrs(c.thr)], ['CUSUM: pierwszy po zmianie', hrs(c.cus), true]);
  if (phase === 8) rows.push(['fałszywe razem (symulacja)', `ok. ${fmtFixed(SIM_FINAL_SUM, 2)}`, true]);
  return counter(rows);
}
function sceneAt(phase: number, s: State, env: Env, progress = 1): SceneSpec {
  const run = runAt(s, env, phase), set = setupAt(Math.max(1, phase), env), { a } = run;
  const ghost = (phase === 6 || phase === 7) && set.ev.incident ? { lim: limitsOf(run.xs, B, 'sezonowe', 'sd'), k: set.k } : null;
  return chartScene({
    obs: a.obs,
    band: phase >= 1 ? { lim: a.lim, k: set.k } : null,
    ghost,
    alarms: phase >= 1 ? a.alarms : [],
    stepLine: set.ev.step ? `pogorszenie ${STEP_TXT}` : null,
    mini: phase >= 2 ? { values: run.xs.slice(0, B), marks: set.ev.incident ? incidentHours(BASE_WEEKS) : [], text: `okres bazowy: ${fmtCount(BASE_DAYS, 'dzień', 'dni', 'dni')}` } : null,
    cusum: phase >= 7 ? { upper: a.cusum.upper, lower: a.cusum.lower, alarms: a.cusum.alarms, h: set.ch ?? CUSUM_H, progress } : null,
    table: tableAt(phase, s, env, run),
    caption: CAPTIONS[phase],
  });
}
const view = (s: State, env: Env): SceneSpec => sceneAt(s.phase, s, env);
const setup = (env: Env): State => ({ phase: 0, raw: drawData(env) });
const go = (phase: number) => (s: State): State => ({ ...s, phase });

// ───────────── predykcje ─────────────
export const PREDICT_ALARMS = '10.6-p-alarmy', PREDICT_FIRST = '10.6-p-pierwsza';
export function alarmsVerdict(g: number): 'trafione' | 'blisko' | 'daleko' {
  const d = Math.abs(g - E_OLD);
  if (g <= BUDGET + 0.05) return 'daleko';      // „nic się nie dzieje” (0) i „5% to mało” (1)
  if (d <= 1) return 'trafione';
  return d <= 3 ? 'blisko' : 'daleko';
}
const predictAlarms: PredictTask = {
  kind: 'predykcja', id: PREDICT_ALARMS, title: 'Ile fałszywych alarmów',
  prompt: `Granice stoją ${fmtNum(K_OLD)} rozrzuty od środka swojej godziny, a karta sprawdza każdą z ${fmtInt(H_WEEK)} godzin tygodnia. **Ile fałszywych alarmów tygodniowo da ten próg, gdy w Arenie nic się nie dzieje?**`,
  input: { type: 'number', min: 0, max: H_WEEK, step: 0.1, unit: 'na tydzień', format: (v) => `${fmtNum(v, 1)} na tydzień` },
  hints: ['Każda godzina to osobna szansa na fałszywy alarm.', `Szum wychodzi ponad ${fmtNum(K_OLD)} rozrzuty w górę albo w dół łącznie w ok. ${fmtPct(2 * tailShown(K_OLD), 1)} godzin.`, `${fmtInt(H_WEEK)} × 2 × ${fmtFixed(tailShown(K_OLD), 6)} = ${fmtFixed(E_OLD, 3)}`],
  explanation: `Oczekiwane fałszywe alarmy = liczba sprawdzeń × szansa wyjścia samego szumu poza próg = ${fmtInt(H_WEEK)} × 2 × ${fmtFixed(tailShown(K_OLD), 6)} = ${fmtFixed(E_OLD, 3)} na tydzień.`,
  reveal: (answer) => {
    const g = Number(answer), verdict = alarmsVerdict(g);
    return {
      truthText: `${fmtFixed(E_OLD, 3)} na tydzień`, verdict,
      comment: g <= BUDGET + 0.05
        ? `Jedno sprawdzenie rzadko daje fałszywy alarm, ale sprawdzeń jest ${fmtInt(H_WEEK)}. Szanse z każdej godziny się sumują.`
        : verdict === 'trafione' ? 'Dobrze: mała szansa razy dużo sprawdzeń daje sporo alarmów.' : 'Pomnóż szansę wyjścia poza granice (obie strony) przez liczbę godzin w tygodniu.',
    };
  },
  samples: { correct: roundTo(E_OLD, 1), wrong: BUDGET },
};
/** Kto szybszy przy pogorszeniu: rachunek (średni czas do alarmu), a nie jedno losowanie. */
export function fasterCard(k: number): 'cusum' | 'progowa' | 'remis' {
  const t = thrArl(k);
  if (ARL1 < 0.9 * t) return 'cusum';
  return t < 0.9 * ARL1 ? 'progowa' : 'remis';
}
const CHOICE_TEXT: Record<string, string> = { cusum: 'karta sumująca nadwyżki', progowa: 'karta progowa', remis: 'mniej więcej równo' };
const predictFirst: PredictTask = {
  kind: 'predykcja', id: PREDICT_FIRST, title: 'Kto pierwszy zauważy',
  prompt: `Od ${hourName(STEP_HOUR)} czas klatki rośnie o ${fmtNum(STEP_SIZE)} ms, czyli o ${fmtNum(SHIFT_SD)} rozrzut szumu. Karta progowa sprawdza każdą godzinę osobno (granice ± k rozrzutów). Druga karta dodaje godzina po godzinie nadwyżki ponad ${fmtNum(CUSUM_K)} rozrzutu i alarmuje, gdy suma przekroczy ${fmtNum(CUSUM_H)}. **Która średnio zauważy pogorszenie pierwsza?**`,
  input: { type: 'choice', options: ['cusum', 'progowa', 'remis'].map((id) => ({ id, text: CHOICE_TEXT[id] })) },
  hints: ['Pomyśl, jak często jedna godzina po zmianie wychodzi poza granice.', `Przesunięcie o ${fmtNum(SHIFT_SD)} rozrzut rzadko wypycha pojedynczą godzinę poza ± ${fmtFixed(K_BUDGET, 2)} rozrzutu, za to dodaje się do sumy co godzinę.`, `Karta progowa: średnio ok. ${fmtFixed(thrArl(K_BUDGET), 1)} h; suma rośnie o ${fmtNum(GROWTH)} na godzinę i dochodzi do ${fmtNum(CUSUM_H)} po ok. ${fmtNum(HOURS_GUESS)} h.`],
  explanation: `Suma nadwyżek rośnie średnio o ${fmtNum(SHIFT_SD)} − ${fmtNum(CUSUM_K)} = ${fmtNum(GROWTH)} na godzinę, więc próg ${fmtNum(CUSUM_H)} przekracza po ok. ${fmtNum(HOURS_GUESS)} godzinach (dokładnie średnio ${fmtFixed(ARL1, 1)}). Karta progowa czeka na godzinę, która sama wyjdzie poza granice.`,
  reveal: (answer, state, env) => {
    const k = kOf(env), best = fasterCard(k), c = cusumNumbers(state as State, env);
    const verdict = answer === best ? 'trafione' : 'daleko';
    const draw = `W tym tygodniu ${afterTxt(c.thr, 'karta progowa')}, a karta sumująca nadwyżki ${c.cus === null ? 'nie zaalarmowała' : `po ${fmtCountCase(c.cus, 'godzinie', 'godzinach')}`}.`;
    return {
      truthText: `średnio: karta sumująca nadwyżki po ${fmtFixed(ARL1, 1)} h, karta progowa (k = ${fmtFixed(k, 2)}) po ${fmtFixed(thrArl(k), 1)} h`, verdict,
      comment: `${answer === 'progowa' && best !== 'progowa' ? 'Karta progowa reaguje od razu tylko na duży skok. Mała zmiana rzadko wypycha jedną godzinę poza granice. ' : ''}${draw} Liczy się średnia z wielu tygodni, a nie jedno losowanie.${best === 'progowa' ? ' Przy tak niskim progu karta progowa jest szybka, ale płaci za to fałszywymi alarmami.' : ''}`,
    };
  },
  samples: { correct: 'cusum', wrong: 'progowa' },
};

// ───────────── kroki ─────────────
const steps: Array<Step<State>> = [
  {
    id: 'stara', title: `Stara reguła: ${fmtNum(K_OLD)} odchylenia od średniej`,
    what: (s, env) => {
      const o = oldNumbers(s, env);
      return `Bierzemy tydzień obserwacji (${fmtInt(H_WEEK)} godzin) i starą regułę: alarm, gdy wartość odbiega od średniej o więcej niż ${fmtNum(K_OLD)} × odchylenie. Średnią i odchylenie liczymy ze wszystkich godzin ${fmtInt(BASE_WEEKS)} tygodni przed nim: granice to ${fmtMs(o.c)} ± ${fmtMs(o.half)} ms. ` +
        (o.n === 0 ? 'W tym losowaniu reguła nie dała żadnego alarmu.' : `W tym losowaniu reguła dała ${alarmsTxt(o.n)}, ${o.eve === o.n ? 'wszystkie' : `z tego ${fmtInt(o.eve)}`} o ${EVE}.`) +
        `\n\nAlarm ma łapać [[anomalia|anomalię]] (anomaly): pomiar, który odbiega od tego, czego spodziewamy się w danej chwili, bardziej niż zwykły szum.`;
    },
    why: `Reguła ma dwa problemy. Pierwszy to liczba alarmów. Drugi to miejsce: wieczorny szczyt to zwykły [[rytm dobowy]], a nie anomalia, a w dzień, gdy wartości leżą blisko średniej, pogorszenie o ${fmtNum(STEP_SIZE)} ms nie ma szans przekroczyć granicy. W kroku ${stepNo('karta')} policzymy, ile alarmów taka reguła daje średnio.`,
    formulas: (s, env) => formulasAt(1, s, env), apply: go(1),
  },
  {
    id: 'karta', title: 'Karta kontrolna z okresu bazowego',
    what: `[[okres bazowy|Okres bazowy]] (baseline period) to okres „normalnej pracy”, z którego liczymy środek i rozrzut: tu ${fmtInt(BASE_WEEKS)} tygodnie (miniatura u góry). [[karta kontrolna|Karta kontrolna]] (control chart) to wykres pomiarów z linią środka i granicami: linia środka = średnia z okresu bazowego, granice = środek ± k × odchylenie z okresu bazowego. Liczba k mówi, o ile odchyleń od środka leży granica; punkt poza granicami to alarm.\n\nRachunek dla prawdziwego rytmu i szumu tego świata (środek ${fmtInt(LEVEL)} ms, odchylenie ${fmtFixed(TOTAL_SD, 2)} ms) daje średnio ${fmtFixed(STATIC_TOTAL, 2)} alarmu tygodniowo, z tego ${fmtFixed(STATIC_EVE, 2)} o ${EVE}.`,
    why: `Karta mówi: normalne jest to, co było w okresie bazowym. Ale rytm dobowy też był częścią normy, a stałe granice o nim nie wiedzą: wieczorny szczyt wychodzi ponad górną granicę, nocny dołek pod dolną. Rytm wliczony w odchylenie rozdyma też pas, więc w dzień granice są za szerokie. W kroku ${stepNo('sezon')} damy każdej godzinie doby własny środek.`,
    formulas: (s, env) => formulasAt(2, s, env), apply: go(2),
  },
  {
    id: 'sezon', title: 'Progi sezonowe: osobny środek dla każdej godziny',
    what: (s, env) => {
      const n = seasonNumbers(s, env), o = oldNumbers(s, env);
      return `Zamiast jednego środka liczymy ${fmtInt(H_DAY)}, po jednym dla każdej godziny doby: środek o ${PEAK_HOUR}:00 = średnia ze wszystkich ${fmtInt(BASE_DAYS)} wartości o ${PEAK_HOUR}:00 = ${fmtMs(n.c20)} ms. Razem to [[profil dobowy]] z okresu bazowego (linia środka). Rozrzut liczymy z odchyleń każdej godziny od środka jej godziny, jeden wspólny dla całej doby: ${fmtFixed(n.s3, 2)} ms zamiast ${fmtFixed(o.sd, 2)} ms.\n\nGranica = środek tej godziny ± k × rozrzut to [[próg sezonowy]] (seasonal threshold). Przy k = ${fmtNum(K_OLD)} pas ma ± ${fmtMs(n.half)} ms i faluje razem z rytmem. ` +
        (n.n === 0 ? 'W tym tygodniu nie ma żadnego alarmu.' : `W tym tygodniu: ${alarmsTxt(n.n)}.`);
    },
    why: `Odejmujemy to, co przewidywalne (rytm, jak w rozkładzie na składniki z lekcji 10.1), i progujemy to, co zostaje. Rozrzut spadł, bo rytm przestał udawać szum, a granice są wąskie tam, gdzie trzeba. W kroku ${stepNo('ile')} policzymy, ile alarmów taki próg daje średnio, gdy nic się nie dzieje.`,
    formulas: (s, env) => formulasAt(3, s, env), apply: go(3),
  },
  {
    id: 'ile', title: 'Ile fałszywych alarmów daje próg', predict: predictAlarms,
    what: `Gdy w Arenie nic się nie dzieje, odchylenie godziny od jej środka to sam szum: [[rozkład normalny]] wokół zera. Szansa, że szum wyjdzie ponad ${fmtNum(K_OLD)} rozrzuty w górę, to ${fmtFixed(tailShown(K_OLD), 6)}; tyle samo w dół. Każda z ${fmtInt(H_WEEK)} godzin to osobne sprawdzenie, więc:\n\noczekiwane [[fałszywy alarm|fałszywe alarmy]] = liczba sprawdzeń × 2 × szansa wyjścia ponad k = ${fmtInt(H_WEEK)} × 2 × ${fmtFixed(tailShown(K_OLD), 6)} = ${fmtFixed(E_OLD, 3)} na tydzień.\n\nPrzy k = ${fmtNum(K_FINAL)}: ${fmtInt(H_WEEK)} × 2 × ${fmtFixed(tailShown(K_FINAL), 6)} = ${fmtFixed(E_FINAL, 3)}.`,
    why: (s, env) => `${fmtPct(2 * tailShown(K_OLD), 2)} na jedno sprawdzenie brzmi niewinnie, ale ${fmtInt(H_WEEK)} sprawdzeń w tygodniu robi z tego prawie ${fmtInt(Math.ceil(E_OLD))} alarmów. To ten sam mechanizm co [[co najmniej raz]] w lekcji 2.6 i alarmy z lekcji 2.7. Liczba alarmów w tym tygodniu (${fmtInt(runAt(s, env, 4).a.alarms.length)}) to jedno losowanie; wzór mówi, ile wypada średnio. W kroku ${stepNo('budzet')} odwrócimy rachunek: z budżetu policzymy próg.`,
    formulas: (s, env) => formulasAt(4, s, env), apply: go(4),
  },
  {
    id: 'budzet', title: `Próg na budżet „${fmtInt(BUDGET)} na tydzień”`, controls: ['k'],
    what: (s, env) => {
      const k = kOf(env), n = runAt(s, env, 5).a.alarms.length;
      return `Zespół zniesie najwyżej ${fmtInt(BUDGET)} fałszywy alarm tygodniowo. Odwracamy wzór: szansa na sprawdzenie = budżet / liczba sprawdzeń = ${fmtInt(BUDGET)} / ${fmtInt(H_WEEK)} = ${fmtFixed(PER_CHECK, 6)}, po połowie na każdą stronę: ${fmtInt(BUDGET)} / ${fmtInt(2 * H_WEEK)} = ${fmtFixed(PER_SIDE, 6)}. Tak mały ogon rozkładu normalnego zaczyna się ok. ${fmtFixed(K_EXACT, 2)} rozrzutu od środka.\n\nSuwak „próg k” przesuwa granice. Przy k = ${fmtFixed(k, 2)}: ${fmtInt(H_WEEK)} × 2 × ${fmtFixed(tailShown(k), 6)} = ${fmtFixed(expectedShown(k), 3)} fałszywego alarmu na tydzień; w tym tygodniu ${n === 0 ? 'nie ma żadnego alarmu' : `${verbFor(n, 'wypadł', 'wypadły', 'wypadło')} ${alarmsTxt(n)}`}.`;
    },
    why: `Próg wynika z tego, ile fałszywych alarmów zespół zniesie, a nie z „magicznych” ${fmtNum(K_OLD)} albo ${fmtNum(K_FINAL)} odchyleń. Uwaga: środki i rozrzut z ${fmtInt(BASE_WEEKS)} tygodni są same oszacowane, więc w symulacji wychodzi trochę więcej, ok. ${fmtNum(SIM_ESTIMATED)} alarmu tygodniowo. W kroku ${stepNo('odporny')} zajmiemy się tym, z czego liczymy rozrzut.`,
    formulas: (s, env) => formulasAt(5, s, env), apply: go(5),
  },
  {
    id: 'odporny', title: 'Incydent w okresie bazowym', controls: ['k', 'incydent'],
    what: (s, env) => {
      const r = robustNumbers(s, env);
      const robust = `Zamiast średniej i odchylenia bierzemy medianę każdej godziny i odporny rozrzut: ${fmtNum(MAD_SHOWN, 4)} × [[mad|MAD]] = ${fmtNum(MAD_SHOWN, 4)} × ${fmtFixed(r.madS, 4)} = ${fmtFixed(r.rob, 2)} ms, połowa pasa ${fmtFixed(r.k, 2)} × ${fmtFixed(r.rob, 2)} = ${fmtMs(r.halfRob)} ms. To ten sam rozrzut, co w [[odporny wynik z|odpornym wyniku z]] (robust z-score).`;
      return incOf(env)
        ? `Włączamy incydent w okresie bazowym: dzień ${fmtInt(INCIDENT_DAY)}, ${fmtInt(INCIDENT_HOURS)} godzin po ${fmtSigned(INCIDENT_SIZE)} ms (pomarańczowe kropki w miniaturze). Rozrzut z odchylenia rośnie do ${fmtFixed(r.sSd, 2)} ms, więc połowa pasa to ${fmtFixed(r.k, 2)} × ${fmtFixed(r.sSd, 2)} = ${fmtMs(r.halfSd)} ms (przerywane linie).\n\n${robust}`
        : `Incydent jest wyłączony: rozrzut z odchylenia wynosi ${fmtFixed(r.sSd, 2)} ms, a odporny ${fmtFixed(r.rob, 2)} ms. Bez incydentu oba sposoby dają podobne liczby.\n\n${robust}`;
    },
    why: `Okres bazowy prawie zawsze zawiera jakiś incydent. Kilka skrajnych godzin zawyża odchylenie, granice się rozsuwają i karta traci czułość: to [[maskowanie]] z lekcji 1.6. Mediana i MAD prawie się nie ruszają, więc dalej liczymy odpornie. W kroku ${stepNo('cusum')} zajmiemy się małą zmianą, której pojedyncza godzina nie pokaże.`,
    formulas: (s, env) => formulasAt(6, s, env), apply: go(6),
  },
  {
    id: 'cusum', title: 'Mała trwała zmiana: karta CUSUM', predict: predictFirst, controls: ['k', 'incydent', 'pogorszenie'],
    what: (s, env) => {
      const k = kOf(env), c = cusumNumbers(s, env), n = runAt(s, env, 7).a;
      const intro = `[[karta CUSUM|Karta CUSUM]] (CUSUM chart) zbiera małe nadwyżki: suma górna teraz = większe z (0, suma górna przed chwilą + odchylenie w rozrzutach − ${fmtNum(CUSUM_K)}); suma dolna tak samo w dół. Alarm, gdy suma przekroczy ${fmtNum(CUSUM_H)}. [[średni czas do alarmu|Średni czas do alarmu]] (average run length) mówi, ile godzin mija średnio do alarmu.`;
      if (!shiftOf(env)) return `${intro}\n\nPogorszenie jest wyłączone. Bez zmiany fałszywy alarm karty CUSUM przychodzi średnio co ${fmtInt(ARL0)} godzin, czyli ${fmtInt(H_WEEK)} / ${fmtInt(ARL0)} = ${fmtFixed(CUS_WEEK, 3)} na tydzień. W tym tygodniu karta progowa dała ${alarmsTxt(n.alarms.length)}, a karta CUSUM ${alarmsTxt(n.cusum.alarms.length)}.`;
      return `${intro}\n\nWłączamy pogorszenie o ${STEP_TXT} od ${hourName(STEP_HOUR)}: to ${fmtNum(SHIFT_SD)} rozrzut szumu. Karta progowa (k = ${fmtFixed(k, 2)}): po zmianie godzina musi przekroczyć granicę już tylko o ${fmtFixed(k, 2)} − ${fmtNum(SHIFT_SD)} = ${fmtFixed(k - SHIFT_SD, 2)} rozrzutu, a to zdarza się z szansą ${fmtFixed(upperChance(k), 4)}. Z dolną granicą razem ${fmtFixed(thrChance(k), 4)}, więc karta średnio czeka 1 / ${fmtFixed(thrChance(k), 4)} = ${fmtFixed(thrArl(k), 1)} godziny. Suma górna rośnie średnio o ${fmtNum(SHIFT_SD)} − ${fmtNum(CUSUM_K)} = ${fmtNum(GROWTH)} na godzinę i dochodzi do ${fmtNum(CUSUM_H)} po ok. ${fmtNum(CUSUM_H)} / ${fmtNum(GROWTH)} = ${fmtNum(HOURS_GUESS)} godzinach; dokładny rachunek daje średnio ${fmtFixed(ARL1, 1)}.\n\nW tym losowaniu ${afterTxt(c.thr, 'karta progowa')}, a karta CUSUM ${c.cus === null ? 'nie zaalarmowała do końca tygodnia' : `po ${fmtCountCase(c.cus, 'godzinie', 'godzinach')}`}.`;
    },
    why: `Małej zmiany pojedyncza godzina nie pokaże: przesunięcie o ${fmtNum(SHIFT_SD)} rozrzut ginie w szumie. Pokaże ją suma wielu godzin, jak wygładzanie z lekcji 10.3, tylko z jawnym progiem i policzonym budżetem: bez zmiany karta CUSUM daje średnio ${fmtFixed(CUS_WEEK, 3)} fałszywego alarmu tygodniowo. Test CUSUM z lekcji 8.G6 ocenia cały szereg wstecz; karta CUSUM alarmuje na żywo, godzina po godzinie. W kroku ${stepNo('odpowiedz')} złożymy regułę dla dyżurnych.`,
    formulas: (s, env) => formulasAt(7, s, env), apply: go(7),
    animate: {
      duration: 3, lead: 'Rysujemy sumy CUSUM godzina po godzinie.',
      frame: (prev, next, t, env) => (t <= 0 ? view(prev, env) : t >= 1 ? view(next, env) : sceneAt(7, next, env, ease(t))),
    },
  },
  {
    id: 'odpowiedz', title: 'Odpowiedź',
    what: (s, env) => {
      const c = cusumNumbers(s, env, 8);
      return `Reguła dla dyżurnych: progi sezonowe (środek dla każdej godziny doby) z odpornym rozrzutem z ${fmtInt(BASE_WEEKS)} tygodni. Wzór dla znanego środka i rozrzutu obiecuje przy k = ${fmtNum(K_FINAL)} i karcie CUSUM (luz ${fmtNum(CUSUM_K)}, próg ${fmtNum(CUSUM_H)}): ${fmtFixed(E_FINAL, 3)} + ${fmtFixed(CUS_WEEK, 3)} = ${fmtFixed(BOTH_WEEK, 3)} fałszywego alarmu tygodniowo. Środek i rozrzut z ${fmtInt(BASE_WEEKS)} tygodni są jednak tylko oszacowane, a mediana i MAD są mniej dokładne niż średnia i odchylenie. W symulacji ta reguła daje ok. ${fmtFixed(SIM_RULE_THR, 2)} + ${fmtFixed(SIM_RULE_CUS, 2)} = ${fmtFixed(SIM_RULE_SUM, 2)} alarmu tygodniowo, czyli ponad budżet. Mieszczą się w nim próg k = ${fmtFixed(K_RULE, 2)} i próg sumy ${fmtNum(CUSUM_H_RULE)}: w symulacji ok. ${fmtFixed(SIM_FINAL_THR, 2)} + ${fmtFixed(SIM_FINAL_CUS, 2)} = ${fmtFixed(SIM_FINAL_SUM, 2)} tygodniowo.\n\nPogorszenie o ${fmtNum(STEP_SIZE)} ms karta CUSUM z progiem sumy ${fmtNum(CUSUM_H_RULE)} łapie wtedy średnio po ok. ${fmtCountCase(Math.round(ARL_RULE), 'godzinie', 'godzinach')}, a nie po ${fmtCountCase(MISSED_DAYS, 'dniu', 'dniach')}.` +
        (shiftOf(env) ? ` W tym losowaniu karta CUSUM ${c.cus === null ? 'nie zaalarmowała do końca tygodnia' : `zaalarmowała po ${fmtCountCase(c.cus, 'godzinie', 'godzinach')}`}.` : '');
    },
    why: `Rachunek zakłada niezależne godziny i znany rozrzut. Z oszacowanego okresu bazowego (zwłaszcza z MAD, który z tej samej liczby godzin szacuje rozrzut mniej dokładnie niż odchylenie) wychodzi więcej alarmów: sprawdź budżet akcją w piaskownicy i w razie potrzeby wydłuż okres bazowy. Ile alarmów będzie prawdziwych, zależy od tego, jak często zdarzają się prawdziwe problemy: to [[częstość bazowa]] z lekcji 2.7 (zadanie 2).`,
    formulas: (s, env) => formulasAt(8, s, env), apply: go(8),
  },
];

const lesson: Lesson<State> = {
  id: '10.6', title: 'Jak ustawić alarm, którego dyżurni nie wyłączą?', part: 10, level: 'rdzeń', requires: ['2.7'], defaultSeed: DEFAULT_SEED_106,
  question: `Co godzinę system sprawdza średni czas klatki w Arenie i alarmuje, gdy wartość odbiega od średniej o więcej niż ${fmtNum(K_OLD)} odchylenia. Dyżurni dostają ok. ${fmtInt(Math.round(SE.total))} alarmów tygodniowo, prawie zawsze wieczorem, i przestali na nie reagować. W zeszłym tygodniu przegapili prawdziwe pogorszenie o ${fmtNum(STEP_SIZE)} ms, które trwało ${fmtCount(MISSED_DAYS, 'dzień', 'dni', 'dni')}.\n\n**Jak ustawić próg, żeby fałszywy alarm zdarzał się najwyżej raz w tygodniu, i jak przy tym nie przegapić małej, trwałej zmiany?**`,
  params: [
    { id: 'k', label: 'próg k', help: 'Ile rozrzutów od środka leżą granice.', kind: 'slider', default: K_BUDGET, min: 2, max: 4, step: 0.05, format: (v) => fmtFixed(v, 2) },
    { id: 'incydent', label: `incydent w dniu ${fmtInt(INCIDENT_DAY)} (${fmtInt(INCIDENT_HOURS)} godzin ${fmtSigned(INCIDENT_SIZE)} ms)`, kind: 'toggle', default: true },
    { id: 'pogorszenie', label: `pogorszenie ${STEP_TXT} od ${hourName(STEP_HOUR)}`, kind: 'toggle', default: true },
  ],
  setup, steps, view, sandbox, traps, tasks, sheet,
};
export default lesson;
