/**
 * Lekcja 5.16 — piaskownica: schemat zapisu (co krok / przy ruchu / przy ruchu + puls), krok, próg ruchu, puls,
 * drżenie zegara, czas faktyczny albo planowany; odczyty: wiersze, najdłuższy odstęp, droga z zapisu, błąd udziałów, błąd prędkości.
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Env, ParamDef, Readout } from '../../engine/types';
import { CHECK_S, DEFAULT_CFG, cfgOf, heartbeatFlags, longestSilence, plannedSpeedError, rowsFor, statsOf, type Cfg, type Scheme } from './model';
import { sessionScene, sharesTable, speedScene } from './scene';

const SCHEMES: Array<{ value: Scheme; label: string }> = [
  { value: 'okresowo', label: 'co ustalony krok' },
  { value: 'ruch', label: 'przy ruchu' },
  { value: 'puls', label: 'przy ruchu + puls' },
];
const s = (v: number): string => `${fmtNum(v)} s`;
const params: ParamDef[] = [
  { id: 'schemat', label: 'Schemat', kind: 'choice', default: DEFAULT_CFG.scheme, options: SCHEMES },
  { id: 'krok', label: 'Krok zapisu okresowego', kind: 'slider', default: DEFAULT_CFG.step, values: [0.05, 0.1, 0.25, 0.5, 1, 2, 3, 5], format: s, help: 'Dotyczy schematu „co ustalony krok”.' },
  { id: 'prog', label: 'Próg ruchu', kind: 'slider', default: DEFAULT_CFG.move, values: [0, 0.1, 0.25, 0.5, 1, 2, 3], format: (v) => `${fmtNum(v)} m`, help: `Dotyczy zapisu przy ruchu. Klient sprawdza położenie co ${s(CHECK_S)}.` },
  { id: 'puls', label: 'Puls (bicie serca)', kind: 'slider', default: DEFAULT_CFG.beat, values: [1, 2, 5, 10, 20, 30], format: s, help: 'Dotyczy schematu „przy ruchu + puls”.' },
  { id: 'drzenie', label: 'Drżenie zegara', kind: 'slider', default: DEFAULT_CFG.jitter, values: [0, 0.02, 0.05, 0.1, 0.2], format: s, help: 'Dotyczy zapisu okresowego.' },
  { id: 'planowany', label: 'Zapisz czas planowany zamiast faktycznego', kind: 'toggle', default: false, help: 'Dotyczy zapisu okresowego z drżeniem zegara.' },
  { id: 'widok', label: 'Widok', kind: 'choice', default: 'sesja', options: [{ value: 'sesja', label: 'sesja i udziały stref' }, { value: 'predkosci', label: 'prędkości odcinków' }] },
];

interface D { seed: number; cfg: Cfg; planned: boolean; speeds: boolean }
const num = (env: Env, id: string, fallback: number): number => {
  const v = Number(env.params[id]);
  return Number.isFinite(v) ? v : fallback;
};
function init(env: Env): D {
  const scheme = (['okresowo', 'ruch', 'puls'] as const).find((x) => x === env.params.schemat) ?? DEFAULT_CFG.scheme;
  return {
    seed: env.seed,
    cfg: cfgOf(scheme, { step: num(env, 'krok', DEFAULT_CFG.step), move: num(env, 'prog', DEFAULT_CFG.move), beat: num(env, 'puls', DEFAULT_CFG.beat), jitter: num(env, 'drzenie', DEFAULT_CFG.jitter) }),
    planned: env.params.planowany === true,
    speeds: env.params.widok === 'predkosci',
  };
}

export const sandbox: Demo<D> = {
  params,
  init,
  view: (d) => {
    const track = rowsFor(d.seed, d.cfg), st = statsOf(d.seed, track), c = d.cfg;
    if (d.speeds) {
      const planned = d.planned && c.scheme === 'okresowo';
      return speedScene(d.seed, track, c.step, c.scheme === 'okresowo'
        ? `Prędkość każdego odcinka z zapisu co ${s(c.step)}${planned ? ': fioletowa linia dzieli odległość przez planowany odstęp' : ': z faktycznych chwil wierszy'}.`
        : 'Przy zapisie przy zmianie nie ma czasu planowanego: prędkość liczymy z faktycznych chwil wierszy.', planned);
    }
    const silence = c.scheme === 'okresowo' ? undefined : longestSilence(track);
    return sessionScene({
      seed: d.seed, track, rows: st.rows, maxGap: st.maxGap, table: sharesTable(st), silence,
      flags: c.scheme === 'puls' ? heartbeatFlags(track, c.move) : undefined, legendBeat: c.scheme === 'puls',
      caption: c.scheme === 'okresowo' ? `Zapis co ${s(c.step)}.` : c.scheme === 'ruch' ? `Zapis przy ruchu o co najmniej ${fmtNum(c.move)} m.` : `Zapis przy ruchu o co najmniej ${fmtNum(c.move)} m i puls co ${s(c.beat)}.`,
    });
  },
  readouts: (d): Readout[] => {
    const track = rowsFor(d.seed, d.cfg), st = statsOf(d.seed, track), c = d.cfg;
    const out: Readout[] = [
      { label: 'wierszy', text: fmtInt(st.rows), value: st.rows, tag: 'wiersze', strong: true },
      { label: 'najdłuższy odstęp', text: `${fmtFixed(st.maxGap, 2)} s`, value: st.maxGap },
      { label: 'droga z zapisu / prawdziwa', text: fmtFixed(st.ratio, 3), value: st.ratio },
      { label: 'błąd udziałów z liczby wierszy', text: `${fmtFixed(st.errRows, 1)} punktu procentowego`, value: st.errRows },
      { label: 'błąd udziałów ważony czasem', text: `${fmtFixed(st.errTime, 1)} punktu procentowego`, value: st.errTime },
    ];
    if (c.scheme !== 'okresowo') out.push({ label: 'typowy błąd prędkości odcinka', text: 'nie dotyczy (zapis nie ma czasu planowanego)' });
    else {
      const rms = d.planned ? plannedSpeedError(track, c.step).rms : 0;
      out.push({ label: `typowy błąd prędkości odcinka (czas ${d.planned ? 'planowany' : 'faktyczny'})`, text: `${fmtFixed(rms * 100, 1)}%`, value: rms });
    }
    return out;
  },
  intro: `Wybierz schemat i zmieniaj jego ustawienia; ziarno sesji zmienisz w polu „Ziarno” pod sceną. Ustaw „Próg ruchu” na 0: zapis przy ruchu zapisuje wtedy wiersz przy każdym sprawdzeniu położenia, czyli co ${s(CHECK_S)}. Włącz „Zapisz czas planowany zamiast faktycznego” przy zapisie okresowym z drżeniem zegara i widokiem „prędkości odcinków”.`,
};
