/**
 * Piaskownica 12.2: te same dane co w krokach (ziarno, strumienie), wszystkie sposoby łączenia, limit, bok komórki,
 * mapa czasu / interakcji / tempa, próg obecności i przełącznik „licz czas AFK w mianowniku tempa”.
 */
import { fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout, SceneSpec } from '../../engine/types';
import { rateCI } from '../../stats/estimate';
import {
  AFK_HOURS,
  CELL,
  MODES,
  N_SESSIONS,
  SANDBOX_CAPS,
  THRESHOLD_MIN,
  ZONE_NAMES,
  argMaxAll,
  combinedMap,
  eventMaps,
  hoursOf,
  planGrid,
  zoneNo,
  type Mode,
} from './model';
import { MODE_LABEL, ZONE_LOC, belowThreshold, capLabel, eventView, legendLabel, mapScene, pct, rateView, sesji, timeView } from './scene';

export interface SandboxState {
  sessions: number;
  afkHours: number;
  mode: Mode;
  cap: number;
  cell: number;
  map: 'czas' | 'zdarzenia' | 'tempo';
  prog: number;
  withAfk: boolean;
  top: boolean;
}

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) ? Number(v) : d);

function read(env: Env): SandboxState {
  const p = env.params;
  const map = p.mapa === 'zdarzenia' || p.mapa === 'tempo' ? p.mapa : 'czas';
  return {
    sessions: num(p.sesje, N_SESSIONS),
    afkHours: num(p.afk, AFK_HOURS),
    mode: MODES.includes(p.laczenie as Mode) ? (p.laczenie as Mode) : 'suma',
    cap: num(p.limit, 0),
    cell: num(p.bok, CELL),
    map,
    prog: num(p.prog, THRESHOLD_MIN),
    withAfk: p.afkWTempie !== false,
    top: p.zGory === true,
  };
}

const worldOpts = (d: SandboxState) => ({ sessions: d.sessions, afkHours: d.afkHours, cell: d.cell });

function view(d: SandboxState, env: Env): SceneSpec {
  const o = worldOpts(d);
  if (d.map === 'czas') {
    const m = combinedMap(env, d.mode, d.cap, o);
    return mapScene(timeView(m, d.mode, false, d.cell), { top: d.top, caption: `Mapa czasu: ${MODE_LABEL[d.mode]}, ${capLabel(d.cap)}. Obwódka: jedna sesja ma ponad połowę wartości komórki.` });
  }
  if (d.map === 'zdarzenia') return mapScene(eventView(env, o), { top: d.top, caption: 'Mapa interakcji: liczba zdarzeń w komórce.' });
  return mapScene(rateView(env, d.prog, { ...o, withAfk: d.withAfk }), {
    top: d.top,
    caption: `Mapa tempa: interakcje na godzinę obecności${d.withAfk ? '' : ' (bez czasu sesji AFK)'}.`,
    extraLabels: [legendLabel(`szary kikut: obecność poniżej ${fmtInt(d.prog)} min`)],
  });
}

function readouts(d: SandboxState, env: Env): Readout[] {
  const o = worldOpts(d);
  const m = combinedMap(env, d.mode, d.cap, o);
  const out: Readout[] = ZONE_NAMES.map((name, k) => ({
    label: d.mode === 'obecnosc' ? `${name}: sesji, które zajrzały` : `${name}: udział czasu`,
    text: pct(m.zoneValues[k]),
    value: m.zoneValues[k],
    ...(k === 3 ? { tag: 'taras', strong: true } : {}),
  }));
  out.push({ label: 'wkład sesji AFK w mapę', text: d.afkHours > 0 ? pct(m.afkShare) : 'brak sesji AFK', ...(d.afkHours > 0 ? { value: m.afkShare } : {}), tag: 'afk', strong: true });
  const { zone } = planGrid(d.cell);
  const best = argMaxAll(m.topShare, (c) => zone[c] >= 0);
  if (best.length > 0) out.push({ label: 'największa dominacja sesji w komórce', text: `${pct(m.topShare[best[0]])} (${ZONE_LOC[zone[best[0]]]})`, tag: 'dominacja' });
  const ev = eventMaps(env, { ...o, withAfk: d.withAfk });
  for (const k of [2, 1, 5, 3]) {
    const hours = hoursOf(ev.zoneSamples[k]);
    if (!(hours > 0)) {
      out.push({ label: `tempo ${ZONE_LOC[k]}`, text: 'brak obecności' });
      continue;
    }
    const ci = rateCI(ev.zoneEvents[k], hours);
    // tempo Tarasu to ułamek jednej interakcji — dwa miejsca, jak w pułapce „nudny Taras”
    const dg = k === zoneNo('taras') ? 2 : 1;
    out.push({ label: `tempo ${ZONE_LOC[k]} [na godz.]`, text: `${fmtFixed(ci.estimate, dg)} (${fmtPct(0.95)}: ${fmtFixed(ci.lower, dg)}–${fmtFixed(ci.upper, dg)})`, tag: 'tempo' });
  }
  out.push({ label: `komórki poniżej progu ${fmtInt(d.prog)} min`, text: fmtInt(belowThreshold(env, d.prog, { ...o, withAfk: d.withAfk })), value: belowThreshold(env, d.prog, { ...o, withAfk: d.withAfk }) });
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'sesje', label: 'Liczba zwykłych sesji', kind: 'slider', default: N_SESSIONS, values: [10, 20, 30, 60, 100, 200, 300], scale: 'log', format: (v) => sesji(v) },
    { id: 'afk', label: 'Długość sesji AFK', help: '0 h = bez sesji AFK.', kind: 'slider', default: AFK_HOURS, min: 0, max: 16, step: 1, format: (v) => `${fmtInt(v)} h` },
    { id: 'laczenie', label: 'Sposób łączenia map sesji', kind: 'choice', default: 'suma', options: MODES.map((m) => ({ value: m, label: MODE_LABEL[m] })) },
    { id: 'limit', label: 'Limit na sesję', kind: 'choice', default: '0', options: SANDBOX_CAPS.map((c) => ({ value: String(c), label: c > 0 ? `${fmtInt(c)} próbek` : 'bez limitu' })) },
    { id: 'bok', label: 'Bok komórki', kind: 'choice', default: String(CELL), options: [1, 2, 4].map((c) => ({ value: String(c), label: `${fmtInt(c)} m` })) },
    { id: 'mapa', label: 'Mapa', kind: 'choice', default: 'czas', options: [{ value: 'czas', label: 'czas' }, { value: 'zdarzenia', label: 'interakcje' }, { value: 'tempo', label: 'tempo' }] },
    { id: 'prog', label: 'Próg obecności', kind: 'slider', default: THRESHOLD_MIN, min: 0, max: 20, step: 1, format: (v) => `${fmtInt(v)} min` },
    { id: 'afkWTempie', label: 'Licz czas AFK w mianowniku tempa', kind: 'toggle', default: true },
    { id: 'zGory', label: 'Widok z góry', kind: 'toggle', default: false },
  ],
  init: (env) => read(env),
  view,
  readouts,
  intro: 'Te same dane co w krokach. Do sprawdzenia: ustaw długość sesji AFK na 0 h. Suma, „na sesję” i „każda sesja tyle samo” dają wtedy ten sam kształt, bo wszystkie sesje mają tyle samo próbek; różnice wracają, gdy sesje mają różną długość. Potem włącz mapę tempa, ustaw próg 0 min i patrz, która komórka wygrywa.',
};
