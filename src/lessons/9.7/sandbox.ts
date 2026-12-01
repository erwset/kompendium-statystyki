/** Piaskownica 9.7: własny świat sektorów, losowa połowa, widok sektorów albo tydzień 1 × tydzień 2, akcja „1 000 tygodni”. */
import { fmtFixed, fmtInt, fmtNum, NO_VALUE } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { mean } from '../../stats/describe';
import { worstZonesTruth, type WorstZonesConfig } from '../../world';
import { BETWEEN, K, MU, N, NOISE, STREAM_HALF, STREAM_SAND, STREAM_WORLD, groupOf, makeWorld, randomHalf, reliability, restOf, type World } from './model';
import { L_SCATTER, L_STEPS, f2, histogramScene, r2, s2, scatterScene, sectorScene, shownGroup } from './scene';

export const SAND_WEEKS = 1000;
const CHUNK = 100;

interface Sand {
  cfg: WorstZonesConfig;
  /** Ile najgorszych zażądano (przed przycięciem do liczby sektorów − 1). */
  asked: number;
  w: World;
  w2: number[];
  treated: number[];
  /** „Poprawa” wybranych w kolejnych tygodniach przy efekcie 0 (akcja). */
  hist: number[] | null;
}

function cfgOf(env: Env): { cfg: WorstZonesConfig; asked: number } {
  const zones = Number(env.params.sektory), asked = Number(env.params.najgorsze);
  return { asked, cfg: { zones, meanMs: MU, betweenSd: Number(env.params.rozrzut), noiseSd: Number(env.params.szum), worstCount: Math.min(asked, zones - 1), fixEffectMs: Number(env.params.efekt) } };
}

const half = (env: Env): boolean => env.params.polowa === true;
/** Oczekiwana zmiana wybranych ze wzoru: regresja do średniej + efekt naprawy × część naprawionych. */
function expectedChange(s: Sand, withEffect: boolean): number {
  const t = worstZonesTruth({ ...s.cfg, fixEffectMs: 0 }), k = s.cfg.worstCount;
  return t.expectedWorstChange + (withEffect ? s.cfg.fixEffectMs * (s.treated.length / k) : 0);
}

export const sandbox: Demo<Sand> = {
  params: [
    { id: 'sektory', label: 'liczba sektorów', kind: 'slider', default: N, min: 20, max: 200, step: 10, format: (v) => fmtInt(v) },
    { id: 'najgorsze', label: 'ile najgorszych', kind: 'slider', default: K, min: 1, max: 30, step: 1, format: (v) => fmtInt(v) },
    { id: 'rozrzut', label: 'rozrzut prawdziwy', kind: 'slider', default: BETWEEN, min: 0, max: 4, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'szum', label: 'szum tygodnia', kind: 'slider', default: NOISE, min: 0, max: 4, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'efekt', label: 'prawdziwy efekt naprawy', kind: 'slider', default: 0, min: -3, max: 0, step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'prawda', label: 'pokaż prawdę', kind: 'toggle', default: false },
    { id: 'polowa', label: 'losowa połowa naprawiona', kind: 'toggle', default: false },
    { id: 'widok', label: 'widok', kind: 'choice', default: 'sektory', options: [{ value: 'sektory', label: 'sektory' }, { value: 'punkty', label: 'tydzień 1 × tydzień 2' }] },
  ],
  init: (env) => {
    const { cfg, asked } = cfgOf(env), w = makeWorld(cfg, env.rng(STREAM_WORLD));
    if (half(env)) {
      const h = randomHalf(w, env.rng(STREAM_HALF), cfg.fixEffectMs);
      return { cfg, asked, w, w2: h.w2, treated: h.treated, hist: null };
    }
    return { cfg, asked, w, w2: w.w2.map((v, i) => (w.worst.includes(i) ? v + cfg.fixEffectMs : v)), treated: [...w.worst], hist: null };
  },
  view: (s, env) => {
    if (s.hist) {
      const e = expectedChange(s, false);
      return histogramScene(s.hist, e, `„Poprawa” ${fmtInt(s.cfg.worstCount)} najgorszych w ${fmtInt(s.hist.length)} tygodniach bez żadnej naprawy. Pomarańczowa kreska: oczekiwanie bez losowania (prawda świata).`);
    }
    const w: World = { ...s.w, w2: s.w2 };
    if (env.params.widok === 'punkty') return scatterScene({ w, L: L_SCATTER, caption: 'Każdy punkt to sektor: tydzień 1 w poziomie, tydzień 2 w pionie.' });
    const control = s.w.worst.filter((i) => !s.treated.includes(i));
    return sectorScene({
      w, L: L_STEPS, week2: 1, outline: half(env) ? control : s.w.worst, outline2: half(env) ? s.treated : undefined, truth: env.params.prawda === true,
      caption: half(env) ? 'Mocne obwódki: wybrane bez naprawy. Słabe obwódki: wylosowane do naprawy.' : 'Obwódki: najgorsze w tygodniu 1, wszystkie dostają naprawę.',
    });
  },
  readouts: (s, env) => {
    const rel = reliability(s.cfg.betweenSd, s.cfg.noiseSd), w: World = { ...s.w, w2: s.w2 }, g = shownGroup(w, s.w.worst), rest = shownGroup(w, restOf(s.w)); // te same zaokrąglenia co w krokach
    const out: Readout[] = [
      { label: 'rzetelność (wzór)', text: fmtFixed(rel, 2), value: rel },
      { label: `wybrane (${fmtInt(s.cfg.worstCount)}${s.asked > s.cfg.worstCount ? ', przycięte do liczby sektorów − 1' : ''}): tydzień 1`, text: `${f2(g.m1)} ms`, value: g.m1 },
      { label: 'wybrane: tydzień 2', text: `${f2(g.m2)} ms`, value: g.m2 },
      { label: 'zmiana wybranych', text: `${s2(g.change)} ms`, value: g.change, tag: 'wybrane', strong: true },
      { label: 'oczekiwana zmiana (prawda świata, bez losowania)', text: `${s2(expectedChange(s, true))} ms`, value: expectedChange(s, true) },
      { label: 'zmiana reszty sektorów', text: `${s2(rest.change)} ms`, value: rest.change },
    ];
    if (half(env)) {
      const control = s.w.worst.filter((i) => !s.treated.includes(i));
      if (s.treated.length > 0) {
        const t = shownGroup(w, s.treated), c = shownGroup(w, control), d = r2(t.change - c.change);
        out.push({ label: 'naprawione − nienaprawione (zmiany)', text: `${s2(d)} ms`, value: d, tag: 'naprawione', strong: true });
      } else out.push({ label: 'naprawione − nienaprawione (zmiany)', text: `${NO_VALUE} (potrzeba co najmniej 2 wybranych)` });
    }
    if (s.hist) {
      const sorted = [...s.hist].sort((a, b) => a - b), q = (p: number): number => sorted[Math.round(p * (sorted.length - 1))];
      out.push({ label: `średnia „poprawa” z ${fmtInt(s.hist.length)} tygodni`, text: `${s2(mean(s.hist))} ms`, value: mean(s.hist) });
      out.push({ label: 'środkowe 90% tygodni', text: `od ${s2(q(0.05))} do ${s2(q(0.95))} ms` });
    }
    return out;
  },
  actions: [{
    id: 'tygodnie', label: `${fmtInt(SAND_WEEKS)} tygodni`,
    *run(s, env) {
      const r = env.rng(STREAM_SAND), hist: number[] = [], cfg = { ...s.cfg, fixEffectMs: 0 };
      while (hist.length < SAND_WEEKS) {
        for (let i = 0; i < CHUNK; i++) { const w = makeWorld(cfg, r.fork()); hist.push(groupOf(w, w.worst).change); }
        if (hist.length < SAND_WEEKS) yield { ...s, hist: [...hist] };
      }
      return { ...s, hist };
    },
    progress: (s) => (s.hist ? s.hist.length / SAND_WEEKS : 0),
  }],
  intro: `Ustaw świat sektorów i patrz na „zmianę wybranych” przy efekcie naprawy 0. Szum 0 wyłącza powrót, rozrzut prawdziwy 0 robi z całego rankingu czysty szum. Przełącz „losowa połowa naprawiona” i porównaj ostatni odczyt z prawdziwym efektem. Akcja „${fmtInt(SAND_WEEKS)} tygodni” powtarza wybór i pomiar wiele razy przy efekcie 0.`,
};
