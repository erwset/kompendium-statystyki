/**
 * Lekcja 4.20 — piaskownica: (a) entropia ziarna, (b) kolizje ziaren, (c) atak na ziarno z zegara (Mersenne Twister),
 * (d) wachlarz taśm: sklonowane procesy / spawn / ziarna = numer procesu bez mieszania.
 */
import { fmtCount, fmtInt } from '../../engine/format';
import type { Demo, Env, Readout } from '../../engine/types';
import {
  FAN, RATE_FAST, RATE_SLOW, SEC_DAY, TOKENS_SHOWN, TOY_A, TOY_C, TOY_M,
  clockOf, collisionChance, entropyBits, fanModeOf, fanTapes, pairsOf, predictNext, procsFor50, runSeed, searchSeeds, seedCount, serverSecond, serverTokens, windowOf,
  type ClockId, type FanMode, type WindowId,
} from './model';
import {
  CLOCK_PARAMS, attackScene, collisionFormulas, collisionScene, entropyFormulas, entropyScene, fanFooter, fanScene, fmtBits, fmtChance, fmtDuration, fmtSci,
  type AttackView,
} from './scene';

type View = 'entropia' | 'kolizje' | 'atak' | 'strumienie';
export interface SandboxState {
  widok: View;
  clock: ClockId;
  win: WindowId;
  seedBits: number;
  n: number;
  bits: number;
  fanMode: FanMode;
  fanSeed: number;
  tapes: number[][];
  attack: AttackView;
}

const PROC_VALUES = [1, 2, 3, 4, 5, 6, 7].flatMap((e) => [10 ** e, 2 * 10 ** e, 5 * 10 ** e]).filter((v) => v <= 1e7);
const CHUNK = 2000;

const viewOf = (v: unknown): View => (v === 'kolizje' || v === 'atak' || v === 'strumienie' ? v : 'entropia');

function init(env: Env): SandboxState {
  const p = env.params, second = serverSecond(env), fanSeed = runSeed(env), fanMode = fanModeOf(p.tryb);
  return {
    widok: viewOf(p.widok), clock: clockOf(p.zegar), win: windowOf(p.okno), seedBits: Number(p.bityZiarna) === 32 ? 32 : 64,
    n: Number(p.procesy), bits: Number(p.bity), fanMode, fanSeed, tapes: fanTapes(fanMode, fanSeed),
    attack: { source: 'mt', second, tokens: serverTokens('mt', second, env), progress: { tried: 0, found: null, done: false }, predicted: null },
  };
}

function readouts(s: SandboxState): Readout[] {
  if (s.widok === 'entropia') {
    const raw = seedCount(s.clock, s.win), count = Math.min(raw, 2 ** s.seedBits), h = entropyBits(count);
    return [
      { label: 'możliwe ziarna', text: raw > count ? `${fmtInt(count)} (przycięte: ziarno ma tylko ${fmtCount(s.seedBits, 'bit', 'bity', 'bitów')})` : fmtInt(count), value: count, tag: 'liczba' },
      { label: 'entropia', text: fmtBits(h), value: h, tag: 'entropia', strong: true },
      { label: 'przeszukanie przy milionie prób na sekundę', text: fmtDuration(count / RATE_SLOW) },
      { label: 'przeszukanie przy miliardzie prób na sekundę', text: fmtDuration(count / RATE_FAST) },
    ];
  }
  if (s.widok === 'kolizje') {
    const p = collisionChance(s.n, s.bits), n50 = procsFor50(s.bits);
    return [
      { label: 'pary procesów', text: fmtInt(pairsOf(s.n)), value: pairsOf(s.n) },
      { label: 'szansa co najmniej jednej kolizji', text: fmtChance(p), value: p, tag: 'szansa', strong: true },
      { label: '50% kolizji przy ok. (1,18 × pierwiastek z liczby ziaren)', text: n50 < 1e6 ? fmtCount(Math.round(n50), 'proces', 'procesy', 'procesów') : `${fmtSci(n50)} procesów` },
    ];
  }
  if (s.widok === 'atak') {
    const a = s.attack;
    return [
      { label: 'sprawdzone ziarna', text: `${fmtInt(a.progress.tried)} z ${fmtInt(SEC_DAY)}`, value: a.progress.tried, tag: 'proby', strong: true },
      { label: 'znalezione ziarno', text: a.progress.found === null ? '—' : fmtInt(a.progress.found) },
      { label: 'prawdziwa sekunda startu (w tym losowaniu)', text: a.progress.done ? fmtInt(a.second) : 'ukryta do końca ataku' },
    ];
  }
  return [{ label: 'taśmy', text: fanFooter(s.fanMode, s.tapes), strong: true }];
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'widok', label: 'Kalkulator', kind: 'choice', default: 'entropia',
      options: [{ value: 'entropia', label: 'entropia ziarna' }, { value: 'kolizje', label: 'kolizje ziaren' }, { value: 'atak', label: 'atak na ziarno z zegara' }, { value: 'strumienie', label: 'wachlarz taśm' }] },
    ...CLOCK_PARAMS.map((d) => ({ ...d, help: `${d.help} (kalkulator „entropia ziarna”)` })),
    { id: 'bityZiarna', label: 'Bity ziarna', help: 'Ziarno 32-bitowe nie zmieści więcej niż 32 bity niepewności (kalkulator „entropia ziarna”).', kind: 'choice', default: '64',
      options: [{ value: '32', label: '32 bity' }, { value: '64', label: '64 bity' }] },
    { id: 'procesy', label: 'Liczba procesów', help: 'Kalkulator „kolizje ziaren”.', kind: 'slider', default: 10_000, min: 10, max: 1e7, scale: 'log', values: PROC_VALUES, format: (v) => fmtInt(v) },
    { id: 'bity', label: 'Bity losowego ziarna', help: 'Kalkulator „kolizje ziaren”.', kind: 'choice', default: '32',
      options: [16, 32, 48, 64].map((b) => ({ value: String(b), label: fmtCount(b, 'bit', 'bity', 'bitów') })) },
    { id: 'tryb', label: 'Procesy w wachlarzu', help: 'Kalkulator „wachlarz taśm”.', kind: 'choice', default: 'spawn',
      options: [{ value: 'klon', label: 'sklonowane procesy' }, { value: 'spawn', label: 'spawn (mieszanie)' }, { value: 'numer', label: 'ziarno = numer procesu' }] },
  ],
  init,
  view: (s) => {
    if (s.widok === 'entropia') return entropyScene(s.clock, s.win, RATE_SLOW, s.seedBits);
    if (s.widok === 'kolizje') return collisionScene({
      dmin: 1, dmax: 7, curves: s.bits === 32 ? [32] : [s.bits, 32], show50: s.bits,
      marks: [{ key: 'm', n: s.n, bits: s.bits, text: fmtChance(collisionChance(s.n, s.bits)) }],
      caption: `Punkt: ${fmtCount(s.n, 'proces', 'procesy', 'procesów')} z ziarnami ${s.bits}-bitowymi.`,
    });
    if (s.widok === 'atak') return attackScene(s.attack, 'Naciśnij „Atakuj”: atakujący sprawdza po kolei wszystkie sekundy doby.');
    const titles: Record<FanMode, [string, string]> = {
      spawn: [`jedno ziarno → mieszanie → ${FAN} potomków`, `ziarno przebiegu: ${fmtInt(s.fanSeed)}`],
      klon: [`${FAN} procesów sklonowanych z rodzica`, 'fork: kopia stanu rodzica'],
      numer: [`ziarno = numer procesu (1–${FAN})`, `${TOY_A} × stan + ${TOY_C} modulo ${TOY_M}, bez mieszania`],
    };
    return fanScene([{ prefix: 'jeden', cx: -0.5, mode: s.fanMode, tapes: s.tapes, title: titles[s.fanMode][0], subtitle: titles[s.fanMode][1] }], 'Każdy wiersz to taśma liczb 0–99 jednego procesu.');
  },
  formulas: (s) => (s.widok === 'entropia' ? entropyFormulas(s.clock, s.win, s.seedBits) : s.widok === 'kolizje' ? collisionFormulas(s.n, s.bits) : []),
  readouts,
  actions: [{
    id: 'atakuj', label: 'Atakuj',
    *run(s) {
      const a = s.attack, shown = a.tokens.slice(0, TOKENS_SHOWN);
      let progress = { tried: 0, found: null as number | null, done: false };
      for (let from = 0; !progress.done; from += CHUNK) {
        progress = searchSeeds('mt', shown, from, Math.min(SEC_DAY, from + CHUNK));
        const predicted = progress.found === null ? null : predictNext('mt', progress.found);
        const next: SandboxState = { ...s, attack: { ...a, progress, predicted } };
        if (progress.done) return next;
        yield next;
      }
      return s;
    },
    progress: (s) => s.attack.progress.tried / SEC_DAY,
  }],
  intro: `Cztery kalkulatory (pole „Kalkulator”). Entropia: ustaw dokładność zegara i okno znane atakującemu. Kolizje: przesuwaj liczbę procesów i zmieniaj bity ziarna. Atak: serwer wydał ${fmtCount(TOKENS_SHOWN, 'token', 'tokeny', 'tokenów')} z \`random\` zasianego sekundą startu; „Atakuj” przegląda wszystkie sekundy doby. Wachlarz: porównaj sklonowane procesy, \`spawn\` i ziarna równe numerowi procesu.`,
};
