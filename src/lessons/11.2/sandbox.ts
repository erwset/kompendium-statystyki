import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import type { Demo, Env, ParamDef } from '../../engine/types';
import { DEFAULT_WORLD, STREAM_SERIES, type SubId, type World, type WorldCfg, type WorldNumbers, makeWorld, subLineOf, worldNumbers } from './model';
import { CAM_OBLIQUE, domainOf, worldScene } from './scene';

export const SUB_LABELS: Record<SubId, string> = { srednia: 'średnia przed', tydzien: 'ostatni tydzień przed', linia: 'przedłużona linia z rytmem' };
const d = DEFAULT_WORLD;
const params: ParamDef[] = [
  { id: 'effect', label: 'Prawdziwy efekt', kind: 'slider', default: d.effect, min: -3, max: 1, step: 0.1, format: (v) => `${fmtSigned(v, 1)} ms` },
  { id: 'trend', label: 'Trend', kind: 'slider', default: d.trend, min: -0.06, max: 0.06, step: 0.01, format: (v) => `${fmtSigned(v, 2)} ms/dzień` },
  { id: 'amp', label: 'Amplituda rytmu tygodniowego', kind: 'slider', default: d.amp, min: 0, max: 2, step: 0.1, format: (v) => fmtFixed(v, 1) },
  { id: 'sd', label: 'Rozrzut szumu', kind: 'slider', default: d.sd, min: 0.1, max: 1, step: 0.1, format: (v) => `${fmtFixed(v, 1)} ms` },
  { id: 'phi', label: 'Pamięć szumu', kind: 'slider', default: d.phi, min: 0, max: 0.9, step: 0.1, format: (v) => fmtFixed(v, 1) },
  { id: 'deploy', label: 'Dzień wdrożenia', kind: 'slider', default: d.deploy, min: 14, max: 49, step: 1, format: (v) => fmtInt(v) },
  { id: 'post', label: 'Długość okna „po”', kind: 'slider', default: d.post, min: 7, max: 21, step: 1, format: (v) => `${fmtInt(v)} dni` },
  { id: 'sub', label: 'Zastępstwo', kind: 'choice', default: 'srednia', options: (Object.keys(SUB_LABELS) as SubId[]).map((value) => ({ value, label: SUB_LABELS[value] })) },
  { id: 'truth', label: 'Pokaż świat bez zmiany', kind: 'toggle', default: true, help: 'Prawda z generatora: istnieje tylko w symulacji.' },
];
export interface SandboxState { world: World; nums: WorldNumbers; line: number[]; sub: SubId; truth: boolean }
export function cfgOf(env: Env): WorldCfg {
  const p = env.params;
  return { effect: Number(p.effect), trend: Number(p.trend), amp: Number(p.amp), sd: Number(p.sd), phi: Number(p.phi), deploy: Number(p.deploy), post: Number(p.post) };
}
const f2 = (x: number): string => `${fmtFixed(x, 2)} ms`;

export const sandbox: Demo<SandboxState> = {
  params,
  init: (env) => {
    const world = makeWorld(cfgOf(env), env.rng(STREAM_SERIES)), sub = String(env.params.sub) as SubId;
    return { world, nums: worldNumbers(world, sub), line: subLineOf(world, sub), sub, truth: env.params.truth !== false };
  },
  view: (s) => {
    const w = s.world, on = s.truth ? 1 : 0;
    return worldScene({ ...w, domain: domainOf(w.observed, w.noChange, s.line) }, {
      cam: CAM_OBLIQUE, zBack: -2, backOp: 1, backPostOp: on, rungOp: on, frontMeanOp: 0, backMeanOp: 0,
      subs: [{ key: 'zast', values: s.line, opacity: 1 }], band: null, overlay: null,
      caption: s.truth ? `Przerywana linia w kolorze akcentu: zastępstwo „${SUB_LABELS[s.sub]}”. Szara przerywana: świat bez zmiany, tylko w symulacji.` : `Przerywana linia w kolorze akcentu: zastępstwo „${SUB_LABELS[s.sub]}”. Tak wygląda analiza w prawdziwych danych.`,
    }, { front: 'świat, który się wydarzył', back: s.truth ? 'świat bez zmiany (po wdrożeniu: tylko w symulacji)' : 'zastępstwo świata bez zmiany' });
  },
  readouts: (s) => [
    { label: 'efekt prawdziwy (średnia różnica pasów)', text: f2(s.nums.truth), value: s.nums.truth, tag: 'efekt' },
    { label: `efekt z zastępstwa: ${SUB_LABELS[s.sub]}`, text: f2(s.nums.sub), value: s.nums.sub, tag: 'zastepstwo', strong: true },
    { label: 'pomyłka zastępstwa', text: f2(s.nums.subError), value: s.nums.subError },
    { label: 'zmiana, która i tak by zaszła', text: f2(s.nums.drift), value: s.nums.drift, tag: 'swiat' },
  ],
  intro: `Nowe losowanie z tego samego przepisu co dane lekcji (dzienny czas klatki z trendem, rytmem tygodniowym i szumem z pamięcią). Ustaw trend na zero i porównaj zastępstwa, potem przesuwaj trend. Zmieniaj ziarno (pole „Ziarno” pod sceną), żeby zobaczyć, jak bardzo skacze zastępstwo „ostatni tydzień”. Wyłącz świat bez zmiany, żeby zobaczyć, ile wiesz w prawdziwych danych. Suwak „Prawdziwy efekt” ustawia skok w dniu wdrożenia, więc średnia różnica pasów jest mu zawsze równa.`,
};
