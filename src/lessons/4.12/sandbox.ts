/**
 * Lekcja 4.12 — piaskownica: dwie grupy (A, B) z procentami i solami, trzy metody przydziału,
 * liczba graczy 1 000 / 10 000 / 50 000 (siatka tylko dla 10 000), rozpisany skrót jednego gracza.
 */
import { fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  MOD_BASE, N_BIG, N_PLAYERS, N_SMALL, PCT, SALT_A, SALT_B, STEP_CHOICES, countOf, expectedOverlap, hash, mask, overlap, signedOf, subset, truncMod,
  type Method,
} from './model';
import { barsScene, gridScene } from './scene';

export interface SandboxState {
  n: number; pA: number; pB: number; sA: number; sB: number; method: Method; idStep: number; player: number;
  a: number; b: number; ab: number; aInB: boolean; bInA: boolean;
}

const METHOD_LABEL: Record<Method, string> = { skrot: 'skrót z solą', reszta: 'reszta z identyfikatora', znak: 'skrót ze znakiem, MOD jak w BigQuery' };

export function readSandbox(env: Env): SandboxState {
  const p = env.params;
  const n = Number(p.n ?? N_PLAYERS), pA = Number(p.pA ?? 5), pB = Number(p.pB ?? 5), sA = Number(p.sA ?? 1), sB = Number(p.sB ?? 2);
  const method = String(p.metoda ?? 'skrot') as Method, idStep = Number(p.krok ?? 1), player = Number(p.gracz ?? 1);
  const A = mask(n, pA, sA, method, idStep), B = mask(n, pB, sB, method, idStep);
  return { n, pA, pB, sA, sB, method, idStep, player, a: countOf(A), b: countOf(B), ab: overlap(A, B), aInB: subset(A, B), bInA: subset(B, A) };
}

function sandboxView(s: SandboxState): SceneSpec {
  const note = s.method === 'reszta' ? ' Sól nie gra roli: liczy się sam identyfikator.' : '';
  const caption = `Metoda: ${METHOD_LABEL[s.method]}.${note}`;
  if (s.n !== N_PLAYERS) return barsScene({ a: s.a, b: s.b, ab: s.ab }, s.n, `${caption} Przy ${fmtInt(s.n)} graczach tylko liczniki.`);
  const A = mask(s.n, s.pA, s.sA, s.method, s.idStep), B = mask(s.n, s.pB, s.sB, s.method, s.idStep);
  return gridScene(
    { key: `p|${s.pA}|${s.pB}|${s.sA}|${s.sB}|${s.method}|${s.idStep}`, a: A, b: B, nameA: 'grupa A', nameB: 'grupa B' },
    [{ key: 'a', text: `A: ${fmtInt(s.a)}`, color: 'blue' }, { key: 'b', text: `B: ${fmtInt(s.b)}`, color: 'orange' }, { key: 'ab', text: `obie: ${fmtInt(s.ab)}`, color: 'accent' }],
    `${caption} Fioletowe: gracze w obu grupach.`,
  );
}

function playerReadout(s: SandboxState): Readout {
  const id = s.idStep * s.player, label = `gracz nr ${fmtInt(s.player)}`;
  if (s.method === 'reszta') return { label, text: `identyfikator ${fmtInt(id)}, reszta z ${MOD_BASE}: ${id % MOD_BASE}` };
  const h = hash(id, s.sA);
  if (s.method === 'znak') return { label, text: `skrót ze znakiem ${fmtInt(signedOf(h))}, MOD: ${truncMod(signedOf(h), MOD_BASE)}` };
  return { label, text: `skrót z solą A ${fmtInt(h)}, reszta z ${MOD_BASE}: ${h % MOD_BASE}` };
}

export function sandboxFormula(s: SandboxState): LiveFormula {
  const e = expectedOverlap(s.n, s.pA, s.pB);
  const indep = s.method === 'skrot' && s.sA !== s.sB;
  return {
    result: { label: 'spodziewana część wspólna', value: e, text: fmtNum(e, 1), tag: 'obie' },
    expr: [{ label: 'liczba graczy', value: s.n, text: fmtInt(s.n) }, '×', { label: 'szansa A', value: s.pA / MOD_BASE, text: fmtNum(s.pA / MOD_BASE, 2), tag: 'grupa-a' }, '×', { label: 'szansa B', value: s.pB / MOD_BASE, text: fmtNum(s.pB / MOD_BASE, 2), tag: 'grupa-b' }],
    note: indep
      ? `Różne sole: niezależne losowania. Na scenie część wspólna: ${fmtInt(s.ab)}.`
      : `Ten wzór zakłada niezależne losowania, a tu ich nie ma (${s.method === 'skrot' ? 'ta sama sól' : METHOD_LABEL[s.method]}). Na scenie część wspólna: ${fmtInt(s.ab)}.`,
  };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'pA', label: 'Procent grupy A', kind: 'slider', default: 5, min: 1, max: 50, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'pB', label: 'Procent grupy B', kind: 'slider', default: 5, min: 1, max: 50, step: 1, format: (v) => `${fmtInt(v)}%` },
    { id: 'sA', label: 'Sól A', kind: 'slider', default: 1, min: 0, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'sB', label: 'Sól B', kind: 'slider', default: 2, min: 0, max: 20, step: 1, format: (v) => fmtInt(v) },
    { id: 'n', label: 'Liczba graczy', kind: 'choice', default: String(N_PLAYERS), options: [N_SMALL, N_PLAYERS, N_BIG].map((v) => ({ value: String(v), label: fmtInt(v) })) },
    { id: 'metoda', label: 'Metoda przydziału', kind: 'choice', default: 'skrot', options: (['skrot', 'reszta', 'znak'] as const).map((v) => ({ value: v, label: METHOD_LABEL[v] })) },
    { id: 'krok', label: 'Krok numeracji identyfikatorów', help: 'Identyfikator gracza nr n = krok × n (na przykład cztery węzły nadające numery co 4).', kind: 'slider', default: 1, min: 1, max: 10, step: 1, values: [...STEP_CHOICES], format: (v) => fmtInt(v) },
    { id: 'gracz', label: 'Gracz nr', kind: 'slider', default: 1, min: 1, max: N_BIG, step: 1, format: (v) => fmtInt(v) },
  ],
  init: readSandbox,
  view: (s) => sandboxView(s),
  formulas: (s) => [sandboxFormula(s)],
  readouts: (s) => [
    { label: 'grupa A', text: fmtInt(s.a), value: s.a, tag: 'grupa-a' },
    { label: 'grupa B', text: fmtInt(s.b), value: s.b, tag: 'grupa-b' },
    { label: 'część wspólna', text: fmtInt(s.ab), value: s.ab, tag: 'obie', strong: true },
    { label: 'odsetek A', text: fmtPct(s.a / s.n, 1), value: s.a / s.n },
    { label: 'A zawiera się w B', text: s.aInB ? 'tak' : 'nie' },
    { label: 'B zawiera się w A', text: s.bInA ? 'tak' : 'nie' },
    playerReadout(s),
  ],
  intro: `Ustawienia domyślne to grupy z kroków: po ${PCT}%, sole ${SALT_A} i ${SALT_B}. Daj obu grupom tę samą sól i różne procenty: mniejsza grupa schowa się w większej. Przełącz metodę na resztę z identyfikatora i krok numeracji 4 albo na skrót odczytany ze znakiem. Suwak „Gracz nr” rozpisuje skrót jednego gracza (z solą A).`,
};
