/**
 * Lekcja 2.15 — piaskownica: cztery panele z przełącznikiem.
 *   (a) bity identyfikatora, liczba sesji (skala log), „jakakolwiek para / ktoś trafia w moją sesję”, powtórz 1 000 razy;
 *   (b) liczba skrzyń, „gra wie / gra otwiera losowo”, rozegraj 1 000 rund;
 *   (c) rozrzut logarytmów długości (jedna klasa sprzętu): ankieta / logi;
 *   (d) szansa zgłoszenia sesji z jedną wadą (i bez wad), „wszystkie / tylko zgłoszone”, tabela 2×2.
 * Stan liczy tylko bieżący panel (pozostałe pola są puste).
 */
import { fmtCount, fmtFixed, fmtInt, fmtPct } from '../../engine/format';
import type { Demo, DemoAction, Env, LiveFormula, Readout, SceneSpec } from '../../engine/types';
import {
  B_BATCH,
  B_BOXES,
  BITS_16,
  BOXES,
  EXACT_MAX_BITS,
  SEED_BITS,
  D_NONE,
  D_EXAMPLE_ONE,
  D_ONE,
  ID_BITS,
  A_N,
  SIGMA,
  SIGMA_SLIDER,
  STREAM_SANDBOX,
  WORLD_MOMENTS,
  categories,
  clipTotal,
  collisionChance,
  collisionStats,
  countOnes,
  cross,
  drawBerk,
  drawDurations,
  drawIds,
  drawMoments,
  drawReports,
  drawRounds,
  freeTotal,
  lengthBiasedMean,
  mineChance,
  pairsOf,
  plainMean,
  share,
  simulateAnyCollision,
  simulateMineHit,
  stayTheory,
  sums,
  switchTheory,
  tallyRounds,
  valuesOf,
  type BerkFlags,
  type Cross,
  type RoundTally,
} from './model';
import { F_STEP, barsParts, chartParts, compose, frac, minut, pctOr, rund, sesji, squareParts, worldParts } from './scene';

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export const N_SLIDER = { min: 10, max: 200_000 };
export const BITS_SLIDER = { min: 8, max: 32 };
export const REPS = 1_000;
/** Bezpiecznik akcji „powtórz”: najwyżej tyle losowań identyfikatorów razem (przeglądarka nie zamarza). */
export const REP_BUDGET = 5_000_000;

export interface SandboxState {
  panel: 'a' | 'b' | 'c' | 'd';
  a: { bits: number; n: number; mine: boolean; drawPairs: number; drawMine: boolean; reps: number; repHits: number } | null;
  b: { k: number; random: boolean; tally: RoundTally; batches: number } | null;
  c: { sigma: number; dur: Float64Array; moments: Float64Array } | null;
  d: { one: number; none: number; only: boolean; berk: BerkFlags; reported: Uint8Array } | null;
}

/** Strumień porcji rund numer b (każda porcja ma własnego potomka). */
const batchRng = (env: Env, b: number) => env.rng(STREAM_SANDBOX + 2).fork(b + 1);

function init(env: Env): SandboxState {
  const p = env.params;
  const panel = (['a', 'b', 'c', 'd'].includes(String(p.panel)) ? p.panel : 'a') as SandboxState['panel'];
  const s: SandboxState = { panel, a: null, b: null, c: null, d: null };
  if (panel === 'a') {
    const bits = Math.round(num(p.bity, ID_BITS));
    const n = Math.round(num(p.sesje, A_N));
    const ids = drawIds(n, bits, env.rng(STREAM_SANDBOX + 1));
    s.a = { bits, n, mine: p.moja === true, drawPairs: collisionStats(ids).pairs, drawMine: Array.prototype.some.call(ids.subarray(1), (v: number) => v === ids[0]), reps: 0, repHits: 0 };
  } else if (panel === 'b') {
    const k = Math.round(num(p.skrzynie, BOXES));
    const random = p.losowo === true;
    s.b = { k, random, tally: tallyRounds(drawRounds(B_BATCH, k, batchRng(env, 0)), random), batches: 1 };
  } else if (panel === 'c') {
    const sigma = Number(num(p.rozrzut, SIGMA).toFixed(2));
    const dur = drawDurations(env.rng(STREAM_SANDBOX + 3), sigma, true);
    s.c = { sigma, dur, moments: drawMoments(sums(dur).total, WORLD_MOMENTS, env.rng(STREAM_SANDBOX + 4)) };
  } else {
    const one = num(p.jedna, 1);
    const none = num(p.zadna, 0);
    const berk = drawBerk(env.rng(STREAM_SANDBOX + 5));
    s.d = { one, none, only: p.zgloszone === true, berk, reported: drawReports(berk, one, none, env.rng(STREAM_SANDBOX + 6)) };
  }
  return s;
}

// ───────────────────────────── obraz ─────────────────────────────

const visibleCross = (d: NonNullable<SandboxState['d']>): Cross => cross(d.berk, d.only ? d.reported : undefined);

function view(s: SandboxState): SceneSpec {
  if (s.a) {
    const N = valuesOf(s.a.bits);
    return compose(
      F_STEP,
      chartParts(F_STEP, {
        N,
        domain: [N_SLIDER.min, N_SLIDER.max],
        log: true,
        n: s.a.n,
        show: s.a.mine ? 'mine' : 'any',
        title: `identyfikator ${fmtInt(s.a.bits)}-bitowy: ${fmtInt(N)} wartości`,
        caption: `Pomarańczowa krzywa: jakakolwiek para sesji z tym samym identyfikatorem; niebieska: ktoś trafia w identyfikator jednej konkretnej sesji. Kreska: ${sesji(s.a.n)}.`,
      }),
    );
  }
  if (s.b) {
    const t = s.b.tally;
    return compose(
      F_STEP,
      barsParts(
        F_STEP,
        {
          t,
          k: s.b.k,
          random: s.b.random,
          region: { top: F_STEP.h / 2, bottom: -F_STEP.h / 2 },
          capacity: Math.max(t.stay, t.sw, 1) * 1.05,
          title: `${fmtInt(s.b.k)} skrzyń, ${s.b.random ? 'gra otwiera losowo' : 'gra wie'}: ${rund(t.valid)} ważnych`,
          caption: 'Dół kolumny pomarańczowy: wygrane, góra niebieska: przegrane. Przerywana kreska: wynik z rachunku.',
        },
        { stay: stayTheory(s.b.k, s.b.random), sw: switchTheory(s.b.k, s.b.random) },
      ),
    );
  }
  if (s.c) {
    const w = worldParts({
      d: s.c.dur,
      moments: s.c.moments,
      shown: s.c.moments.length,
      region: { top: F_STEP.h / 2 - 1, bottom: -2 },
      title: `${sesji(s.c.dur.length)}, jedna klasa sprzętu, rozrzut logarytmów ${fmtFixed(s.c.sigma, 1)}`,
      readouts: [`średnia z logów: ${minut(plainMean(s.c.dur))}`, `średnia z ankiety: ${minut(lengthBiasedMean(s.c.dur))}`],
    });
    return compose(F_STEP, { ...w, caption: 'Sesje jedna za drugą w czterech wierszach; kropki to losowe chwile ankiety, pomarańczowe sesje zostały złapane.' });
  }
  const d = s.d!;
  const c = visibleCross(d);
  return compose(
    F_STEP,
    squareParts(F_STEP, {
      flags: d.berk,
      visible: d.only ? d.reported : null,
      title: d.only ? `tylko zgłoszone: ${sesji(countOnes(d.reported))}` : `wszystkie sesje: ${fmtInt(d.berk.cat.length)}`,
      side: c,
      table: true,
      tableTitle: d.only ? 'Zgłoszone sesje' : 'Wszystkie sesje',
      caption: d.only ? 'Wygaszone sesje nie trafiły do zgłoszeń. Tabela i odsetki po prawej liczą tylko widoczne sesje.' : 'Wszystkie sesje Stacji. Przełącz na „tylko zgłoszone”, żeby zobaczyć, co widzi zespół jakości.',
    }),
  );
}

function readouts(s: SandboxState): Readout[] {
  if (s.a) {
    const N = valuesOf(s.a.bits);
    const any = collisionChance(s.a.n, N);
    const mine = mineChance(s.a.n, N);
    const out: Readout[] = [
      { label: 'jakakolwiek para (rachunek)', text: fmtFixed(any, 3), value: any, tag: 'jakakolwiek', strong: !s.a.mine },
      { label: 'ktoś trafia w moją sesję (rachunek)', text: fmtFixed(mine, 3), value: mine, tag: 'moja', strong: s.a.mine },
      { label: 'w jednym losowaniu', text: s.a.mine ? (s.a.drawMine ? 'ktoś trafił w moją sesję' : 'nikt nie trafił w moją sesję') : `kolizji: ${fmtInt(s.a.drawPairs)}` },
    ];
    if (s.a.reps > 0) {
      const f = s.a.repHits / s.a.reps;
      out.push({ label: `odsetek powtórzeń z ${s.a.mine ? 'trafieniem' : 'kolizją'} (z ${fmtInt(s.a.reps)})`, text: fmtFixed(f, 3), value: f, strong: true });
    }
    return out;
  }
  if (s.b) {
    const t = s.b.tally;
    const th = switchTheory(s.b.k, s.b.random);
    return [
      { label: 'zmiana wygrywa (rachunek)', text: fmtFixed(th, 3), value: th, tag: 'zmienia-wygrana', strong: true },
      { label: 'zmiana wygrywa (rundy)', text: pctOr(share(t.swWin, t.sw)), ...(t.sw > 0 ? { value: t.swWin / t.sw } : {}), tag: 'zmienia-wygrana' },
      { label: 'zostanie wygrywa (rundy)', text: pctOr(share(t.stayWin, t.stay)), ...(t.stay > 0 ? { value: t.stayWin / t.stay } : {}), tag: 'zostaje-wygrana' },
      { label: 'rundy unieważnione', text: fmtInt(t.invalid), value: t.invalid },
    ];
  }
  if (s.c) {
    // ten sam iloraz co we wzorze obok: z średnich zaokrąglonych do jednego miejsca
    const { b, m } = shownMeans(s.c.dur);
    const th = Math.exp(s.c.sigma * s.c.sigma);
    return [
      { label: 'ankieta / logi (z sesji)', text: fmtFixed(b / m, 2), value: b / m, strong: true },
      { label: 'ankieta / logi (rachunek: e do potęgi rozrzut²)', text: fmtFixed(th, 2), value: th },
    ];
  }
  const d = s.d!;
  const c = visibleCross(d);
  const zc = share(c.clipCrash, clipTotal(c));
  const zb = share(c.freeCrash, freeTotal(c));
  return [
    { label: 'awaria wśród widocznych z przycięciem', text: pctOr(zc), ...(Number.isFinite(zc) ? { value: zc } : {}), tag: 'awaria-z', strong: true },
    { label: 'awaria wśród widocznych bez przycięcia', text: pctOr(zb), ...(Number.isFinite(zb) ? { value: zb } : {}), tag: 'awaria-bez', strong: true },
    { label: 'zgłoszone sesje', text: fmtInt(countOnes(d.reported)), value: countOnes(d.reported) },
  ];
}

/** Średnia z ankiety i z logów zaokrąglone do jednego miejsca — tak, jak stoją we wzorze panelu (c). */
function shownMeans(dur: Float64Array): { b: number; m: number } {
  return { b: Number(lengthBiasedMean(dur).toFixed(1)), m: Number(plainMean(dur).toFixed(1)) };
}

function formulas(s: SandboxState): LiveFormula[] {
  if (s.a) {
    const N = valuesOf(s.a.bits);
    const pairs = pairsOf(s.a.n);
    return [
      {
        result: { label: 'oczekiwana liczba kolizji', value: pairs / N, text: fmtFixed(pairs / N, 3), tag: 'jakakolwiek' },
        expr: [{ label: 'liczba par', value: pairs, text: fmtInt(pairs) }, '/', { label: 'liczba wartości', value: N, text: fmtInt(N) }],
        note:
          s.a.bits > EXACT_MAX_BITS
            ? `Powyżej ${fmtInt(EXACT_MAX_BITS)} bitów szansę kolizji liczymy przybliżeniem 1 − e do potęgi (−pary / liczba wartości), gdzie e ≈ ${fmtFixed(Math.E, 3)}.`
            : `Do ${fmtInt(EXACT_MAX_BITS)} bitów szansa kolizji to dokładny iloczyn szans kolejnych ominięć.`,
      },
    ];
  }
  if (s.b) {
    const k = s.b.k;
    if (s.b.random) return [];
    return [
      {
        result: { label: 'zmiana wygrywa', value: (k - 1) / k, text: fmtFixed((k - 1) / k, 3), tag: 'zmienia-wygrana' },
        expr: ['(', { label: 'skrzynie', value: k, text: fmtInt(k) }, '−', '1', ')', '/', { label: 'skrzynie', value: k, text: fmtInt(k) }],
        note: `Gra otwiera ${fmtInt(k - 2)} z pozostałych skrzyń, wszystkie puste; zmiana wygrywa, gdy pierwszy wybór był chybiony (${frac(k - 1, k)}).`,
      },
    ];
  }
  if (s.c) {
    const { b, m } = shownMeans(s.c.dur);
    return [
      {
        result: { label: 'ankieta / logi', value: b / m, text: fmtFixed(b / m, 2) },
        expr: [{ label: 'średnia z ankiety', value: b, text: fmtFixed(b, 1), tag: 'trafione' }, '/', { label: 'średnia z logów', value: m, text: fmtFixed(m, 1), tag: 'sesje' }],
        note: 'Przy jednej klasie sprzętu w rachunku wychodzi e do potęgi (rozrzut logarytmów do kwadratu). Bez rozrzutu wszystkie sesje są równe i obie średnie się pokrywają.',
      },
    ];
  }
  const d = s.d!;
  const cat = categories(d.berk);
  const by = [0, 0, 0, 0];
  for (let i = 0; i < cat.length; i++) if (d.reported[i]) by[cat[i]]++;
  const total = by[0] + by[1] + by[2] + by[3];
  return [
    {
      result: { label: 'zgłoszone sesje', value: total, text: fmtInt(total), tag: 'zgloszone' },
      expr: [
        { label: 'obie wady (zawsze)', value: by[3], text: fmtInt(by[3]), tag: 'awaria-z' },
        '+',
        { label: `tylko awaria × ${fmtFixed(d.one, 2)}`, value: by[1], text: fmtInt(by[1]), tag: 'awaria-bez' },
        '+',
        { label: `tylko przycięcie × ${fmtFixed(d.one, 2)}`, value: by[2], text: fmtInt(by[2]), tag: 'przyciecie' },
        '+',
        { label: `bez wad × ${fmtFixed(d.none, 2)}`, value: by[0], text: fmtInt(by[0]), tag: 'bez-wad' },
      ],
    },
  ];
}

// ───────────────────────────── akcje ─────────────────────────────

const repeat: DemoAction<SandboxState> = {
  id: 'powtorz',
  label: `(a) powtórz ${fmtInt(REPS)} razy`,
  *run(s, env) {
    if (!s.a) return s;
    const a = s.a;
    const rng = env.rng(STREAM_SANDBOX + 7).fork(a.reps + 1);
    let hits = 0;
    let done = 0;
    let work = 0;
    while (done < REPS && (done === 0 || work < REP_BUDGET)) {
      hits += (a.mine ? simulateMineHit(a.n, a.bits, rng) : simulateAnyCollision(a.n, a.bits, rng)) ? 1 : 0;
      done++;
      work += a.mine ? 1 : Math.min(a.n, 3 * Math.sqrt(valuesOf(a.bits)));
      if (done % 100 === 0 && done < REPS) yield { ...s, a: { ...a, reps: a.reps + done, repHits: a.repHits + hits } };
    }
    return { ...s, a: { ...a, reps: a.reps + done, repHits: a.repHits + hits } };
  },
};

const play: DemoAction<SandboxState> = {
  id: 'rozegraj',
  label: `(b) rozegraj ${fmtInt(B_BATCH)} rund`,
  *run(s, env) {
    if (!s.b) return s;
    const b = s.b;
    const t = tallyRounds(drawRounds(B_BATCH, b.k, batchRng(env, b.batches)), b.random);
    const sum: RoundTally = {
      stay: b.tally.stay + t.stay,
      stayWin: b.tally.stayWin + t.stayWin,
      sw: b.tally.sw + t.sw,
      swWin: b.tally.swWin + t.swWin,
      invalid: b.tally.invalid + t.invalid,
      missed: b.tally.missed + t.missed,
      valid: b.tally.valid + t.valid,
    };
    return { ...s, b: { ...b, tally: sum, batches: b.batches + 1 } };
  },
};

export const sandbox: Demo<SandboxState> = {
  params: [
    {
      id: 'panel',
      label: 'Panel',
      kind: 'choice',
      default: 'a',
      options: [
        { value: 'a', label: '(a) kolizje identyfikatorów' },
        { value: 'b', label: '(b) skrzynie w Arenie' },
        { value: 'c', label: '(c) ankieta w losowej chwili' },
        { value: 'd', label: '(d) zgłoszenia' },
      ],
    },
    { id: 'bity', label: '(a) bity identyfikatora', kind: 'slider', default: ID_BITS, min: BITS_SLIDER.min, max: BITS_SLIDER.max, step: 1, format: (v) => `${fmtCount(v, 'bit', 'bity', 'bitów')}: ${fmtInt(valuesOf(v))} wartości` },
    { id: 'sesje', label: '(a) liczba sesji', kind: 'slider', default: A_N, min: N_SLIDER.min, max: N_SLIDER.max, step: 1, scale: 'log', format: (v) => sesji(Math.round(v)) },
    { id: 'moja', label: '(a) ktoś trafia w moją sesję (zamiast: jakakolwiek para)', kind: 'toggle', default: false },
    { id: 'skrzynie', label: '(b) liczba skrzyń', kind: 'slider', default: BOXES, min: B_BOXES.min, max: B_BOXES.max, step: 1, format: (v) => fmtInt(v) },
    { id: 'losowo', label: '(b) gra otwiera losowo (zamiast: gra wie)', kind: 'toggle', default: false },
    { id: 'rozrzut', label: '(c) rozrzut logarytmów długości', kind: 'slider', default: SIGMA, min: SIGMA_SLIDER.min, max: SIGMA_SLIDER.max, step: SIGMA_SLIDER.step, format: (v) => fmtFixed(v, 1) },
    { id: 'jedna', label: '(d) szansa zgłoszenia sesji z jedną wadą', kind: 'slider', default: 1, min: D_ONE.min, max: D_ONE.max, step: D_ONE.step, format: (v) => fmtPct(v) },
    { id: 'zadna', label: '(d) szansa zgłoszenia sesji bez wad', kind: 'slider', default: 0, min: D_NONE.min, max: D_NONE.max, step: D_NONE.step, format: (v) => fmtPct(v) },
    { id: 'zgloszone', label: '(d) tylko zgłoszone (zamiast: wszystkie)', kind: 'toggle', default: false },
  ],
  intro: `Wybierz panel; suwaki z jego literą działają tylko w nim. (a) Sprawdź, ile sesji wystarcza do kolizji przy ${fmtInt(BITS_16)} i ${fmtInt(SEED_BITS)} bitach. (b) Zwiększ liczbę skrzyń przy grze, która wie, potem przełącz na grę losową. (c) Ustaw rozrzut na zero i zwiększaj. (d) Przełącz na „tylko zgłoszone” i zmieniaj obie szanse zgłoszenia: odsetki awarii w pasach zwykle się rozjeżdżają, gdy zgłoszenie zależy od wad. Wyjątek: szansa dla sesji bez wad równa kwadratowi szansy dla jednej wady (np. ${fmtPct(D_EXAMPLE_ONE)} i ${fmtPct(D_EXAMPLE_ONE * D_EXAMPLE_ONE)}). Wtedy pasy różnią się tylko losowo, bo filtr nie wiąże wad ze sobą. Gdy szansa bez wad jest większa od tego kwadratu, zależność wśród zgłoszonych staje się dodatnia.`,
  init,
  view,
  readouts,
  formulas,
  actions: [repeat, play],
};
