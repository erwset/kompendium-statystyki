import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { BASE_CHANCE, DEFAULTS, EXPORT_LATE, MECHS, N, drawDay, outcome, type Day, type MechId, type Settings } from './model';
import { HW_NAME, MECH_NAME, sceneOf, shiftText, valueText } from './scene';

export interface SandboxState { day: Day; mech: MechId; set: Settings }

export function settingsOf(env: Env): Settings {
  const p = env.params;
  const hw = Number(p.klasa);
  return {
    loss: Number(p.strata ?? DEFAULTS.loss * 100) / 100,
    reach: Number(p.brama ?? DEFAULTS.reach),
    tilt: Number(p.nachylenie ?? DEFAULTS.tilt),
    exportMin: Number(p.eksport ?? DEFAULTS.exportMin),
    picks: Number(p.chwile ?? DEFAULTS.picks),
    hwClass: hw === 0 || hw === 1 ? hw : 2,
    combo: p.dwa === true,
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'mech', label: 'Mechanizm', kind: 'choice', default: 'logi', options: MECHS.map((m) => ({ value: m, label: MECH_NAME[m] })) },
    { id: 'strata', label: 'Utrata logów sesji z awarią', kind: 'slider', default: DEFAULTS.loss * 100, min: 0, max: 100, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'brama', label: 'Minuta dotarcia do strefy', kind: 'slider', default: DEFAULTS.reach, min: 0, max: 30, step: 1, format: (v) => `${fmtInt(v)} min` },
    { id: 'nachylenie', label: 'Nachylenie samodoboru', kind: 'slider', default: DEFAULTS.tilt, min: 0, max: 3, step: 0.1, format: (v) => fmtFixed(v, 1) },
    { id: 'eksport', label: 'Eksport po premierze', kind: 'slider', default: DEFAULTS.exportMin, min: 10, max: 600, step: 10, format: (v) => `${fmtInt(v)} min` },
    { id: 'chwile', label: 'Liczba chwil inspekcji', kind: 'slider', default: DEFAULTS.picks, values: [60, 240, 720, 1440, 5000], format: (v) => fmtInt(v) },
    { id: 'klasa', label: 'Sprzęt w nagraniach QA', kind: 'choice', default: String(DEFAULTS.hwClass), options: HW_NAME.map((h, k) => ({ value: String(k), label: h })) },
    { id: 'dwa', label: 'Dwa mechanizmy naraz (dołóż utratę logów)', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const m = String(env.params.mech);
    return { day: drawDay(env), mech: (MECHS as string[]).includes(m) ? (m as MechId) : 'logi', set: settingsOf(env) };
  },
  view: (d, env) => sceneOf(d.day, outcome(d.day, d.mech, d.set, env), d.set),
  readouts: (d, env): Readout[] => {
    const o = outcome(d.day, d.mech, d.set, env);
    const inspect = d.mech === 'inspekcja';
    return [
      { label: o.crashMode ? 'prawda: odsetek awarii' : 'prawda: średnia długość', text: valueText(o, o.truth), value: o.truth, tag: 'prawda' },
      { label: o.crashMode ? 'w tabeli: odsetek awarii' : 'w tabeli: średnia długość', text: valueText(o, o.seen), value: o.seen, tag: 'obraz', strong: true },
      { label: 'przesunięcie (obraz − prawda)', text: shiftText(o) },
      { label: inspect ? 'sesje trafione choć raz' : 'sesje w tabeli', text: `${fmtPct(o.keptCount / N, 1)} z ${fmtInt(N)} sesji`, value: o.keptCount / N },
      { label: inspect ? 'liczebność (trafienia)' : 'liczebność', text: inspect ? fmtCount(o.den, 'trafienie', 'trafienia', 'trafień') : fmtCount(o.den, 'sesja', 'sesje', 'sesji'), value: o.den },
    ];
  },
  intro: `Wybierz mechanizm i ruszaj jego suwakiem; pozostałe suwaki go nie dotyczą. Sprawdź dwie rzeczy. Obcięcie albo cenzurowanie przy eksporcie ${fmtInt(EXPORT_LATE)} min po premierze: przesunięcie prawie znika. Samodobór przy nachyleniu 0: przesunięcie spada do szumu losowania (zwykle poniżej minuty), choć odpowiada nadal ok. ${fmtPct(BASE_CHANCE)} graczy. Przełącznik „Dwa mechanizmy naraz” dokłada utratę logów (suwak „Utrata logów sesji z awarią”) do wybranego mechanizmu — spróbuj z próbą wygodną.`,
};
