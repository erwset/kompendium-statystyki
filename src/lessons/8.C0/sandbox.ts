/**
 * Lekcja 8.C0 — piaskownica: losowy świat graczy zmierzonych dwa razy. Suwaki: liczba graczy, prawdziwa zmiana,
 * rozrzut graczy, korelacja przed–po; przełącznik nitek. Akcja „1 000 światów” liczy moc par i grup obok siebie.
 */
import { fmtFixed, fmtInt, fmtPct, fmtSigned } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, LiveFormula } from '../../engine/types';
import { ALPHA, STREAM_SANDBOX, STREAM_WORLDS, drawWorld, pairStats, quickP, shown, type PairStats, type WorldSettings } from './model';
import { changeText, flatLayout, levelsFor, pText, pairScene, rhoText, sdDiffText, sdText, covText, seText, tText, varText } from './scene';

export const WORLDS = 1000;
const CHUNK = 100;

interface SandboxState {
  w: WorldSettings;
  pre: number[];
  post: number[];
  st: PairStats;
  threads: boolean;
  power: { done: number; pairs: number; groups: number } | null;
}

const settingsOf = (p: Record<string, unknown>): WorldSettings => ({ n: Number(p.n), change: Number(p.zmiana), sdUnits: Number(p.rozrzut), rho: Number(p.korelacja) });

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'n', label: 'Liczba graczy', kind: 'slider', default: 12, min: 5, max: 60, step: 1, format: (v) => fmtInt(v) },
    { id: 'zmiana', label: 'Prawdziwa zmiana', kind: 'slider', default: -0.8, min: -2, max: 1, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
    { id: 'rozrzut', label: 'Odchylenie graczy', kind: 'slider', default: 3, min: 0.5, max: 5, step: 0.5, format: (v) => `${fmtFixed(v, 1)} ms` },
    { id: 'korelacja', label: 'Korelacja przed–po', kind: 'slider', default: 0.95, min: 0, max: 0.99, step: 0.01, format: (v) => fmtFixed(v, 2) },
    { id: 'nitki', label: 'Pokaż nitki', kind: 'toggle', default: true },
  ],
  init: (env) => {
    const w = settingsOf(env.params);
    const { pre, post } = drawWorld(w, env.rng(STREAM_SANDBOX));
    return { w, pre, post, st: pairStats(pre, post), threads: env.params.nitki !== false, power: null };
  },
  view: (s, env) => {
    const L = flatLayout(SCENE_AREA.piaskownica, [...s.pre, ...s.post], Math.max(...s.st.diffs.map(Math.abs)));
    return pairScene({
      pre: s.pre, post: s.post, ...levelsFor(env.rng(STREAM_SANDBOX + 10), L, s.pre, s.post, s.st.diffs),
      means: 1, grow: 1, threads: s.threads ? 1 : 0, diffs: 1, layout: L,
      caption: `Losowy świat: ${fmtInt(s.w.n)} graczy, korelacja przed–po w tym losowaniu ${rhoText(s.st.r)}.`,
    });
  },
  formulas: (s): LiveFormula[] => {
    const sh = shown(s.st);
    return [{
      result: { label: 'wariancja różnicy', value: sh.varDiff, text: fmtFixed(sh.varDiff, 3), tag: 'roznice' },
      expr: [{ label: 'wariancja przed', value: sh.varPre, text: varText(sh.varPre), tag: 'przed' }, '+', { label: 'wariancja po', value: sh.varPost, text: varText(sh.varPost), tag: 'po' }, '− 2 ×', { label: 'kowariancja przed–po', value: sh.cov, text: covText(sh.cov) }],
    }];
  },
  readouts: (s) => {
    const st = s.st;
    const out = [
      { label: 'zmiana średniej', text: `${changeText(st.change)} ms`, value: st.change },
      { label: 'odchylenie grup (przed / po)', text: `${sdText(st.sdPre)} / ${sdText(st.sdPost)} ms` },
      { label: 'odchylenie różnic', text: `${sdDiffText(st.sdDiff)} ms`, value: st.sdDiff, tag: 'roznice' },
      { label: 'korelacja przed–po', text: rhoText(st.r), value: st.r },
      { label: 'szum grup / szum par', text: `${seText(st.seGroups)} / ${seText(st.sePairs)} ms` },
      { label: 't grup / t par', text: `${tText(st.tGroups)} / ${tText(st.tPairs)}` },
      { label: 'p grup', text: pText(st.pGroups), value: st.pGroups },
      { label: 'p par', text: pText(st.pPairs), value: st.pPairs, strong: true },
    ];
    if (s.power) {
      out.push(
        { label: `moc par (${fmtInt(s.power.done)} światów)`, text: fmtPct(s.power.pairs / s.power.done, 1), value: s.power.pairs / s.power.done, strong: true },
        { label: `moc grup (${fmtInt(s.power.done)} światów)`, text: fmtPct(s.power.groups / s.power.done, 1), value: s.power.groups / s.power.done },
      );
    }
    return out;
  },
  actions: [
    {
      id: 'swiaty',
      label: `${fmtInt(WORLDS)} światów`,
      run: function* (s, env) {
        const rng = env.rng(STREAM_WORLDS);
        let pw = { done: 0, pairs: 0, groups: 0 };
        for (let i = 0; i < WORLDS; i++) {
          const d = drawWorld(s.w, rng);
          const p = quickP(d.pre, d.post);
          pw = { done: pw.done + 1, pairs: pw.pairs + (p.pairs < ALPHA ? 1 : 0), groups: pw.groups + (p.groups < ALPHA ? 1 : 0) };
          if ((i + 1) % CHUNK === 0 && i + 1 < WORLDS) yield { ...s, power: pw };
        }
        return { ...s, power: pw };
      },
      progress: (s) => (s.power ? s.power.done / WORLDS : 0),
    },
  ],
  intro: `Każde ustawienie suwaków losuje nowy świat graczy (to nie są dane z kroków; inny świat daje pole „Ziarno” pod sceną). Ustaw korelację przed–po blisko zera, a potem blisko jedynki, i porównaj odchylenie różnic z odchyleniem grup. Przycisk „${fmtInt(WORLDS)} światów” liczy, jak często każdy test wykrywa zmianę (próg ${fmtPct(ALPHA)}).`,
};
