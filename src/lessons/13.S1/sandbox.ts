/** Lekcja 13.S1 — piaskownica: cały świat studium na suwakach, odczyty wszystkich metod i pokrycie w wielu światach. */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  BASE_CONFIG, COVER_WORLDS, STREAM_COVER, analyze, coverageStep, drawWorld, truthOf, type Coverage, type World, type WorldConfig,
} from './model';
import { lookOf, mainScene } from './scene';

export interface SandboxState { world: World; cover: Coverage | null }
export function cfgOf(env: Env): WorldConfig {
  const p = env.params;
  return {
    build: Number(p.efekt ?? BASE_CONFIG.build), trend: Number(p.trend ?? BASE_CONFIG.trend), strongAfter: Number(p.mocny ?? BASE_CONFIG.strongAfter),
    trendArenaOnly: p.trendArena === true, holPromoOther: p.holPromo === true, weeks: Number(p.tygodnie ?? BASE_CONFIG.weeks),
  };
}
const f2 = (x: number): string => fmtFixed(x, 2);
const range = (i: { lower: number; upper: number }): string => `od ${f2(i.lower)} do ${f2(i.upper)} ms`;

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'efekt', label: 'Efekt buildu [ms]', kind: 'slider', default: BASE_CONFIG.build, min: -2, max: 0.5, step: 0.1, format: (v) => `${fmtNum(v, 1)} ms` },
    { id: 'trend', label: 'Trend [ms na dzień]', kind: 'slider', default: BASE_CONFIG.trend, min: -0.05, max: 0.02, step: 0.005, format: (v) => fmtFixed(v, 3) },
    { id: 'mocny', label: 'Udział mocnego sprzętu po', kind: 'slider', default: BASE_CONFIG.strongAfter, min: 0.3, max: 0.5, step: 0.05, format: (v) => fmtPct(v),
      help: 'O tyle samo maleje udział słabego sprzętu.' },
    { id: 'trendArena', label: 'Trend tylko w Arenie', kind: 'toggle', default: false, help: 'Łamie założenie równoległych trendów.' },
    { id: 'holPromo', label: 'Hol dostaje promocję w innym tempie', kind: 'toggle', default: false, help: 'W Holu udział mocnego sprzętu rośnie o połowę mniej.' },
    { id: 'tygodnie', label: 'Długość okien [tygodnie]', kind: 'slider', default: BASE_CONFIG.weeks, values: [2, 4], format: (v) => fmtInt(v) },
    { id: 'surowo', label: 'Surowe średnie (bez wyrównania składu)', kind: 'toggle', default: false },
  ],
  init: (env) => ({ world: drawWorld(env, cfgOf(env)), cover: null }),
  view: (s, env) => mainScene(s.world, { ...lookOf(7, env.params.surowo === true), stage: -1 }, truthOf(s.world.cfg),
    'Kropki i odczyty: dane z tego losowania. Wodospad: wartości oczekiwane przy bieżących suwakach.'),
  readouts: (s) => {
    const a = analyze(s.world), t = truthOf(s.world.cfg);
    const out: Readout[] = [
      { label: 'naiwnie (Arena po − przed)', text: `${f2(a.naive)} ms`, value: a.naive },
      { label: 'Arena w składzie sprzed', text: `${f2(a.adjChange)} ms`, value: a.adjChange },
      { label: 'przerwany szereg: skok', text: `${f2(a.its.est)} ms`, value: a.its.est },
      { label: 'przerwany szereg: przedział', text: range(a.its) },
      { label: 'Hol surowo / w składzie sprzed', text: `${f2(a.holNaive)} / ${f2(a.holAdj)} ms` },
      { label: 'różnica w różnicach na surowych średnich', text: `${f2(a.didRaw)} ms`, value: a.didRaw },
      { label: 'różnica w różnicach w składzie sprzed', text: `${f2(a.did)} ms`, value: a.did, tag: 'wynik', strong: true },
      { label: 'różnica w różnicach: przedział', text: range(a.didCI) },
      { label: 'prawda: efekt buildu (tylko w symulacji)', text: `${f2(t.build)} ms`, value: t.build },
    ];
    if (s.cover) {
      const c = s.cover, pc = (k: number): string => `${fmtInt(k)} z ${fmtInt(c.done)}`;
      out.push(
        { label: 'pokrycie prawdy: test naiwny', text: pc(c.naive) },
        { label: 'pokrycie prawdy: przerwany szereg', text: pc(c.its) },
        { label: 'pokrycie prawdy: różnica w różnicach', text: pc(c.did) },
      );
    }
    return out;
  },
  actions: [{
    id: 'swiaty', label: `${fmtInt(COVER_WORLDS)} światów`,
    *run(s, env) {
      const rng = env.rng(STREAM_COVER), cfg = s.world.cfg;
      let acc: Coverage = { done: 0, naive: 0, its: 0, did: 0 };
      while (acc.done < COVER_WORLDS) {
        acc = coverageStep(cfg, rng, acc, 10);
        if (acc.done < COVER_WORLDS) yield { ...s, cover: acc };
      }
      return { ...s, cover: acc };
    },
    progress: (s) => (s.cover ? s.cover.done / COVER_WORLDS : 0),
  }],
  intro: `Suwaki zmieniają świat (efekt buildu, trend, skład), a ziarno (pole „Ziarno” pod sceną) zmienia tylko szum. Ustaw efekt buildu na 0: naiwna różnica dalej będzie wyraźnie ujemna. Włącz „Trend tylko w Arenie”, a różnica w różnicach zacznie się mylić. Akcja „${fmtInt(COVER_WORLDS)} światów” liczy, jak często przedział każdej metody obejmuje prawdziwy efekt buildu.`,
};
