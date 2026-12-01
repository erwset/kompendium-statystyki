/**
 * Lekcja 4.6 — piaskownica: generator, ziarno, liczba stref, liczba botów i sposób wyznaczania strefy.
 *
 * Widok jak w kroku 4: z lewej pas pierwszych 20 botów, z prawej tabela par kolejnych stref z histogramem.
 * Ustawienia domyślne (norma C, ziarno 2026, 6 stref, 10 000 botów, reszta) dają dokładnie liczby z kroku 4.
 * Ziarno z suwaka albo, po wyborze „losowe”, z ziarna kompendium (`env.seed`).
 */
import { fmtCount, fmtCountCase, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import { BOTS, GENS, K_MAX, SEED, SEED_MAX, ZONE_NAMES, ZONE_N, sandboxRun, usedSeed, type GenId, type Method, type SandboxRun } from './model';
import { compose, legend, mergePieces, niceMax, pairGrid, strip } from './scene';

export interface SandboxState {
  gen: GenId;
  seed: number;
  random: boolean;
  method: Method;
  n: number;
  bots: number;
  k: number;
}

export const BOT_VALUES = [100, 200, 500, 1000, 2000, 5000, 10000];
export const STREAM_SANDBOX = 2;
const STRIP_ROWS = 20;

const int = (v: unknown, fallback: number, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback);
const GEN_IDS = Object.keys(GENS) as GenId[];
const METHODS: Method[] = ['reszta', 'gora', 'ciecie'];

let memo: { key: string; run: SandboxRun } | null = null;
function runOf(s: SandboxState): SandboxRun {
  const key = `${s.gen}|${s.seed}|${s.bots}|${s.method}|${s.n}|${s.k}`;
  if (memo?.key !== key) memo = { key, run: sandboxRun(s.gen, s.seed, s.bots, s.method, s.n, s.k) };
  return memo.run;
}

const methodText = (s: SandboxState): string => (s.method === 'reszta' ? `stan % ${fmtInt(s.n)}` : s.method === 'gora' ? `stan × ${fmtInt(s.n)} / zakres` : `(stan / 2^${fmtInt(s.k)}) % ${fmtInt(s.n)}`);
const zoneName = (n: number) => (z: number): string => (n === ZONE_N ? ZONE_NAMES[z] : `strefa ${fmtInt(z)}`);

function scene(s: SandboxState): SceneSpec {
  const r = runOf(s);
  const p = Math.min(1.75, 10.5 / s.n);
  const piece = mergePieces(
    strip(r.run.zones.slice(0, STRIP_ROWS), STRIP_ROWS, 1, zoneName(s.n)),
    pairGrid({
      id: 'a',
      x0: -4.2,
      yTop: 4.0,
      pitch: p,
      n: s.n,
      pairs: r.run.pairs,
      pairMax: Math.max(1, ...r.run.pairs),
      hist: r.run.hist,
      histMax: niceMax(Math.max(...r.run.hist)),
      histH: 3.2,
      title: `strefa = ${methodText(s)}, ${fmtCount(s.bots, 'bot', 'boty', 'botów')}`,
      rowHeaders: true,
      histValues: s.n <= ZONE_N,
    }),
  );
  piece.labels.push(
    ...legend(
      [
        { text: 'niebieski klocek: numer strefy parzysty, szary: nieparzysty', color: 'blue' },
        { text: 'pomarańczowy obrys w tabeli: komórka bez ani jednej pary', color: 'orange' },
      ],
      -4.2,
      -9.6,
    ),
  );
  return compose(piece, 'Pas: pierwsze boty i ich strefy. Tabela: wiersz to strefa bota, kolumna — strefa następnego, słupek — liczba takich par.');
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'gen', label: 'Generator', kind: 'choice', default: 'glibc', options: GEN_IDS.map((id) => ({ value: id, label: GENS[id].label })) },
    { id: 'ziarno', label: 'Ziarno generatora', kind: 'slider', default: SEED, min: 0, max: SEED_MAX, step: 1, format: (v) => fmtInt(v) },
    {
      id: 'start',
      label: 'Skąd ziarno',
      kind: 'choice',
      default: 'suwak',
      options: [
        { value: 'suwak', label: 'z suwaka' },
        { value: 'losowe', label: 'losowe (z ziarna kompendium)' },
      ],
    },
    { id: 'n', label: 'Liczba stref', kind: 'slider', default: ZONE_N, min: 2, max: 12, step: 1, format: (v) => fmtInt(v) },
    { id: 'boty', label: 'Liczba botów', kind: 'slider', default: BOTS, min: BOT_VALUES[0], max: BOT_VALUES[BOT_VALUES.length - 1], values: BOT_VALUES, scale: 'log', format: (v) => fmtInt(v) },
    {
      id: 'metoda',
      label: 'Jak wyznaczyć strefę',
      kind: 'choice',
      default: 'reszta',
      options: [
        { value: 'reszta', label: 'reszta: stan % n' },
        { value: 'gora', label: 'górna część: stan × n / zakres' },
        { value: 'ciecie', label: 'po odcięciu k niskich bitów: (stan / 2^k) % n' },
      ],
    },
    { id: 'k', label: 'Odcięte niskie bity k', help: 'Działa tylko przy metodzie „po odcięciu”.', kind: 'slider', default: 0, min: 0, max: K_MAX, step: 1, format: (v) => fmtInt(v) },
  ],
  intro: `Wybierz generator, liczbę stref i sposób wyznaczania strefy. Przy ustawieniach domyślnych widzisz to samo co w kroku 4: tabela par ma puste komórki w szachownicę. Przełącz metodę na „górna część” i puste komórki znikną. Przy metodzie „po odcięciu” zwiększaj k: przy ${fmtCountCase(ZONE_N, 'strefie', 'strefach')} puste komórki znikają już od k = 1, ale przy małym k licznik serii wciąż odbiega od uczciwego, a okres używanego bitu rośnie tylko dwukrotnie na każdy odcięty bit (pułapka 2). Tabela par nie wyłapuje każdego rytmu. Spróbuj też generatora minstd i parzystej liczby stref. Wybór „losowe” bierze ziarno generatora z pola „Ziarno” pod sceną.`,
  init(env): SandboxState {
    const random = env.params.start === 'losowe';
    const gen = GEN_IDS.includes(env.params.gen as GenId) ? (env.params.gen as GenId) : 'glibc';
    const seed = random ? env.rng(STREAM_SANDBOX).int(0, SEED_MAX) : int(env.params.ziarno, SEED, 0, SEED_MAX);
    return {
      gen,
      seed,
      random,
      method: METHODS.includes(env.params.metoda as Method) ? (env.params.metoda as Method) : 'reszta',
      n: int(env.params.n, ZONE_N, 2, 12),
      bots: int(env.params.boty, BOTS, BOT_VALUES[0], BOT_VALUES[BOT_VALUES.length - 1]),
      k: int(env.params.k, 0, 0, K_MAX),
    };
  },
  view: (s) => scene(s),
  readouts(s): Readout[] {
    const r = runOf(s);
    const st = r.run.stats;
    const out: Readout[] = [2, 4, 8].map((d, i) => ({
      label: `okres reszty z ${d}`,
      text: r.periods[i] === null ? `brak powtórzenia w ${fmtInt(s.bots)} botach` : fmtInt(r.periods[i] as number),
      tag: 'okres',
      strong: d === 2,
    }));
    out.push(
      { label: 'puste komórki w tabeli par', text: `${fmtInt(st.empty)} z ${fmtInt(s.n * s.n)}`, tag: 'pusta', strong: true },
      { label: 'pary „ta sama strefa”', text: `${fmtPct(st.same / st.pairs, 1)} (uczciwie ${fmtPct(1 / s.n, 1)})`, tag: 'para' },
      { label: `serie: ${r.bitLabel}`, text: `${fmtInt(r.runs)} (uczciwie ok. ${fmtInt(s.bots / 2)})`, tag: 'serie' },
    );
    const used = usedSeed(s.gen, s.seed);
    if (used !== s.seed) out.push({ label: 'ziarno użyte', text: `${fmtInt(used)} (zero zostawia ten generator w miejscu)` });
    else if (s.random) out.push({ label: 'ziarno generatora (losowe)', text: fmtInt(used) });
    return out;
  },
  formulas(s): LiveFormula[] {
    const r = runOf(s);
    const x = r.states[0];
    const m = GENS[s.gen].params.modulus;
    const t = (label: string, value: number, text: string = fmtInt(value)) => ({ label, value, text });
    const stan = t('stan pierwszego bota', x);
    const zone = r.run.zones[0];
    if (s.method === 'reszta') return [{ result: t('strefa', zone), expr: [stan, 'modulo', t('liczba stref', s.n)] }];
    if (s.method === 'gora') {
      const ratio = (x * s.n) / m;
      return [
        { result: t('wynik dzielenia', ratio, fmtFixed(ratio, 2)), expr: [stan, '×', t('liczba stref', s.n), '/', t('zakres generatora', m)] },
        { result: t('strefa', zone), expr: ['część całkowita (', t('wynik dzielenia', ratio, fmtFixed(ratio, 2)), ')'] },
      ];
    }
    const cut = Math.floor(x / 2 ** s.k);
    return [
      { result: t('stan po odcięciu', cut), expr: ['część całkowita (', stan, '/', t('dzielnik 2^k', 2 ** s.k), ')'] },
      { result: t('strefa', zone), expr: [t('stan po odcięciu', cut), 'modulo', t('liczba stref', s.n)] },
    ];
  },
};
