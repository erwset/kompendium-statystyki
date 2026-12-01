import { fmtFixed, fmtInt, fmtNum, fmtSigned } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { BASE, CAMPAIGN, HOLIDAY, PROP_SHARE, RUNS, STREAM_DATA, STREAM_SANDBOX_RUNS, analyze, drawWorld, rnd, shownOf, truthOf, type Analysis, type Cfg, type Truth, type World } from './model';
import { CAM_OBLIQUE, LOOK0, Z_B, domainOf, table22, worldScene } from './scene';

interface SandboxState { w: World; a: Analysis; t: Truth; done: number; cover: number; alarm: number }
const f2 = (x: number): string => fmtFixed(x, 2), f4 = (x: number): string => fmtFixed(x, 4);

export function sandboxCfg(env: Env): { cfg: Cfg; prop: boolean } {
  const p = env.params;
  const events = [...(p.swieto !== false ? [HOLIDAY] : []), ...(p.kampania === true ? [CAMPAIGN] : [])];
  return {
    cfg: {
      ...BASE, effect: Number(p.efekt), commonTrendPerDay: Number(p.trend), treatedExtraTrendPerDay: Number(p.wlasny), controlLevel: Number(p.hol),
      noiseSd: Number(p.szum), noiseAutocorrelation: Number(p.pamiec), daysBefore: Number(p.przed), daysAfter: Number(p.po), events,
    },
    prop: p.proporcja === true,
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'efekt', label: 'Prawdziwy efekt cieni [ms]', kind: 'slider', default: -1, min: -3, max: 1, step: 0.1, format: (v) => fmtSigned(v, 1) },
    { id: 'trend', label: 'Trend wspólny [ms/dzień]', kind: 'slider', default: -0.03, min: -0.06, max: 0.06, step: 0.01, format: (v) => fmtSigned(v, 2) },
    { id: 'wlasny', label: 'Dodatkowy trend Areny [ms/dzień]', kind: 'slider', default: 0, min: -0.04, max: 0.04, step: 0.01, format: (v) => fmtSigned(v, 2) },
    { id: 'hol', label: 'Poziom Holu [ms]', kind: 'slider', default: 12.5, min: 8, max: 20, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'szum', label: 'Rozrzut szumu [ms]', kind: 'slider', default: 0.4, min: 0.1, max: 1, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'pamiec', label: 'Pamięć szumu', kind: 'slider', default: 0.3, min: 0, max: 0.8, step: 0.1, format: (v) => fmtNum(v, 1) },
    { id: 'przed', label: 'Dni przed', kind: 'slider', default: 28, min: 7, max: 42, step: 1, format: (v) => fmtInt(v) },
    { id: 'po', label: 'Dni po', kind: 'slider', default: 28, min: 7, max: 42, step: 1, format: (v) => fmtInt(v) },
    { id: 'swieto', label: 'Święto (obie strefy)', kind: 'toggle', default: true },
    { id: 'kampania', label: 'Kampania tylko w Arenie', kind: 'toggle', default: false },
    { id: 'proporcja', label: `Zmiana proporcjonalna (−${fmtNum(PROP_SHARE * 100)}% w obu strefach)`, help: 'Od dnia wdrożenia obie strefy skracają klatkę o ten sam procent (np. sterowniki) — w ms Arena traci więcej niż Hol.', kind: 'toggle', default: false },
  ],
  init: (env) => {
    const { cfg, prop } = sandboxCfg(env);
    const w = drawWorld(env.rng(STREAM_DATA), cfg, prop);
    return { w, a: analyze(w), t: truthOf(cfg, prop), done: 0, cover: 0, alarm: 0 };
  },
  view: (s, env) => {
    const sh = shownOf(s.a), p = env.params;
    return worldScene(
      { w: s.w, domain: domainOf(s.w.arena, s.w.hol, s.w.noChange), holiday: p.swieto !== false, campaign: p.kampania === true },
      { ...LOOK0, cam: CAM_OBLIQUE, meansOp: 1, copyLift: 1, copyZ: Z_B, copyOp: 1, backMeansOp: 1, truthOp: 1, overlay: table22(sh), caption: 'Przód: Arena, środek: Hol, tył: przeniesiony Hol (akcent) i prawda z generatora (szara, tylko w symulacji).' },
      [`luka przed ${f2(sh.gb)} ms`, `luka po ${f2(sh.ga)} ms`],
    );
  },
  readouts: (s) => {
    const sh = shownOf(s.a), gapShown = rnd(rnd(s.a.arenaSlope, 4) - rnd(s.a.holSlope, 4), 4);   // jak w kroku 5: z pokazanych nachyleń
    const out: Readout[] = [
      { label: 'Arena przed / po', text: `${f2(sh.tb)} / ${f2(sh.ta)} ms` },
      { label: 'Hol przed / po', text: `${f2(sh.cb)} / ${f2(sh.ca)} ms` },
      { label: 'zmiana Areny (naiwne przed/po)', text: `${f2(sh.tCh)} ms`, value: sh.tCh },
      { label: 'zmiana Holu', text: `${f2(sh.cCh)} ms`, value: sh.cCh },
      { label: 'różnica w różnicach', text: `${f2(sh.did)} ms`, value: sh.did, strong: true },
      { label: 'prawdziwy efekt (tylko w symulacji)', text: `${f2(s.t.effect)} ms`, value: s.t.effect },
      { label: 'oczekiwana różnica w różnicach', text: `${f2(s.t.did)} ms`, value: s.t.did },
      { label: 'nachylenie luki przed [ms/dzień]', text: f4(gapShown), value: gapShown },
      { label: 'przedział nachylenia 95%', text: `od ${f4(s.a.slopeLo)} do ${f4(s.a.slopeHi)}${s.a.alarm ? ' (alarm)' : ''}` },
    ];
    if (s.done > 0) out.push(
      { label: 'przedziały obejmujące prawdę', text: `${fmtInt(s.cover)} z ${fmtInt(s.done)}` },
      { label: 'alarmy sprawdzianu równoległości', text: `${fmtInt(s.alarm)} z ${fmtInt(s.done)}` },
    );
    return out;
  },
  actions: [{
    id: 'przebiegi', label: `${fmtInt(RUNS)} przebiegów`,
    *run(s, env) {
      const { cfg, prop } = sandboxCfg(env), r = env.rng(STREAM_SANDBOX_RUNS), effect = cfg.effect ?? -1;
      let cur: SandboxState = { ...s, done: 0, cover: 0, alarm: 0 };
      for (let i = 1; i <= RUNS; i++) {
        const a = analyze(drawWorld(r.fork(), cfg, prop));
        cur = { ...cur, done: i, cover: cur.cover + (a.lo <= effect && effect <= a.hi ? 1 : 0), alarm: cur.alarm + (a.alarm ? 1 : 0) };
        if (i % 10 === 0 && i < RUNS) yield cur;
      }
      return cur;
    },
    progress: (s) => s.done / RUNS,
  }],
  intro: `Zmieniaj suwaki i przełączniki, a potem uruchom „${fmtInt(RUNS)} przebiegów”: ile przedziałów obejmuje prawdziwy efekt i jak często sprawdzian równoległości alarmuje. Dodatkowy trend Areny, kampania i zmiana proporcjonalna psują założenie; patrz, jak różnica w różnicach odjeżdża od prawdziwego efektu. Akcja losuje nowe przebiegi, więc jej liczby różnią się od kroków 6–7.`,
};
