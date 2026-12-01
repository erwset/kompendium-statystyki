/** Lekcja 5.15 — piaskownica: sesja z dwiema strefami, obie metody liczenia, zapis co klatkę albo co 0,1 s. */
import { fmtInt, fmtNum } from '../../engine/format';
import type { Demo, LabelItem, Readout } from '../../engine/types';
import { FRAME_FACTOR } from '../../world';
import {
  ARENA_MS, ARENA_S, EMPTY_SUMS, INTERVAL_S, REAL_SESSIONS_SANDBOX, type RealCheck, type RealSums, STREAM_REAL, type Session, TARAS_MS, addRealSession, realOf, session,
} from './model';
import { CAM, fFps, fMean, fSec, pct, shareChart, timelineActors } from './scene';

export interface SandboxState { sess: Session; weighted: boolean; sums: RealSums; real: RealCheck | null }

const HW_LABELS = ['słaby', 'średni', 'mocny'];
export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'arenaMin', label: 'Czas w Arenie', kind: 'slider', default: ARENA_S / 60, min: 0, max: 10, step: 0.5, format: (v) => `${fmtNum(v, 1)} min` },
    { id: 'msA', label: 'Czas klatki w Arenie', kind: 'slider', default: ARENA_MS, min: 5, max: 50, step: 1, format: (v) => `${fmtInt(v)} ms` },
    { id: 'msT', label: 'Czas klatki na Tarasie', kind: 'slider', default: TARAS_MS, min: 5, max: 50, step: 1, format: (v) => `${fmtInt(v)} ms` },
    { id: 'hw', label: 'Klasa sprzętu', help: 'Mnoży czas klatki w obu strefach.', kind: 'choice', default: '1',
      options: FRAME_FACTOR.map((f, i) => ({ value: String(i), label: `${HW_LABELS[i]} (× ${fmtNum(f, 2)})` })) },
    { id: 'weighted', label: 'Pokaż wynik ważony czasem', kind: 'toggle', default: true },
    { id: 'interval', label: `Zapis co ${fmtNum(INTERVAL_S, 1)} s zamiast co klatkę`, kind: 'toggle', default: false },
  ],
  init: (env) => {
    const f = FRAME_FACTOR[Number(env.params.hw ?? '1')] ?? 1;
    const sess = session(Number(env.params.arenaMin ?? ARENA_S / 60) * 60, Number(env.params.msA ?? ARENA_MS) * f, Number(env.params.msT ?? TARAS_MS) * f, env.params.interval === true ? 'interval' : 'frame');
    return { sess, weighted: env.params.weighted !== false, sums: EMPTY_SUMS, real: null };
  },
  view: (d) => {
    const labels: LabelItem[] = [];
    const actors = [...timelineActors(d.sess, { rates: true }, labels), ...shareChart(d.sess, d.weighted, 1, 1, labels)];
    actors.push({ kind: 'labels', id: 'podpisy', items: labels });
    return { camera: CAM, actors, caption: d.sess.mode === 'frame' ? 'Zapis co klatkę: gęstość kresek zależy od czasu klatki.' : `Zapis co ${fmtNum(INTERVAL_S, 1)} s: kreski równo, każdy wiersz to ta sama porcja czasu.` };
  },
  readouts: (d) => {
    const s = d.sess, out: Readout[] = [
      { label: 'wiersze: Arena / Taras', text: `${fmtInt(s.rowsA)} / ${fmtInt(s.rowsT)}` },
      { label: 'czas w Arenie po wierszach', text: fSec(s.rowTimeA), value: s.rowTimeA, tag: 'wiersze' },
      { label: 'czas w Arenie ważony czasem', text: fSec(s.wTimeA), value: s.wTimeA, tag: 'czas', strong: d.weighted },
      { label: 'czas na Tarasie po wierszach', text: fSec(s.rowTimeT), value: s.rowTimeT, tag: 'wiersze' },
      { label: 'czas na Tarasie ważony czasem', text: fSec(s.wTimeT), value: s.wTimeT, tag: 'czas' },
      { label: 'średni czas klatki po wierszach', text: fMean(s.meanMsRows), value: s.meanMsRows, tag: 'wiersze' },
      { label: 'średni czas klatki ważony czasem', text: fMean(s.meanMsTime), value: s.meanMsTime, tag: 'czas' },
      { label: 'średnia z kolumny fps', text: fFps(s.meanFpsRows), value: s.meanFpsRows },
      { label: 'FPS sesji (klatki / czas)', text: fFps(s.fpsSession), value: s.fpsSession, strong: true },
    ];
    if (d.real) out.push({ label: `realistyczne sesje (${fmtInt(d.real.sessions)}): Arena po wierszach / ważona / prawda`, text: `${pct(d.real.rowShare)} / ${pct(d.real.timeShare)} / ${pct(d.real.truthShare)}` });
    return out;
  },
  actions: [{
    id: 'realne', label: `Sprawdź na ${fmtInt(REAL_SESSIONS_SANDBOX)} realistycznych sesjach`,
    run: function* (d, env) {
      const rng = env.rng(STREAM_REAL + 1);
      let sums = EMPTY_SUMS;
      for (let k = 0; k < REAL_SESSIONS_SANDBOX; k++) {
        sums = addRealSession(sums, rng.fork());
        if (k < REAL_SESSIONS_SANDBOX - 1) yield { ...d, sums, real: realOf(sums) };
      }
      return { ...d, sums, real: realOf(sums) };
    },
    progress: (d) => d.sums.n / REAL_SESSIONS_SANDBOX,
  }],
  intro: `Zmieniaj czasy klatek i czas w Arenie. Sprawdź dwa przypadki: równe czasy klatek w obu strefach (obie metody dają to samo) i zapis co ${fmtNum(INTERVAL_S, 1)} s (udział wierszy = udział czasu). Przycisk akcji liczy udział Areny na realistycznych trajektoriach (średni sprzęt, klatki z szumem); wynik zależy od ziarna.`,
};
