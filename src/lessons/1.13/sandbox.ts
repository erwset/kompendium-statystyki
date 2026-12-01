/**
 * Lekcja 1.13 — piaskownica: liczba próbek i średnia każdej z sześciu sesji, ważenie (po próbkach / po sesjach /
 * po użytkownikach / własne wagi) albo dane z generatora (6 graczy, 15 sesji z `generateObservationLevels`).
 * Odczyty: trzy średnie naraz i ich rozjazd; wzór na żywo dla wybranego ważenia, z liczb pokazanych na ekranie.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, FormulaToken, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { GEN, MODES, PLAYERS, SESSIONS, STREAM_SANDBOX, generatorSessions, playersOf, sessionWeights, type Mode, type SessionDef } from './model';
import { CAM, MAIN, beamActors, cornerTable, graczy, headLines, ms, probek, sesji, type BeamItem, type Marker } from './scene';

type Weighting = Mode | 'wlasne';

export interface SandboxState {
  sessions: SessionDef[];
  weighting: Weighting;
  /** Własne wagi sesji (tylko dane z suwaków). */
  custom: number[];
  gen: boolean;
}

const DOMAIN: [number, number] = [12, 30];
const MODE_NAME: Record<Weighting, string> = { probki: 'po próbkach', sesje: 'po sesjach', uzytkownicy: 'po użytkownikach', wlasne: 'własne wagi' };
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const playerName = (s: SandboxState, p: number): string => (s.gen ? `gracz ${fmtInt(p + 1)}` : PLAYERS[p]);

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** Waga w zapisie dokładnym: liczba całkowita, połówka albo ułamek „próbki sesji / próbki gracza”. */
interface Shown {
  w: number;
  text: string;
}

/** Wagi sesji w bieżącym ważeniu, razem z dokładnym zapisem (składniki wzoru dają pokazany wynik). */
function shownWeights(s: SandboxState): Shown[] {
  if (s.weighting === 'wlasne' && !s.gen) return s.custom.map((w) => ({ w, text: fmtNum(w, 1) }));
  const mode: Mode = s.weighting === 'wlasne' ? 'sesje' : s.weighting;
  if (mode !== 'uzytkownicy') return sessionWeights(s.sessions, mode).map((w) => ({ w, text: fmtInt(w) }));
  const per = new Map<number, number>();
  for (const x of s.sessions) per.set(x.player, (per.get(x.player) ?? 0) + x.n);
  return s.sessions.map((x) => {
    const N = per.get(x.player) ?? 0;
    if (N === 0 || x.n === 0) return { w: 0, text: '0' };
    const g = gcd(x.n, N);
    const a = x.n / g;
    const b = N / g;
    return { w: x.n / N, text: b === 1 ? fmtInt(a) : `${fmtInt(a)}/${fmtInt(b)}` };
  });
}

const wmean = (xs: readonly number[], ws: readonly number[]): number => {
  const sw = ws.reduce((a, b) => a + b, 0);
  return sw > 0 ? xs.reduce((a, x, i) => a + x * ws[i], 0) / sw : NaN;
};

function means(s: SandboxState): Record<Weighting, number> {
  const xs = s.sessions.map((x) => x.mean);
  const m = Object.fromEntries(MODES.map((mode) => [mode, wmean(xs, sessionWeights(s.sessions, mode))])) as Record<Mode, number>;
  return { ...m, wlasne: wmean(xs, shownWeights({ ...s, weighting: 'wlasne' }).map((x) => x.w)) };
}

const ms2 = (v: number): string => (Number.isFinite(v) ? ms(v, 2) : '— (suma wag 0)');

function view(s: SandboxState): SceneSpec {
  const sw = shownWeights(s);
  const m = means(s);
  const fv = m[s.weighting];
  const items: BeamItem[] = s.sessions.map((x, k) => ({
    key: x.id,
    value: x.mean,
    weight: sw[k].w,
    tags: ['sesje', `sesja-${x.id}`, `gracz-${x.player}`],
    label: s.gen ? undefined : x.id,
    info: `${x.id}: ${playerName(s, x.player)}, ${probek(x.n)}, średnio ${ms(x.mean, 1)}, waga ${sw[k].text}`,
  }));
  const others: Weighting[] = (['probki', 'sesje', 'uzytkownicy'] as Mode[]).filter((x) => x !== s.weighting);
  const markers: Marker[] = others.map((o, i) => ({ key: o, value: m[o], text: `${MODE_NAME[o]}: ${ms2(m[o])}`, row: i, tags: [`m-${o}`] }));
  const players = playersOf(s.sessions);
  const actors = beamActors(
    {
      layout: MAIN,
      domain: DOMAIN,
      items,
      fulcrum: { value: fv, opacity: 1, text: `${MODE_NAME[s.weighting]}: ${ms2(fv)}` },
      markers,
      axisTitle: 'czas klatki (ms)',
      minSide: 0.25,
      hideCovered: true,
    },
    headLines([{ key: 'tytul', text: `ważenie: ${MODE_NAME[s.weighting]}${s.gen && s.weighting === 'wlasne' ? ' (przy generatorze jak po sesjach)' : ''}` }]),
  );
  const totalW = sw.reduce((a, x) => a + x.w, 0);
  const share = (w: number): string => (totalW > 0 ? fmtPct(w / totalW) : '—');
  const table = s.gen
    ? cornerTable(
        'gracze z generatora',
        ['sesji', 'próbek', 'średnia (ms)', 'udział wagi'],
        players.map((g) => ({
          header: playerName(s, g.player),
          cells: [fmtInt(g.sessions), fmtInt(g.n), fmtFixed(g.mean, 2), share(s.sessions.reduce((a, x, k) => a + (x.player === g.player ? sw[k].w : 0), 0))],
          tag: `gracz-${g.player}`,
        })),
      )
    : cornerTable(
        `waga ${MODE_NAME[s.weighting]}`,
        ['próbek', 'średnia (ms)', 'waga', 'udział'],
        s.sessions.map((x, k) => ({ header: `${x.id} (${PLAYERS[x.player]})`, cells: [fmtInt(x.n), fmtFixed(x.mean, 1), sw[k].text, share(sw[k].w)], tag: `sesja-${x.id}` })),
      );
  return {
    camera: CAM,
    actors,
    overlays: [table],
    caption: s.gen
      ? 'Sesje z generatora: pole klocka ∝ wadze w wybranym ważeniu. Trójkąt pod belką: średnia w tym ważeniu; niskie znaczniki przy osi: dwie pozostałe średnie.'
      : 'Pole klocka ∝ wadze sesji w wybranym ważeniu. Trójkąt pod belką: średnia w tym ważeniu; niskie znaczniki przy osi: dwie pozostałe średnie.',
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'wazenie', label: 'Ważenie', kind: 'choice', default: 'probki', options: [{ value: 'probki', label: 'po próbkach' }, { value: 'sesje', label: 'po sesjach' }, { value: 'uzytkownicy', label: 'po użytkownikach' }, { value: 'wlasne', label: 'własne wagi' }] },
    { id: 'generator', label: `Dane z generatora (${graczy(GEN.users)}, ${sesji(GEN.sessions)})`, kind: 'toggle', default: false },
    ...SESSIONS.map((x, k) => ({ id: `n${k}`, label: `Próbek w ${x.id} (${PLAYERS[x.player]})`, kind: 'slider' as const, default: x.n, min: 10, max: 1000, step: 10, format: fmtInt })),
    ...SESSIONS.map((x, k) => ({ id: `m${k}`, label: `Średnia ${x.id} (ms)`, kind: 'slider' as const, default: x.mean, min: 12, max: 30, step: 0.5, format: (v: number) => fmtNum(v, 1) })),
    ...SESSIONS.map((x, k) => ({ id: `w${k}`, label: `Własna waga ${x.id}`, kind: 'slider' as const, default: 1, min: 0, max: 5, step: 0.5, format: (v: number) => fmtNum(v, 1) })),
  ],
  intro:
    'Zmieniasz liczbę próbek i średnią każdej sesji albo bierzesz dane z generatora. Sprawdź: (1) przy jakich liczbach próbek średnia po próbkach równa się średniej po sesjach; (2) czy wydłużenie jednej sesji rusza średnią po użytkownikach; (3) jakie własne wagi dają średnią po użytkownikach.',
  init(env) {
    const gen = env.params.generator === true;
    const w = env.params.wazenie;
    const weighting: Weighting = w === 'sesje' || w === 'uzytkownicy' || w === 'wlasne' ? w : 'probki';
    const sessions = gen
      ? generatorSessions(env.rng(STREAM_SANDBOX))
      : SESSIONS.map((x, k) => ({ ...x, n: num(env.params[`n${k}`], x.n), mean: num(env.params[`m${k}`], x.mean) }));
    const custom = SESSIONS.map((_, k) => num(env.params[`w${k}`], 1));
    return { sessions, weighting, custom, gen };
  },
  view,
  readouts(s): Readout[] {
    const m = means(s);
    const three = (['probki', 'sesje', 'uzytkownicy'] as Mode[]).map((x) => m[x]);
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    const out: Readout[] = (['probki', 'sesje', 'uzytkownicy'] as Mode[]).map((x) => ({ label: `średnia ${MODE_NAME[x]}`, text: ms2(m[x]), value: m[x], tag: `m-${x}`, strong: s.weighting === x }));
    if (s.weighting === 'wlasne') out.push(Number.isFinite(m.wlasne) ? { label: s.gen ? 'własne wagi (przy generatorze jak po sesjach)' : 'średnia z własnymi wagami', text: ms2(m.wlasne), value: m.wlasne, strong: true } : { label: 'średnia z własnymi wagami', text: '— (wszystkie wagi 0)' });
    const hi = Math.max(...three.map(r2));
    const lo = Math.min(...three.map(r2));
    out.push({ label: 'największa − najmniejsza z trzech (z liczb pokazanych)', text: ms(hi - lo, 2), value: hi - lo });
    out.push({ label: 'liczba próbek / sesji / graczy', text: `${fmtInt(s.sessions.reduce((a, x) => a + x.n, 0))} / ${fmtInt(s.sessions.length)} / ${fmtInt(playersOf(s.sessions).length)}` });
    return out;
  },
  formulas(s): LiveFormula[] {
    const sw = shownWeights(s);
    const m = means(s);
    const fv = m[s.weighting];
    const sumW = sw.reduce((a, x) => a + x.w, 0);
    if (!(sumW > 0) || !Number.isFinite(fv)) return [];
    const expr: FormulaToken[] = ['('];
    s.sessions.forEach((x, k) => {
      if (k > 0) expr.push('+');
      expr.push({ label: `waga ${x.id}`, value: sw[k].w, text: sw[k].text, tag: `sesja-${x.id}` }, '×', { label: `średnia ${x.id}`, value: x.mean, text: fmtNum(x.mean, 1), tag: `sesja-${x.id}` });
    });
    const sumText = s.weighting === 'uzytkownicy' ? fmtInt(sumW) : fmtNum(sumW, 1);
    expr.push(')', '/', { label: 'suma wag', value: sumW, text: sumText });
    return [
      {
        result: { label: `średnia ważona: ${MODE_NAME[s.weighting]} (ms)`, value: fv, text: fmtFixed(fv, 2), tag: `m-${s.weighting === 'wlasne' ? 'wlasne' : s.weighting}` },
        expr,
        note: 'średnia ważona = suma (waga × średnia sesji) / suma wag. Waga po użytkownikach = próbki sesji / próbki jej gracza, więc wagi każdego gracza dają razem 1.',
      },
    ];
  },
};
