import { fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import {
  DT_LIMIT, FLICKER_DT, FLICKER_EVERY, FLICKER_FPS, FLICKER_FRAMES, FLICKER_HZ, FLICKER_NEAREST, FLICKER_SECONDS, FREQ, HELIX_SECONDS,
  STREAM_JITTER, TRAP_JITTER, TURN, directionCounts, flickerAlias, flickerMeans, flickerPoints, flickerValues, rangeOf, replayTurns, revPerSample, sampleTimes,
} from './model';
import { chartScene, fDeg, fDt, fHz, fLim, fMs, fRev, turnsChart } from './scene';

// ───────────────────────────── pułapka 1: dokładnie dwa razy ─────────────────────────────

const twiceDemo: Demo<{ times: number[]; jitter: boolean }> = {
  params: [{ id: 'drzenie', label: `Drżenie zegara ± ${fDt(TRAP_JITTER)} s`, kind: 'toggle', default: false }],
  init: (env) => {
    const jitter = env.params.drzenie === true || env.params.drzenie === 1;
    return { jitter, times: sampleTimes(DT_LIMIT, HELIX_SECONDS, jitter ? TRAP_JITTER : 0, env.rng(STREAM_JITTER)) };
  },
  view: (s) => turnsChart(FREQ, s.times, { replay: true, caption: `Zapis co ${fLim(DT_LIMIT)} s: każda próbka ${fDeg(revPerSample(FREQ, DT_LIMIT) * TURN)}° dalej.` }),
  readouts: (s) => {
    const c = directionCounts(replayTurns(FREQ, s.times));
    return [
      { label: 'obrót między próbkami (bez drżenia)', text: `${fRev(revPerSample(FREQ, DT_LIMIT))} obrotu = ${fDeg(revPerSample(FREQ, DT_LIMIT) * TURN)}°` },
      { label: 'kroki odtworzenia w prawo', text: fmtInt(c.right), value: c.right, tag: 'odtworzenie' },
      { label: 'kroki odtworzenia w lewo', text: fmtInt(c.left), value: c.left, tag: 'odtworzenie', strong: true },
    ];
  },
};

// ───────────────────────────── pułapka 2: migotanie ─────────────────────────────

const FLICKER = flickerValues();
const flickerDemo: Demo<{ mean: boolean }> = {
  params: [{ id: 'srednia', label: `Średnia z okna ${fmtNum(FLICKER_DT)} s zamiast punktu`, kind: 'toggle', default: false }],
  init: (env) => ({ mean: env.params.srednia === true || env.params.srednia === 1 }),
  view: (s) => {
    const dense: [number, number][] = Array.from(FLICKER, (v, i) => [i / FLICKER_FPS, v]);
    const pts: [number, number][] = (s.mean ? flickerMeans(FLICKER) : flickerPoints(FLICKER)).map((p) => [p.t, p.v]);
    return chartScene({
      x: [0, FLICKER_SECONDS], y: [14, 22], xTicks: 6, yTicks: 4, yFmt: (v) => fmtInt(v), yTitle: 'czas klatki [ms]',
      lines: [{ key: 'gra', pts: dense, color: 'ink', width: 1, opacity: 0.45, tags: ['prawda'] }, { key: 'zapis', pts, color: 'orange', width: 3, tags: ['zapis'] }],
      dots: [{ key: 'z', pts, color: 'orange', tags: ['zapis'] }],
      legend: [{ key: 'gra', text: `każda klatka (${fmtInt(FLICKER_FPS)} na sekundę)`, color: 'ink' }, { key: 'zapis', text: s.mean ? `średnia z okna co ${fmtNum(FLICKER_DT)} s` : `zapis punktowy co ${fmtNum(FLICKER_DT)} s`, color: 'orange' }],
      caption: s.mean ? 'Średnia z okna: fala prawie znika.' : `Zapis punktowy: wolna fala, której w grze nie ma.`,
    });
  },
  readouts: (s) => {
    const r = rangeOf((s.mean ? flickerMeans(FLICKER) : flickerPoints(FLICKER)).map((p) => p.v));
    return [{ label: 'zapisane wartości', text: `od ${fMs(r.lo)} do ${fMs(r.hi)} ms`, value: r.hi - r.lo, strong: true }];
  },
};

const halfRev = revPerSample(FREQ, DT_LIMIT);
export const traps: Trap[] = [
  {
    id: '5.13-t-dwa-razy',
    title: 'Dokładnie dwa razy wystarczy',
    claim: `„Karuzela ma ${fHz(FREQ)} Hz, więc próbkuję z częstością ${fHz(2 * FREQ)} Hz i mam spokój.”`,
    body: `Przy częstości ${fHz(2 * FREQ)} Hz odstęp wynosi 1 / ${fHz(2 * FREQ)} = ${fLim(DT_LIMIT)} s, a każda próbka leży ${fRev(halfRev)} obrotu, czyli ${fDeg(halfRev * TURN)}°, dalej. Obie drogi po okręgu są równie długie: odtwarzacz nie ma podstaw, by wybrać kierunek. Nasz odtwarzacz przy dokładnie ${fDeg(halfRev * TURN)}° wybiera umownie drogę w lewo, więc bez drżenia karuzela kręci się wstecz z tą samą prędkością. Wystarczy drobne drżenie zegara (± ${fDt(TRAP_JITTER)} s), a kierunek przełącza się z próbki na próbkę. Reguła Nyquista mówi „ponad dwa razy”, nie „dokładnie dwa razy”.`,
    watch: 'Włącz drżenie zegara i patrz na pomarańczową linię: zamiast skręcać w jedną stronę, szarpie raz w górę, raz w dół. Odczyty liczą kroki w prawo i w lewo.',
    demo: twiceDemo,
    fix: { lessonId: '5.16', text: 'drżenie zegara i nierówne odstępy' },
  },
  {
    id: '5.13-t-pomijam',
    title: 'Szybkich zmian nie potrzebuję, więc ich nie zapisuję',
    claim: `„Migotanie czasu klatki co ${fmtInt(FLICKER_EVERY)} klatki mnie nie interesuje. Zapis co ${fmtNum(FLICKER_DT)} s wystarczy do rytmów sekundowych.”`,
    body: `Przy ${fmtInt(FLICKER_FPS)} klatkach na sekundę migotanie co ${fmtInt(FLICKER_EVERY)} klatki ma częstotliwość ${fmtInt(FLICKER_FPS)} / ${fmtInt(FLICKER_EVERY)} = ${fmtNum(FLICKER_HZ)} Hz. Zapis punktowy co ${fmtNum(FLICKER_DT)} s to ${fmtNum(1 / FLICKER_DT)} Hz. Najbliższa wielokrotność ${fmtNum(1 / FLICKER_DT)} Hz to ${fmtNum(1 / FLICKER_DT)} × ${fmtNum(FLICKER_NEAREST * FLICKER_DT)} = ${fmtNum(FLICKER_NEAREST)} Hz, więc pozorna częstotliwość to ${fmtNum(FLICKER_NEAREST)} − ${fmtNum(FLICKER_HZ)} = ${fmtNum(flickerAlias)} Hz: na wykresie pojawia się wolna fala co 1 / ${fmtNum(flickerAlias)} = ${fmtNum(1 / flickerAlias, 1)} s, której w grze nie ma. Szybka zmiana nie znika z rzadkiego zapisu — przebiera się za wolną. Średnia z każdego okna ${fmtNum(FLICKER_DT)} s (${fmtInt(FLICKER_FPS * FLICKER_DT)} klatek) uśrednia migotanie przed zapisem i fala prawie znika.`,
    watch: `Porównaj zapis punktowy ze średnią z okna. Wykres obejmuje ${fmtInt(FLICKER_SECONDS)} s, czyli ${fmtInt(FLICKER_FRAMES)} klatek.`,
    demo: flickerDemo,
    fix: { lessonId: '10.3', text: 'wygładzanie szeregu i jego opóźnienie' },
  },
];
