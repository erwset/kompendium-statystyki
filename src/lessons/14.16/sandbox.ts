import { fmtCount, fmtInt } from '../../engine/format';
import type { Demo, Env } from '../../engine/types';
import { D_AUC, EXPORT_DELAY, MAX_DELAY, MAX_VARIANTS, REPEATS, TEST_SIZE, VARIANTS, boundAuc, makeRun, repeatWinners, round, shown, type ModelKind, type Run, type Settings, type SplitKind } from './model';
import { fa, featureBars, sceneOf } from './scene';

export interface SandState { s: Settings; variants: number; run: Run; bound: number; winners: number[] | null }
const CHUNK = 40;

export function settingsOf(env: Env): Settings {
  const p = env.params;
  return { email: p.email === true, gap: p.gap === true, delay: Number(p.delay ?? EXPORT_DELAY), split: String(p.split ?? 'wiersze') as SplitKind, model: String(p.model ?? 'sasiedzi') as ModelKind };
}

export const sandbox: Demo<SandState> = {
  params: [
    { id: 'email', label: 'Cecha „e-mail Wróć”', kind: 'toggle', default: true },
    { id: 'gap', label: 'Cecha „dni bez sesji w dniu eksportu”', kind: 'toggle', default: false },
    { id: 'delay', label: 'Opóźnienie eksportu', help: 'O ile dni po odcięciu policzono „dni bez sesji”. Działa po włączeniu cechy „dni bez sesji w dniu eksportu”. Przy 0 dniach ta cecha przestaje przeciekać.', kind: 'slider', default: EXPORT_DELAY, min: 0, max: MAX_DELAY, step: 1, format: (v) => fmtCount(v, 'dzień', 'dni', 'dni') },
    { id: 'split', label: 'Podział', kind: 'choice', default: 'wiersze', options: [{ value: 'wiersze', label: 'po wierszach' }, { value: 'gracze', label: 'po graczach' }, { value: 'czas', label: 'po czasie' }] },
    { id: 'model', label: 'Model', kind: 'choice', default: 'sasiedzi', options: [{ value: 'sasiedzi', label: 'sąsiedzi (k najbliższych)' }, { value: 'logit', label: 'regresja logistyczna' }] },
    { id: 'variants', label: 'Warianty wybierane na teście', kind: 'slider', default: VARIANTS, min: 1, max: MAX_VARIANTS, step: 1, format: (v) => fmtInt(v) },
    { id: 'testSize', label: 'Wielkość testu (do wyboru wariantów)', kind: 'slider', default: TEST_SIZE, min: 200, max: 5000, step: 100, format: (v) => `${fmtInt(v)} graczy` },
  ],
  init: (env) => {
    const s = settingsOf(env), variants = Number(env.params.variants ?? VARIANTS);
    return { s, variants, run: makeRun(env, s, variants, Number(env.params.testSize ?? TEST_SIZE)), bound: round(boundAuc(), D_AUC), winners: null };
  },
  view: (d) => sceneOf({
    features: featureBars(d.s.email ? 'wyciek' : 'wylaczony', d.s.gap ? d.s.delay : null), split: d.s.split,
    bars: { test: shown(d.run), deploy: d.run.deploy, bound: d.bound }, bound: d.bound,
    hist: d.winners ? { winners: d.winners, truth: d.run.deploy } : undefined,
    caption: d.winners ? `Pokaz idei: ${fmtInt(d.winners.length)} razy ${fmtCount(d.variants, 'wariant', 'warianty', 'wariantów')} o prawdziwym AUC jak po wdrożeniu; słupki histogramu to zwycięzcy na teście.`
      : 'Słupek „test” = AUC zmierzone na teście + przewaga zwycięzcy z wariantów.',
  }),
  readouts: (d) => [
    { label: 'AUC na teście (z wyborem wariantu)', text: fa(shown(d.run)), value: shown(d.run), tag: 'test', strong: true },
    { label: 'w tym przewaga zwycięzcy', text: fa(d.run.sel.bonus), value: d.run.sel.bonus, tag: 'test' },
    { label: 'AUC po wdrożeniu', text: fa(d.run.deploy), value: d.run.deploy, tag: 'wdrozenie', strong: true },
    { label: 'różnica', text: fa(round(shown(d.run) - d.run.deploy, D_AUC)), value: round(shown(d.run) - d.run.deploy, D_AUC) },
    { label: 'granica możliwości', text: fa(d.bound), value: d.bound, tag: 'granica' },
    ...(d.winners ? [{ label: 'średni zwycięzca na teście', text: fa(d.winners.reduce((a, b) => a + b, 0) / d.winners.length), value: d.winners.reduce((a, b) => a + b, 0) / d.winners.length, tag: 'zwyciezcy' }] : []),
  ],
  actions: [{
    id: 'powtorz', label: `Powtórz ${fmtInt(REPEATS)} razy`,
    run: function* (d, env) {
      const all = repeatWinners(env, d.run.deploy, d.run.sel.se, d.variants);
      for (let k = CHUNK; k < all.length; k += CHUNK) yield { ...d, winners: all.slice(0, k) };
      return { ...d, winners: all };
    },
    progress: (d) => (d.winners ? d.winners.length / REPEATS : 0),
  }],
  intro: `Ustawienia startowe to model z raportu: e-mail włączony, podział po wierszach, najlepszy z ${fmtInt(VARIANTS)} wariantów. Wyłączaj przecieki po kolei i patrz, jak słupek testu zbliża się do słupka wdrożenia. Porównaj „sąsiadów” z regresją logistyczną przy podziale po wierszach. Przycisk „Powtórz ${fmtInt(REPEATS)} razy” losuje wyniki zwycięzcy na teście (bez uczenia wariantów: każdy wariant to jedno losowanie z dzwonu o błędzie standardowym testu). Ziarno zmienisz w polu „Ziarno” pod sceną.`,
};
