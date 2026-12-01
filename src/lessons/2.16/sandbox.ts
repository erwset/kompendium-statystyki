/**
 * Lekcja 2.16 — piaskownica: zmiana jednego przejścia, czas wizyty wybranej strefy, start, liczba kroków,
 * liczba awatarów, stosy według wizyt albo czasu, widok z góry i symulacja tysiąca awatarów.
 *
 * Wszystko poza symulacją jest liczone dokładnie (stepDistributions, chainTruth). Różnica „względem ustawień
 * domyślnych" porównuje stosy z tymi samymi ustawieniami startu, kroków i trybu, ale z tabelą i czasami domyślnymi.
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtSigned, plural } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { ZONE_IDS, chainMatrix, largestRemainder, stepDistributions, type ZoneChain } from '../../world';
import {
  AVATARS,
  BASE,
  BIG,
  CHANGE_Q,
  DWELL0,
  EDITABLE,
  NAMES,
  P0,
  SIM,
  STREAM_SIM,
  blocksOf,
  crowdFromVisits,
  crowdOf,
  ratioDigits,
  shownDiff,
  simulateChunk,
  startDist,
  sumDigits,
  withDwell,
  type Crowd,
  type StartKind,
} from './model';
import { CAM, CAM_TOP, NO_BLOCKS, av1, pText, pct1, perBlockOf, planScene, share3, type ArrowStyle } from './scene';
import { withTransition } from '../../world';

export interface SandboxState {
  edge: string;
  p: number;
  zone: number;
  dwellSet: number;
  start: StartKind;
  k: number;
  avatars: number;
  mode: 'wizyty' | 'czas';
  top: boolean;
  P: number[][];
  dwell: number[];
  /** Rozkład wizyt po k krokach przy bieżącej i domyślnej tabeli. */
  dk: number[];
  dk0: number[];
  /** Długofalowo: bieżąca tabela i domyślna. */
  crowd: Crowd;
  crowd0: Crowd;
  sim: { counts: number[]; done: number } | null;
}

const str = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' ? v : fallback);

/** Łańcuch z ustawień piaskownicy. */
export function sandboxChain(edge: string, p: number, zone: number, dwellSet: number): ZoneChain {
  let chain = BASE;
  const e = EDITABLE.find((x) => x.id === edge);
  if (e) chain = withTransition(chain, e.from, e.to, p);
  if (dwellSet > 0) chain = withDwell(chain, zone, dwellSet);
  return chain;
}

/** Suwak kroków: od 0 do tylu. */
const K_MAX = 60;
/** Suwak czasu wizyty: 0 = domyślny, potem 5…120 s. */
const DWELL_VALUES = [0, ...Array.from({ length: 116 }, (_, i) => i + 5)];

/** Udziały, które pokazują stosy: wizyty po k krokach albo czas z wizyt po k krokach. */
function stackShares(dk: number[], dwell: number[], mode: SandboxState['mode']): number[] {
  return mode === 'wizyty' ? dk : crowdFromVisits(dk, dwell).time;
}

/** Rozkład po k krokach „już stoi”: w każdej strefie mniej niż tyle od stacjonarnego. */
export const SETTLED_EPS = 0.0005;
/**
 * Wizyty do stosów: gdy rozkład po k krokach różni się od stacjonarnego o mniej niż SETTLED_EPS w każdej strefie,
 * bierzemy stacjonarny — wtedy stosy, „awatary w stosach” i „różnica” wychodzą tak samo jak w kroku 7 (85,7, a nie 85,8).
 */
export function stackVisits(dk: number[], stationary: number[]): number[] {
  return dk.every((x, z) => Math.abs(x - stationary[z]) < SETTLED_EPS) ? stationary : dk;
}
const sharesNow = (s: SandboxState): number[] => stackShares(stackVisits(s.dk, s.crowd.visits), s.dwell, s.mode);
const sharesBase = (s: SandboxState): number[] => stackShares(stackVisits(s.dk0, s.crowd0.visits), DWELL0, s.mode);

/** „1,2 punktu procentowego”, „2 punkty procentowe”. */
function pp(x: number): string {
  const t = fmtNum(x, 1);
  const shown = Number(t.replace(',', '.'));
  return `${t} ${plural(shown, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych', 'punktu procentowego')}`;
}

const list = (xs: readonly number[], f: (x: number) => string): string => xs.map((x, z) => `${NAMES[z]} ${f(x)}`).join(' · ');

/**
 * Udziały szarych stosów symulacji w tej samej mierze co stosy rachunku: według wizyt — wprost z symulacji,
 * według czasu — udział × średni czas wizyty / suma iloczynów.
 */
export function simShares(s: SandboxState): number[] {
  const visits = s.sim!.counts.map((c) => c / s.sim!.done);
  return s.mode === 'wizyty' ? visits : crowdFromVisits(visits, s.dwell).time;
}

function sandboxView(s: SandboxState): SceneSpec {
  const e = EDITABLE.find((x) => x.id === s.edge);
  const fromI = e ? ZONE_IDS.indexOf(e.from) : -1;
  const toI = e ? ZONE_IDS.indexOf(e.to) : -1;
  const arrow = (i: number, j: number): ArrowStyle =>
    i === fromI && j === toI ? { color: 'orange', text: pText(s.P[i][j]), textColor: 'orange', tags: ['zmiana'] } : { color: 'blue', text: pText(s.P[i][j]) };
  if (s.top) {
    return planScene({ P: s.P, arrow, counts: NO_BLOCKS, perBlock: 1, camera: CAM_TOP, caption: 'Widok z góry: sam graf przejść. Grubsza strzałka — większa szansa; pomarańczowa — przejście zmienione suwakiem.' });
  }
  const shares = sharesNow(s);
  const shares0 = sharesBase(s);
  const counts = blocksOf(shares);
  const changed = s.edge !== 'brak' || s.dwellSet > 0;
  const base = changed ? blocksOf(shares0) : undefined;
  const simBlocks = s.sim && s.sim.done > 0 ? largestRemainder(counts.reduce((a, b) => a + b, 0), simShares(s)) : undefined;
  const measure = s.mode === 'wizyty' ? 'wizyt' : 'czasu';
  return planScene({
    P: s.P,
    arrow,
    counts,
    perBlock: perBlockOf(s.avatars),
    base,
    values: shares.map((x) => av1(x * s.avatars)),
    sim: simBlocks,
    camera: CAM,
    caption: `Stosy według ${measure} po ${fmtInt(s.k)} krokach, ${fmtInt(s.avatars)} awatarów (1 klocek = ${fmtCount(perBlockOf(s.avatars), 'awatar', 'awatary', 'awatarów')}).${changed ? ' Pomarańczowe klocki: przyrost względem tabeli domyślnej, szara kreska: dawna wysokość.' : ''}${simBlocks ? ` Szare stosy obok: symulacja ${fmtInt(SIM.avatars)} awatarów po ${fmtInt(SIM.steps)} krokach, według ${measure}.` : ''}`,
  });
}

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'przejscie',
      label: 'Zmień przejście',
      help: 'Wybrane przejście dostaje szansę z suwaka niżej; pozostałe wyjścia z tej strefy dzielą resztę w dawnych proporcjach. Taras ma jedno wyjście, więc go tu nie ma.',
      kind: 'choice',
      default: 'brak',
      options: [{ value: 'brak', label: 'bez zmian (tabela domyślna)' }, ...EDITABLE.map((e) => ({ value: e.id, label: `${NAMES[ZONE_IDS.indexOf(e.from)]} → ${NAMES[ZONE_IDS.indexOf(e.to)]} (domyślnie ${pText(P0[ZONE_IDS.indexOf(e.from)][ZONE_IDS.indexOf(e.to)])})` }))],
    },
    { id: 'p', label: 'Szansa wybranego przejścia', kind: 'slider', default: CHANGE_Q.p, min: 0, max: 1, step: 0.05, format: pText },
    { id: 'strefa', label: 'Wskazana strefa (wzór i czas wizyty)', kind: 'choice', default: 'arena', options: ZONE_IDS.map((id, z) => ({ value: id, label: NAMES[z] })) },
    { id: 'czas', label: 'Średni czas wizyty we wskazanej strefie', kind: 'slider', default: 0, values: DWELL_VALUES, format: (v) => (v === 0 ? 'domyślny' : `${fmtInt(v)} s`) },
    {
      id: 'start',
      label: 'Start',
      kind: 'choice',
      default: 'hol',
      options: [
        { value: 'hol', label: 'Hol' },
        { value: 'arena', label: 'Arena' },
        { value: 'rowno', label: 'po równo' },
      ],
    },
    { id: 'kroki', label: 'Liczba kroków', kind: 'slider', default: K_MAX, min: 0, max: K_MAX, step: 1, format: fmtInt },
    {
      id: 'awatary',
      label: 'Liczba awatarów',
      kind: 'choice',
      default: String(AVATARS),
      options: [
        { value: String(AVATARS), label: fmtInt(AVATARS) },
        { value: String(BIG), label: fmtInt(BIG) },
      ],
    },
    {
      id: 'stosy',
      label: 'Stosy',
      kind: 'choice',
      default: 'czas',
      options: [
        { value: 'czas', label: 'według czasu (tłok)' },
        { value: 'wizyty', label: 'według wizyt' },
      ],
    },
    {
      id: 'widok',
      label: 'Widok',
      kind: 'choice',
      default: '3d',
      options: [
        { value: '3d', label: 'plan ze stosami' },
        { value: 'gora', label: 'z góry (sam graf)' },
      ],
    },
  ],
  intro: `Zmień jedno przejście albo czas wizyty i patrz, gdzie przybywa tłoku. „Bez zmian” przywraca tabelę domyślną, „domyślny” — domyślny czas wizyty. Spróbuj: ${NAMES[ZONE_IDS.indexOf(CHANGE_Q.from)]} → ${NAMES[ZONE_IDS.indexOf(CHANGE_Q.to)]} na ${pText(CHANGE_Q.p)} (pytanie lekcji), start z Areny przy kilku krokach i przy ${fmtInt(K_MAX)}, a potem symulację — czy los daje liczby blisko rachunku?`,
  init(env) {
    const edge = str(env.params.przejscie, 'brak');
    const p = num(env.params.p, CHANGE_Q.p);
    const zone = Math.max(0, ZONE_IDS.indexOf(str(env.params.strefa, 'arena') as (typeof ZONE_IDS)[number]));
    const dwellSet = num(env.params.czas, 0);
    const st = str(env.params.start, 'hol');
    const start: StartKind = st === 'arena' || st === 'rowno' ? st : 'hol';
    const k = Math.round(num(env.params.kroki, K_MAX));
    const avatars = Number(str(env.params.awatary, String(AVATARS))) === BIG ? BIG : AVATARS;
    const mode = env.params.stosy === 'wizyty' ? 'wizyty' : 'czas';
    const top = env.params.widok === 'gora';
    const chain = sandboxChain(edge, p, zone, dwellSet);
    const P = chainMatrix(chain);
    const dwell = ZONE_IDS.map((id) => chain.dwell[id].mean);
    const dk = stepDistributions(P, startDist(start), k)[k];
    const dk0 = stepDistributions(P0, startDist(start), k)[k];
    return { edge, p, zone, dwellSet, start, k, avatars, mode, top, P, dwell, dk, dk0, crowd: crowdOf(chain, avatars), crowd0: crowdOf(BASE, avatars), sim: null };
  },
  view: sandboxView,
  readouts(s): Readout[] {
    const shares = sharesNow(s);
    const shares0 = sharesBase(s);
    const out: Readout[] = [
      { label: `rozkład wizyt po ${fmtInt(s.k)} krokach`, text: list(s.dk, share3) },
      { label: 'rozkład stacjonarny (udział wizyt)', text: list(s.crowd.visits, pct1) },
      { label: 'udział czasu (tłok na dłuższą metę)', text: list(s.crowd.time, pct1), strong: true },
      { label: `awatary w stosach (z ${fmtInt(s.avatars)})`, text: list(shares.map((x) => x * s.avatars), av1) },
      { label: 'różnica względem ustawień domyślnych', text: list(shares.map((x, z) => shownDiff(x * s.avatars, shares0[z] * s.avatars)), (d) => fmtSigned(d, 1)) },
    ];
    if (s.sim && s.sim.done > 0) {
      const n = s.sim.done;
      const exact = stepDistributions(s.P, startDist(s.start), SIM.steps)[SIM.steps];
      const dev = Math.max(...s.sim.counts.map((c, z) => Math.abs(c / n - exact[z])));
      const pMax = Math.max(...exact);
      const sd = Math.sqrt((pMax * (1 - pMax)) / n);
      out.push({ label: `symulacja: ${fmtInt(n)} z ${fmtInt(SIM.avatars)} awatarów po ${fmtInt(SIM.steps)} krokach`, text: list(s.sim.counts.map((c) => c / n), pct1) });
      out.push({ label: `dokładnie po ${fmtInt(SIM.steps)} krokach`, text: list(exact, pct1) });
      out.push({
        label: 'największa różnica symulacji od rachunku',
        text: `${pp(dev * 100)} (przy ${fmtInt(n)} awatarach zwykle do ok. ${pp(2 * sd * 100)}; odchylenie standardowe w strefie z udziałem ${pct1(pMax)}: ${pp(sd * 100)})`,
      });
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const c = s.crowd;
    const z = s.zone;
    const sd = sumDigits(c.prods, 2);
    const da = ratioDigits(c.visits[z], c.dwell[z], c.sum, sd, c.time[z], 3);
    const tag = `stos-${ZONE_IDS[z]}`;
    return [
      {
        result: { label: `udział czasu: ${NAMES[z]}`, value: c.time[z], text: fmtFixed(c.time[z], 3), tag },
        expr: [
          '(',
          { label: `udział wizyt: ${NAMES[z]}`, value: c.visits[z], text: fmtFixed(c.visits[z], da), tag },
          '×',
          { label: 'średni czas wizyty [s]', value: c.dwell[z], text: fmtInt(c.dwell[z]) },
          ')',
          '/',
          { label: 'suma iloczynów wszystkich stref [s]', value: c.sum, text: fmtFixed(c.sum, sd) },
        ],
        note: 'Na dłuższą metę: udział wizyt z rozkładu stacjonarnego bieżącej tabeli.',
      },
    ];
  },
  actions: [
    {
      id: 'symuluj',
      label: `symuluj ${fmtInt(SIM.avatars)} awatarów przez ${fmtInt(SIM.steps)} kroków`,
      *run(start, env) {
        const rng = env.rng(STREAM_SIM);
        let counts = new Array<number>(start.P.length).fill(0);
        for (let from = 0; from < SIM.avatars; from += SIM.chunk) {
          const to = Math.min(SIM.avatars, from + SIM.chunk);
          counts = simulateChunk(start.P, start.start, from, to, SIM.steps, rng, counts);
          if (to < SIM.avatars) yield { ...start, sim: { counts, done: to } };
        }
        return { ...start, sim: { counts, done: SIM.avatars } };
      },
      progress: (s) => (s.sim ? s.sim.done / SIM.avatars : 0),
    },
  ],
};
