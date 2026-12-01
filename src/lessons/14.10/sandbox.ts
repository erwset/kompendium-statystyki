/**
 * Piaskownica 14.10: siatka meczów (ustawienia domyślne = krok 5: losowanie całych meczów) z odczytami różnicy, obu błędów,
 * efektu schematu i regresji na udział rywali z karabinem; akcja „powtórz 300 razy” rysuje histogram różnic i liczy,
 * jak często przedział naiwny i grupowy obejmuje prawdę całkowitą.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import { sd } from '../../stats/describe';
import { DIRECT, MATCHES, MATCH_SD, NO_REPS, REPS, SERVERS, SPILL, STREAM_REPS, TEAM, UNITS, UNIT_NAME, addReps, spillRegression, summarize, totalEffect, worldOf, type Cfg, type Reps, type Unit } from './model';
import { CAM_MID, colorsOf, diffFormula, histScene, interval, pts, schemeFormulas, tileScene, tilesOf, tr } from './scene';

export const cfgOf = (env: Env): Cfg => {
  const p = env.params;
  return { unit: String(p.unit) as Unit, direct: Number(p.direct), spill: Number(p.spill), matches: Number(p.matches), teamSize: Number(p.teamSize), servers: Number(p.servers), matchSd: Number(p.matchSd) };
};
interface SandboxState { reps: Reps | null }

const truthsOf = (c: Cfg) => [{ key: 'calk', label: `prawda całkowita ${tr(totalEffect(c.direct, c.spill))}`, value: totalEffect(c.direct, c.spill) }, { key: 'bezp', label: `prawda bezpośrednia ${tr(c.direct)}`, value: c.direct }];

function readouts(s: SandboxState, env: Env): Readout[] {
  const c = cfgOf(env), w = worldOf(env, c), sum = summarize(w), sh = sum.shown, reg = spillRegression(w);
  const out: Readout[] = [
    { label: 'różnica „z karabinem − bez”', text: `${pts(sh.diff)} pkt`, value: sh.diff, strong: true, tag: 'z-karabinem' },
    { label: 'przedział naiwny', text: interval(sh.naive) },
    { label: 'przedział grupowy', text: interval(sh.clustered) },
    { label: 'błąd naiwny', text: `${fmtFixed(sh.naiveSe, 2)} pkt`, value: sh.naiveSe },
    { label: 'błąd grupowy', text: `${fmtFixed(sh.clusterSe, 2)} pkt`, value: sh.clusterSe },
    { label: 'efekt schematu', text: fmtFixed(sh.deff, 2), value: sh.deff },
    { label: 'jednostek losowania', text: `${fmtInt(sum.nUnits)} (${UNIT_NAME[c.unit]})`, value: sum.nUnits },
    reg ? { label: 'regresja (błąd po meczach): efekt bezpośredni', text: `${pts(reg.direct.est)} (${interval([reg.direct.lower, reg.direct.upper])})`, value: reg.direct.est }
      : { label: 'regresja na udział rywali', text: `niewykonalna: przy losowaniu jednostki „${UNIT_NAME[c.unit]}” własny karabin i udział rywali idą w parze` },
    ...(reg ? [{ label: 'regresja (błąd po meczach): efekt przelewający się', text: `${pts(reg.spill.est)} (${interval([reg.spill.lower, reg.spill.upper])})`, value: reg.spill.est }] : []),
    { label: 'prawda całkowita', text: `${tr(totalEffect(c.direct, c.spill))} pkt`, value: totalEffect(c.direct, c.spill), strong: true },
    { label: 'prawda: efekt bezpośredni', text: `${tr(c.direct)} pkt`, value: c.direct },
  ];
  const r = s.reps;
  if (r && r.diffs.length > 0) {
    const n = r.diffs.length;
    out.push(
      { label: 'powtórzeń', text: fmtInt(n), value: n },
      { label: 'typowy rozrzut różnic w powtórzeniach', text: `${fmtFixed(n > 1 ? sd(r.diffs, 1) : 0, 2)} pkt` },
      { label: 'przedział naiwny obejmuje prawdę całkowitą', text: fmtPct(r.coverNaive / n), value: r.coverNaive / n, strong: true },
      { label: 'przedział grupowy obejmuje prawdę całkowitą', text: fmtPct(r.coverCluster / n), value: r.coverCluster / n, strong: true },
    );
  }
  return out;
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'direct', label: 'Efekt bezpośredni', help: 'O ile rośnie wynik gracza z karabinem, gdy rywale są bez zmian.', kind: 'slider', default: DIRECT, min: -3, max: 3, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'spill', label: 'Efekt przelewający się', help: 'O ile zmienia się wynik gracza, gdy wszyscy jego rywale mają karabin.', kind: 'slider', default: SPILL, min: -3, max: 3, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'matches', label: 'Liczba meczów', kind: 'slider', default: MATCHES, min: 50, max: 1000, step: 50, format: (v) => fmtInt(v) },
    { id: 'teamSize', label: 'Wielkość drużyny', kind: 'slider', default: TEAM, min: 1, max: 8, step: 1, format: (v) => fmtInt(v) },
    { id: 'servers', label: 'Liczba serwerów', kind: 'slider', default: SERVERS, min: 2, max: 50, step: 1, format: (v) => fmtInt(v) },
    { id: 'matchSd', label: 'Odchylenie poziomu meczu', help: 'Jak bardzo mecze różnią się wspólnym poziomem (mapa, pora).', kind: 'slider', default: MATCH_SD, min: 0, max: 6, step: 0.5, format: (v) => fmtNum(v, 1) },
    { id: 'unit', label: 'Jednostka losowania', kind: 'choice', default: 'match', options: UNITS.map((u) => ({ value: u, label: UNIT_NAME[u] })) },
  ],
  init: () => ({ reps: null }),
  view: (s, env) => {
    const c = cfgOf(env);
    if (s.reps) return histScene(s.reps.diffs, truthsOf(c), `Histogram różnic z ${fmtInt(s.reps.diffs.length)} testów po jednostce „${UNIT_NAME[c.unit]}”; linie to prawda.`);
    const w = worldOf(env, c);
    return tileScene(w, { color: colorsOf(w), tile: tilesOf(w), outlineServer: c.unit === 'server', camera: CAM_MID, caption: 'Pomarańczowy słupek: gracz z karabinem. Niebieski: bez karabinu. Wysokość: wynik ponad średnią meczu.' });
  },
  formulas: (_s, env) => { const c = cfgOf(env), sum = summarize(worldOf(env, c)); return [diffFormula(sum, c.unit), ...schemeFormulas(sum)]; },
  readouts,
  actions: [{
    id: 'powtorz', label: `Powtórz ${REPS} razy`,
    progress: (s) => (s.reps ? s.reps.diffs.length / REPS : 0),
    *run(s, env) {
      const c = cfgOf(env), w = worldOf(env, c), rng = env.rng(STREAM_REPS), batch = 20;
      let reps = NO_REPS;
      for (let k = 0; k < REPS / batch; k++) { reps = addReps(reps, c, w.skill10, rng, batch); yield { ...s, reps }; }
      return { ...s, reps };
    },
  }],
  intro: `Zmieniaj jednostkę losowania i efekty. Przy jednostce „mecz” różnica zbliża się do efektu całkowitego, a przy „gracz” i „drużyna” do efektu bezpośredniego. „Powtórz ${REPS} razy” rysuje histogram różnic i liczy, jak często przedział naiwny i grupowy obejmuje prawdę całkowitą. Ziarno zmienia pole „Ziarno” pod sceną.`,
};
