/**
 * Lekcja 5.2 — piaskownica: źródło próby (cała Stacja / kanał beta / własny skład), liczebność próby,
 * liczba strzałów. Jedna tarcza z przodu; odczyty: środek strzałów, przesunięcie (prawda jest znana),
 * rozrzut strzałów i średnia odległość od prawdy — osobno dla każdej osi.
 */
import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import type { Demo, LiveFormula, Readout } from '../../engine/types';
import { SHARES_ALL, SHARES_BETA, STREAM_SANDBOX, TRUTH, cloudStats, drawCloud, meanCrashDistance, meanDistance, normalize, seMean, seProp, truthOf, type Cloud, type Shares, type Truth } from './model';
import { frontScene, frontShots, ms, msSigned, pct, ppt, sesjach, sesjiDop, shareText } from './scene';

export interface SandboxState {
  source: 'stacja' | 'beta' | 'wlasny';
  /** Skład źródła po przeliczeniu do 100% (ułamki). */
  shares: Shares;
  /** Czy wszystkie trzy suwaki stały na zerze (wtedy liczymy po równo). */
  allZero: boolean;
  cloud: Cloud;
}

const N_VALUES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
const K_VALUES = [10, 20, 50, 100, 200, 500];
const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function sharesOf(env: { params: Record<string, unknown> }): { source: SandboxState['source']; shares: Shares; allZero: boolean } {
  const v = env.params.zrodlo;
  const source = v === 'beta' || v === 'wlasny' ? v : 'stacja';
  if (source === 'stacja') return { source, shares: SHARES_ALL, allZero: false };
  if (source === 'beta') return { source, shares: SHARES_BETA, allZero: false };
  const raw = [num(env.params.slaby, 25), num(env.params.sredni, 45), num(env.params.mocny, 30)];
  return { source, shares: normalize(raw), allZero: raw[0] + raw[1] + raw[2] <= 0 };
}

const SOURCE_LABEL = { stacja: 'cała Stacja', beta: 'kanał beta', wlasny: 'własny skład' };

function truth(s: SandboxState): Truth {
  return truthOf(s.shares);
}

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'zrodlo',
      label: 'Źródło próby',
      kind: 'choice',
      default: 'stacja',
      options: [
        { value: 'stacja', label: 'cała Stacja' },
        { value: 'beta', label: 'kanał beta' },
        { value: 'wlasny', label: 'własny skład' },
      ],
    },
    { id: 'slaby', label: 'Własny skład: słaby sprzęt', help: 'Działa przy źródle „własny skład”. Trzy udziały są przeliczane do 100%.', kind: 'slider', default: 25, min: 0, max: 100, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'sredni', label: 'Własny skład: średni sprzęt', kind: 'slider', default: 45, min: 0, max: 100, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'mocny', label: 'Własny skład: mocny sprzęt', kind: 'slider', default: 30, min: 0, max: 100, step: 5, format: (v) => `${fmtInt(v)}%` },
    { id: 'n', label: 'Liczebność próby (sesje)', kind: 'slider', default: 100, values: N_VALUES, scale: 'log', format: fmtInt },
    { id: 'strzaly', label: 'Liczba strzałów (prób)', kind: 'slider', default: 100, values: K_VALUES, scale: 'log', format: fmtInt },
  ],
  intro: `Każdy strzał to jedna próba ze źródła, które wybierzesz. Sprawdź: co robi z chmurą liczebność próby, a co źródło; przy jakim własnym składzie przesunięcie znika niezależnie od liczebności (podpowiedź: ${shareText(SHARES_ALL)}); czy przy ${sesjach(N_VALUES[N_VALUES.length - 1])} z beta średnia odległość od prawdy zbliża się do zera, czy zostaje przy przesunięciu.`,
  init(env) {
    const { source, shares, allZero } = sharesOf(env);
    const n = num(env.params.n, 100);
    const k = num(env.params.strzaly, 100);
    return { source, shares, allZero, cloud: drawCloud(env.rng(STREAM_SANDBOX), shares, n, k) };
  },
  view(s) {
    const st = cloudStats(s.cloud);
    return frontScene({
      shots: frontShots(s.source === 'beta' ? 'beta' : 'stacja', s.cloud),
      center: st,
      title: `${SOURCE_LABEL[s.source]} (${shareText(s.shares)}), próby po ${sesjiDop(s.cloud.n)}`,
      caption: 'Pomarańczowe kulki: oszacowania z kolejnych prób, pomarańczowy krzyżyk: ich środek. Krzyżyk w pierścieniach: prawda dla całej Stacji.',
    });
  },
  readouts(s): Readout[] {
    const tr = truth(s);
    const st = cloudStats(s.cloud);
    const dx = meanDistance(s.cloud.ms, TRUTH.ms).mean;
    const dy = meanCrashDistance(s.cloud, TRUTH.crash);
    return [
      { label: 'skład źródła (słaby / średni / mocny)', text: s.allZero ? `${shareText(s.shares)} — wszystkie suwaki na zerze, liczymy po równo` : shareText(s.shares) },
      { label: 'środek strzałów', text: `${ms(st.cx)}; ${pct(st.cy, 2)}`, tag: 'srodek' },
      { label: 'przesunięcie czasu klatki (rachunek, prawda znana)', text: msSigned(tr.ms - TRUTH.ms), strong: true },
      { label: 'przesunięcie odsetka awarii (rachunek, punkty procentowe)', text: fmtSigned((tr.crash - TRUTH.crash) * 100, 2) },
      { label: 'rozrzut strzałów', text: `${ms(st.sx)}; ${ppt(st.sy * 100)}`, tag: 'strzaly' },
      { label: 'błąd standardowy z rachunku', text: `${ms(seMean(tr.sd, s.cloud.n))}; ${ppt(seProp(tr.crash, s.cloud.n) * 100)}` },
      { label: 'średnia odległość strzału od prawdy', text: `${ms(dx)}; ${ppt(dy * 100)}`, strong: true },
    ];
  },
  formulas(s): LiveFormula[] {
    const tr = truth(s);
    const c = Math.round(tr.ms * 100) / 100;
    const p = Math.round(TRUTH.ms * 100) / 100;
    const sd = Math.round(tr.sd * 100) / 100;
    return [
      {
        result: { label: 'przesunięcie oszacowania czasu klatki (ms)', value: c - p, text: fmtFixed(c - p, 2), tag: 'srodek' },
        expr: [
          { label: 'środek wyników ze źródła (rachunek, ms)', value: c, text: fmtFixed(c, 2), tag: 'srodek' },
          '−',
          { label: 'prawda (ms)', value: p, text: fmtFixed(p, 2), tag: 'prawda' },
        ],
        note: 'Środek wyników to średnia ważona czasów klas z wagami równymi składowi źródła. Liczebność próby w nim nie występuje.',
      },
      {
        result: { label: 'błąd standardowy oszacowania czasu klatki (ms)', value: sd / Math.sqrt(s.cloud.n), text: fmtFixed(sd / Math.sqrt(s.cloud.n), 3), tag: 'strzaly' },
        expr: [
          { label: 'odchylenie standardowe sesji w źródle (ms)', value: sd, text: fmtFixed(sd, 2) },
          '/',
          'pierwiastek z (',
          { label: 'liczebność próby', value: s.cloud.n, text: fmtInt(s.cloud.n) },
          ')',
        ],
        note: 'Ten wzór mierzy rozrzut wokół środka wyników, nie odległość od prawdy: o przesunięciu nic nie wie.',
      },
    ];
  },
};
