/** Lekcja 12.7 — piaskownica: dwa światy Tunelu, skupisko, tłum, koperty, woksele i poprawka. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env } from '../../engine/types';
import { BASE, TUNNEL_K, makeWorld, rowOf, type Config, type Correction, type World } from './model';
import { bledow, ciText, radiiText, rateText, sceneOf, wokseli, zoneTable } from './scene';

export const configOf = (env: Env): Config => ({
  timeK: Number(env.params.czas), rateK: Number(env.params.tempo), sessions: Number(env.params.sesje),
  clusterN: Number(env.params.skupisko), spread: Number(env.params.rozrzut), crowd: Number(env.params.tlum), side: Number(env.params.bok),
});

export const sandbox: Demo<{ w: World }> = {
  params: [
    { id: 'widok', label: 'Widok', kind: 'choice', default: 'arena', options: [{ value: 'stacja', label: 'cała Stacja' }, { value: 'arena', label: 'Arena (3D)' }] },
    { id: 'czas', label: 'Mnożnik czasu w Tunelu', kind: 'slider', default: BASE.timeK, min: 1, max: 5, step: 1, format: (v) => `×${fmtInt(v)}` },
    { id: 'tempo', label: 'Mnożnik tempa błędów w Tunelu', kind: 'slider', default: BASE.rateK, min: 1, max: 5, step: 1, format: (v) => `×${fmtInt(v)}` },
    { id: 'skupisko', label: 'Błędy skupiska na schodach', kind: 'slider', default: BASE.clusterN, min: 0, max: 50, step: 5, format: (v) => fmtInt(v) },
    { id: 'rozrzut', label: 'Rozrzut skupiska', kind: 'slider', default: BASE.spread, min: 0.1, max: 1.5, step: 0.1, format: (v) => `${fmtNum(v, 1)} m` },
    { id: 'tlum', label: 'Udział tłumu przy tablicy', kind: 'slider', default: BASE.crowd, min: 0, max: 0.9, step: 0.025, format: (v) => fmtPct(v, 1) },
    { id: 'sesje', label: 'Liczba sesji', kind: 'slider', default: BASE.sessions, min: 100, max: 1000, step: 100, format: (v) => fmtInt(v) },
    { id: 'koperta', label: 'Koperta', kind: 'choice', default: 'obie', options: [{ value: 'rownomierna', label: 'równomierna' }, { value: 'ruch', label: 'z ruchu' }, { value: 'obie', label: 'obie' }] },
    { id: 'bok', label: 'Bok woksela', kind: 'slider', default: BASE.side, min: 0.5, max: 2, values: [0.5, 1, 2], format: (v) => `${fmtNum(v, 1)} m` },
    { id: 'poprawka', label: 'Poprawka', kind: 'choice', default: 'bh', options: [{ value: 'none', label: 'brak' }, { value: 'bonferroni', label: 'Bonferroni' }, { value: 'bh', label: 'Benjamini–Hochberg' }] },
  ],
  init: (env) => ({ w: makeWorld(env, configOf(env)) }),
  view: ({ w }, env) => {
    if (env.params.widok === 'stacja') {
      return sceneOf({ w, mode: 'station', vol: 1, rate: 1, ci: true, plane: true, table: zoneTable(w.week.rows, ['naM3', 'tempo', 'przedzial', 'rr'], ['tunel']), caption: 'Lewy słupek: błędy na m³; prawy: na godzinę obecności z przedziałem 95%. Płaszczyzna: średnie tempo w Stacji.' });
    }
    const k = String(env.params.koperta);
    return sceneOf({ w, mode: 'arena', controls: 1, chart: { r: -1, uni: k !== 'ruch', mot: k !== 'rownomierna' }, voxels: String(env.params.poprawka) as Correction,
      caption: 'Wykres: linia wyniku = błędy, przerywane = koperta równomierna, ciągłe niebieskie = koperta z ruchu. Jasne sześciany: p < 0,05 bez poprawki; obwódka: po wybranej poprawce.' });
  },
  readouts: ({ w }, env) => {
    const t = rowOf(w.week, 'tunel'), a = rowOf(w.week, 'arena'), q = w.ratio, pop = String(env.params.poprawka) as Correction;
    return [
      { label: 'Tunel: na m³ / na godzinę', text: `${fmtFixed(t.perVolume, 3)} / ${rateText(t.rateShown)} (${ciText(t.lo, t.hi)})`, value: t.rateShown, tag: 'tunel' },
      { label: 'Arena: na godzinę, ryzyko względne', text: `${rateText(a.rateShown)} (${ciText(a.lo, a.hi)}), ${fmtFixed(a.rr, 2)}`, value: a.rateShown, tag: 'arena' },
      { label: 'Iloraz temp Tunelu tydzień do tygodnia', text: q.ok ? `${fmtFixed(q.shown, 2)} (${ciText(q.lo, q.hi)})` : `brak (zero błędów w jednym z tygodni)`, value: q.shown, strong: true },
      { label: 'Ponad kopertą równomierną', text: radiiText(w.ripley.aboveUni) },
      { label: 'Ponad kopertą z ruchu', text: radiiText(w.ripley.aboveMot), strong: true },
      { label: 'Gorące woksele: bez poprawki / po wybranej', text: `${wokseli(w.vox.hot.none.length)} / ${fmtInt(w.vox.hot[pop].length)} (z ${fmtInt(w.vox.cells.length)} testów)`, value: w.vox.hot[pop].length },
      { label: 'Błędy w Arenie', text: bledow(w.vox.n) },
    ];
  },
  intro: `Sprawdź: „Tunel bardziej awaryjny” (tempo ×${fmtInt(TUNNEL_K)}, czas ×1) i „Tunel bardziej zatłoczony” (czas ×${fmtInt(TUNNEL_K)}, tempo ×1) dają podobną liczbę błędów w Tunelu — rozróżnia je dopiero tempo na godzinę. Ustaw skupisko na 0 i porównaj obie koperty. Zmieniaj ziarno (pole „Ziarno” pod sceną).`,
};

