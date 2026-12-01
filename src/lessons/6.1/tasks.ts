/**
 * Lekcja 6.1 — pięć zadań ze specyfikacji: 1 predykcja (zakres średnich przy 9 sesjach), 2 wybór (co zwęża),
 * 3 liczbowe (0,78 ms → próby po 100), 4 znajdź błąd (jedna próba a obciążenie), 5 manipulacja (najmniejsza
 * liczebność dająca ≥ 95% średnich w ±1 ms). Liczby w treściach: stałe z model.ts i rachunek bez losowania (THEORY).
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { CameraSpec, Demo, LabelItem, LineSeries, Readout, Task } from '../../engine/types';
import { mean } from '../../stats/describe';
import { finitePopulationCorrection } from '../../stats/sampling';
import {
  AXIS,
  MAX_N,
  MIDDLE,
  N_VALUES,
  POP_BIN,
  POP_N,
  REPS,
  SAMPLE_N,
  SHARE_THRESHOLD,
  STREAM_POP,
  DEFAULT_POP,
  THEORY,
  K95,
  Z1_HIT_SHARE,
  Z1_HIT_WIDTH,
  Z1_N,
  Z2_BIG_POP,
  Z3,
  Z4_MEAN,
  Z5,
  countIn,
  drawOrderedSamples,
  drawPopulation,
  middleRange,
  resultsOf,
  shown,
  stepNo,
} from './model';
import { flatAxis, flatHist, ms, prob, przySesjach, sesji, zSesji, type Domain } from './scene';

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0.4, 0], viewHeight: 11, viewWidth: 21 };
const HX0 = -8.5;
const HX1 = 8.5;
const STREAM_Z1 = 31;
const STREAM_Z5 = 51;

/** Przypis: skąd liczby w rachunku różnią się od tych z kroków. */
const theoryNote = (withMean: boolean): string =>
  withMean
    ? ` (${fmtFixed(THEORY.sd, 2)} ms i ${fmtFixed(THEORY.mean, 2)} ms to wartości z przepisu generatora. Populacja wylosowana w krokach dała ${fmtFixed(DEFAULT_POP.sd, 2)} ms i ${fmtFixed(DEFAULT_POP.mean, 2)} ms, a wynik zadania się nie zmienia.)`
    : ` (${fmtFixed(THEORY.sd, 2)} ms to odchylenie z przepisu generatora. Populacja wylosowana w krokach dała ${fmtFixed(DEFAULT_POP.sd, 2)} ms, a wynik zadania się nie zmienia.)`;

/** Rachunek bez losowania: typowa odległość średniej z n sesji od prawdy (odchylenie / pierwiastek z n). */
const typical = (n: number): number => THEORY.sd / Math.sqrt(n);

// ───────────────────────────── zadanie 1: predykcja przy 9 sesjach ─────────────────────────────

export interface RangeState {
  pop: Float64Array;
  means: Float64Array;
  lo: number;
  hi: number;
}

const rangeDemo: Demo<RangeState> = {
  params: [],
  init(env) {
    const pop = drawPopulation('arena', env.rng(STREAM_POP)).values;
    const idx = drawOrderedSamples(POP_N, Z1_N, REPS, env.rng(STREAM_Z1));
    const means = resultsOf(pop, idx, Z1_N, REPS, Z1_N, 'mean', SHARE_THRESHOLD.arena);
    const r = middleRange(means);
    return { pop, means, lo: r.lo, hi: r.hi };
  },
  view(s) {
    const x = (v: number): number => HX0 + ((v - AXIS[0]) / (AXIS[1] - AXIS[0])) * (HX1 - HX0);
    const topY = 0.9;
    const botY = -4;
    const by = topY + 3.0;
    const lines: LineSeries[] = [
      { key: 'zakres', points: [[x(s.lo), by, 0.3], [x(s.hi), by, 0.3]], color: 'ink', width: 3, tags: ['zakres'] },
      { key: 'zakres-l', points: [[x(s.lo), by - 0.2, 0.3], [x(s.lo), by + 0.2, 0.3]], color: 'ink', width: 2, tags: ['zakres'] },
      { key: 'zakres-p', points: [[x(s.hi), by - 0.2, 0.3], [x(s.hi), by + 0.2, 0.3]], color: 'ink', width: 2, tags: ['zakres'] },
    ];
    const labels: LabelItem[] = [
      { key: 'zakres', pos: [x(s.hi) + 0.25, by, 0.3], text: `${fmtInt(MIDDLE)}% średnich: ${fmtFixed(s.lo, 2)}–${fmtFixed(s.hi, 2)} ms`, style: 'value', anchor: 'left', tags: ['zakres'] },
      { key: 'srednie', pos: [HX0, by, 0], text: `średnie z prób po ${sesji(Z1_N)}`, style: 'title', anchor: 'left', tags: ['wyniki'] },
      { key: 'sesje', pos: [HX0, botY + 3.0, 0], text: `${sesji(POP_N)} Areny`, style: 'title', anchor: 'left', tags: ['populacja'] },
    ];
    return {
      camera: FLAT,
      actors: [
        { kind: 'blocks', id: 'srednie', shape: 'box', items: flatHist({ id: 's', values: s.means, domain: AXIS, bin: POP_BIN / 2, x0: HX0, x1: HX1, y0: topY, height: 2.4, color: () => 'orange', tag: 'wyniki', info: (c, lo, hi) => `${fmtInt(c)} średnich od ${fmtNum(lo, 2)} do ${fmtNum(hi, 2)} ms` }) },
        { kind: 'blocks', id: 'sesje', shape: 'box', items: flatHist({ id: 'p', values: s.pop, domain: AXIS, bin: POP_BIN, x0: HX0, x1: HX1, y0: botY, height: 3.2, color: () => 'neutral', tag: 'populacja', info: (c, lo, hi) => `${fmtInt(c)} sesji od ${fmtNum(lo, 1)} do ${fmtNum(hi, 1)} ms` }) },
        flatAxis('os', AXIS, HX0, HX1, botY, 'czas klatki (ms)'),
        { kind: 'lines', id: 'kreski', series: lines },
        { kind: 'labels', id: 'podpisy', items: labels },
      ],
      caption: `Na górze ${fmtInt(REPS)} średnich z prób po ${sesji(Z1_N)}, na dole cała Arena, ta sama oś. Klamra: środkowe ${fmtInt(MIDDLE)}% średnich.`,
    };
  },
  readouts(s): Readout[] {
    return [
      { label: `środkowe ${fmtInt(MIDDLE)}% średnich (ms)`, text: `od ${fmtFixed(s.lo, 2)} do ${fmtFixed(s.hi, 2)}`, tag: 'zakres', strong: true },
      { label: 'średnia ze średnich (ms)', text: fmtFixed(mean(s.means), 2), value: mean(s.means), tag: 'wyniki' },
    ];
  },
};

const Z1_SE = shown(typical(Z1_N), 2);
const Z1_HALF = K95 * Z1_SE;

// ───────────────────────────── zadanie 5: manipulacja ─────────────────────────────

export interface NState {
  n: number;
  /** Ile z Z5.reps średnich leży nie dalej niż Z5.within od prawdy — dla KAŻDEJ liczebności z N_VALUES. */
  within: number[];
  /** Średnie przy bieżącej liczebności. */
  means: Float64Array;
  truth: number;
}

const Z5_NEED = Math.ceil(Z5.need * Z5.reps);
const Z5_DOMAIN: Domain = [14, 26];
const nOf = (v: unknown): number => (typeof v === 'number' && N_VALUES.includes(v) ? v : SAMPLE_N);

const nDemo: Demo<NState> = {
  params: [{ id: 'n', label: 'Liczebność próby', kind: 'slider', default: SAMPLE_N, values: [...N_VALUES], format: (v) => sesji(v) }],
  intro: `Dla każdego ustawienia suwaka sampler robi ${prob(Z5.reps)}. Pas: średnie nie dalej niż ${ms(Z5.within, 0)} od prawdy.`,
  init(env) {
    const n = nOf(env.params.n);
    const pop = drawPopulation('arena', env.rng(STREAM_POP)).values;
    const truth = mean(pop);
    const idx = drawOrderedSamples(POP_N, MAX_N, Z5.reps, env.rng(STREAM_Z5));
    let means: Float64Array = new Float64Array(0);
    const within = N_VALUES.map((m) => {
      const r = resultsOf(pop, idx, MAX_N, Z5.reps, m, 'mean', SHARE_THRESHOLD.arena);
      if (m === n) means = r;
      return countIn(r, truth - Z5.within, truth + Z5.within);
    });
    return { n, within, means, truth };
  },
  view(s) {
    const k = s.within[N_VALUES.indexOf(s.n)];
    const x = (v: number): number => HX0 + ((v - Z5_DOMAIN[0]) / (Z5_DOMAIN[1] - Z5_DOMAIN[0])) * (HX1 - HX0);
    const lo = s.truth - Z5.within;
    const hi = s.truth + Z5.within;
    const y0 = -3.6;
    const top = 2.6;
    return {
      camera: FLAT,
      actors: [
        { kind: 'plane', id: 'pas', center: [(x(lo) + x(hi)) / 2, (y0 + top + 0.4) / 2, -0.2], size: [x(hi) - x(lo), top + 0.4 - y0], normal: 'z', color: 'accent', opacity: 0.15, outline: true, tags: ['pas'] },
        {
          kind: 'blocks',
          id: 'srednie',
          shape: 'box',
          items: flatHist({ id: 'h', values: s.means, domain: Z5_DOMAIN, bin: 0.1, x0: HX0, x1: HX1, y0, height: top - y0, color: (c) => (c >= lo && c <= hi ? 'orange' : 'neutral'), tag: 'wyniki', info: (c, a, b) => `${fmtInt(c)} średnich od ${fmtNum(a, 1)} do ${fmtNum(b, 1)} ms` }),
        },
        flatAxis('os', Z5_DOMAIN, HX0, HX1, y0, 'średnia z próby (ms)'),
        {
          kind: 'labels',
          id: 'podpisy',
          items: [
            { key: 'tytul', pos: [HX0, top + 1.2, 0], text: `${prob(Z5.reps)} po ${sesji(s.n)}`, style: 'title', anchor: 'left' },
            { key: 'udzial', pos: [x(hi) + 0.25, top + 0.2, 0.3], text: `w pasie: ${fmtPct(k / Z5.reps, 1)}`, style: 'value', color: 'accent', anchor: 'left', tags: ['pas'] },
          ],
        },
      ],
      caption: `Pomarańczowe słupki: średnie nie dalej niż ${ms(Z5.within, 0)} od prawdy; szare — dalej.`,
    };
  },
  readouts(s): Readout[] {
    const k = s.within[N_VALUES.indexOf(s.n)];
    return [{ label: `średnie w pasie ±${fmtNum(Z5.within)} ms`, text: `${fmtInt(k)} z ${fmtInt(Z5.reps)}`, tag: 'pas', strong: true }];
  },
};

/** Status zadania 5 (eksport do testów). */
export function checkN(s: NState): { ok: boolean; status: string } {
  const i = N_VALUES.indexOf(s.n);
  const k = s.within[i];
  const now = `Przy ${przySesjach(s.n)} w odległości do ${ms(Z5.within, 0)} od prawdy leży **${fmtPct(k / Z5.reps, 1)}** średnich`;
  const smaller = N_VALUES.slice(0, i).filter((_, j) => s.within[j] >= Z5_NEED);
  if (k < Z5_NEED) {
    const tail = smaller.length > 0 ? ` Ale przy ${przySesjach(smaller[0])} warunek był spełniony — szukaj niżej.` : ' Zwiększ liczebność.';
    return { ok: false, status: `${now} — za mało, potrzeba co najmniej ${fmtPct(Z5.need)}.${tail}` };
  }
  if (smaller.length > 0) return { ok: false, status: `${now}. Warunek spełniony, ale wystarczy mniejsza próba — zejdź suwakiem niżej.` };
  return { ok: true, status: `${now}, a przy każdej mniejszej liczebności na suwaku — mniej niż ${fmtPct(Z5.need)}. To najmniejsza taka próba.` };
}

const Z5_SD_NEED = Z5.within / K95;
const Z5_ROOT = THEORY.sd / Z5_SD_NEED;
const Z5_N = Z5_ROOT * Z5_ROOT;
const Z5_ANSWER = N_VALUES.find((v) => v >= Z5_N) ?? N_VALUES[N_VALUES.length - 1];

// ───────────────────────────── zadania 2–4: stałe ─────────────────────────────

const FPC = finitePopulationCorrection(SAMPLE_N, POP_N);
const Z3_ANSWER = Z3.sd / Math.sqrt(Z3.n1 / Z3.n0);
const Z4_DIFF = shown(shown(THEORY.mean, 2) - Z4_MEAN, 2);

// ───────────────────────────── lista ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'predykcja',
    id: '6.1-z1',
    title: `Zakres średnich przy ${przySesjach(Z1_N)}`,
    prompt: `Ta sama maszyna co w kroku ${fmtInt(stepNo('tysiac'))}, ale każda próba ma tylko ${sesji(Z1_N)}. Sampler robi ${prob(REPS)} i z każdej liczy średnią.\n\n**Zaznacz zakres, w którym zmieści się ${fmtInt(MIDDLE)}% z ${fmtInt(REPS)} średnich.** Zakres ma być trafny i możliwie wąski.`,
    input: { type: 'range', min: AXIS[0], max: AXIS[1], step: 0.5, format: (v) => `${fmtNum(v, 1)} ms` },
    demo: rangeDemo,
    hints: [
      `Z ilu sesji jest każda średnia? Czy przy mniejszej próbie średnie skaczą bardziej, czy mniej niż przy ${przySesjach(SAMPLE_N)}?`,
      `Przy ${przySesjach(SAMPLE_N)} odchylenie średnich wynosiło ok. ${ms(typical(SAMPLE_N))}. Pierwiastek z ${fmtInt(SAMPLE_N)} to ${fmtNum(Math.sqrt(SAMPLE_N))}, a z ${fmtInt(Z1_N)} — ${fmtNum(Math.sqrt(Z1_N))}, więc rozkład będzie ${krotnie(Math.sqrt(SAMPLE_N / Z1_N), 2)} szerszy.`,
      `Odchylenie średnich ≈ odchylenie sesji / pierwiastek z liczebności = ${fmtFixed(THEORY.sd, 2)} / ${fmtNum(Math.sqrt(Z1_N))} = ${fmtFixed(Z1_SE, 2)} ms. ${fmtInt(MIDDLE)}% średnich leży mniej więcej w ±${fmtInt(K95)} takich odchyleniach: ${fmtInt(K95)} × ${fmtFixed(Z1_SE, 2)} = ${fmtFixed(Z1_HALF, 2)} ms wokół ${ms(THEORY.mean)}, czyli od ${ms(THEORY.mean - Z1_HALF, 1)} do ${ms(THEORY.mean + Z1_HALF, 1)}.${theoryNote(true)}`,
    ],
    explanation: `Średnie z ${zSesji(Z1_N)} rozrzucają się ${krotnie(Math.sqrt(Z1_N), 0)} mniej niż sesje (pierwiastek z ${fmtInt(Z1_N)}), ale szerzej niż przy ${przySesjach(SAMPLE_N)}. Zakres szeroki jak populacja to pomylenie rozrzutu sesji z rozrzutem średnich.`,
    reveal(answer, state) {
      const s = state as RangeState;
      const [lo, hi] = Array.isArray(answer) ? [Math.min(answer[0], answer[1]), Math.max(answer[0], answer[1])] : [Number(answer), Number(answer)];
      const share = countIn(s.means, lo, hi) / s.means.length;
      const width = hi - lo;
      const tw = s.hi - s.lo;
      const pr = middleRange(s.pop);
      const pw = pr.hi - pr.lo;
      const verdict = share >= Z1_HIT_SHARE && width <= Z1_HIT_WIDTH * tw ? 'trafione' : width >= 0.6 * pw || share < 0.5 ? 'daleko' : 'blisko';
      const note =
        width >= 0.6 * pw
          ? ' Zakres jest szeroki jak sesje: pomyliłeś rozrzut sesji z rozrzutem średnich.'
          : width > Z1_HIT_WIDTH * tw
            ? ` Zakres obejmuje średnie, ale jest ${krotnie(width / tw)} szerszy, niż trzeba.`
            : share < Z1_HIT_SHARE
              ? ' Zakres jest za wąski albo przesunięty: przy tak małej próbie średnie skaczą bardziej, niż się wydaje.'
              : '';
      return {
        truthText: `${fmtInt(MIDDLE)}% średnich: od ${ms(s.lo)} do ${ms(s.hi)}`,
        verdict,
        comment: `W Twoim zakresie (od ${ms(lo, 1)} do ${ms(hi, 1)}) leży ${fmtPct(share)} średnich.${note}`,
      };
    },
    samples: { correct: [17.5, 22.5], wrong: [13, 27.5] },
  },
  {
    kind: 'wybor',
    id: '6.1-z2',
    title: 'Co zwęzi histogram średnich',
    prompt: `Maszyna z lekcji: ${prob(REPS)} po ${sesji(SAMPLE_N)} z ${sesji(POP_N)} Areny. **Co zwęzi histogram średnich z tyłu sceny?** Wybierz jedną odpowiedź.`,
    options: [
      { id: 'a', text: `${prob(10_000)} zamiast ${fmtInt(REPS)}`, correct: false, why: 'Kusi, bo histogram robi się gładszy i wygląda „dokładniej”. Ale liczba powtórzeń tylko wypełnia ten sam kształt — odchylenie średnich zostaje mniej więcej takie samo.' },
      { id: 'b', text: `próby po ${sesji(100)} zamiast ${fmtInt(SAMPLE_N)}`, correct: true, why: `W większej próbie wolne i szybkie sesje mocniej się znoszą: ${krotnie(100 / SAMPLE_N)} więcej sesji daje histogram ok. ${krotnie(Math.sqrt(100 / SAMPLE_N))} węższy.` },
      { id: 'c', text: `populacja ${sesji(Z2_BIG_POP)} zamiast ${fmtInt(POP_N)}`, correct: false, why: `Kusi, bo w bazie jest więcej danych. Ale średnia liczona jest z ${zSesji(SAMPLE_N)} w próbie, a nie z całej bazy: rozrzut średnich zależy od wielkości próby, nie bazy (przy losowaniu małej części całości).` },
      {
        id: 'd',
        text: 'losowanie ze zwracaniem zamiast bez zwracania',
        correct: false,
        why: `Kusi, bo to „inny sposób losowania”. Ale przy ${fmtInt(SAMPLE_N)} z ${fmtInt(POP_N)} różnica jest niewidoczna: poprawka z lekcji 5.3 to pierwiastek z (1 − ${fmtInt(SAMPLE_N)} / ${fmtInt(POP_N)}) = ${fmtFixed(FPC.standardErrorFactor, 4)}, zmiana o mniej niż ${fmtPct(Math.ceil((1 - FPC.standardErrorFactor) * 100) / 100)}. A losowanie ze zwracaniem rozrzuca średnie raczej odrobinę szerzej, nie węziej.`,
      },
    ],
    hints: [
      'Zapytaj przy każdej opcji: czy zmienia to, z ilu sesji jest JEDNA średnia?',
      'Liczba prób to liczba klocków z tyłu sceny. Szerokość ustala to, jak bardzo skacze pojedynczy klocek.',
      `Tylko jedna opcja zmienia liczebność próby: ${fmtInt(SAMPLE_N)} → ${fmtInt(100)} sesji. Szerokość maleje jak 1 / pierwiastek z liczebności: pierwiastek z ${fmtInt(100 / SAMPLE_N)} = ${fmtNum(Math.sqrt(100 / SAMPLE_N))}, więc histogram jest ${krotnie(Math.sqrt(100 / SAMPLE_N))} węższy.`,
    ],
    explanation: `Histogram średnich zwęża tylko większa próba: ${krotnie(100 / SAMPLE_N)} więcej sesji w każdej próbie daje go ok. ${krotnie(Math.sqrt(100 / SAMPLE_N))} węższy. Więcej powtórzeń go wygładza, większa baza i sposób losowania prawie nic nie zmieniają, dopóki próba to mała część całości.`,
    samples: { correct: ['b'], wrong: ['a'] },
  },
  {
    kind: 'liczbowe',
    id: '6.1-z3',
    title: `Od ${fmtInt(Z3.n0)} do ${fmtInt(Z3.n1)} sesji`,
    prompt: `Przy próbach po ${sesji(Z3.n0)} odchylenie ${fmtInt(REPS)} średnich wyszło **${ms(Z3.sd)}**. **Jakie wyjdzie przy próbach po ${sesji(Z3.n1)}?** Podaj w milisekundach.`,
    answer: Z3_ANSWER,
    tolerance: Z3.tol,
    answerText: ms(Z3_ANSWER),
    unit: 'ms',
    mistakes: [
      { value: Z3.sd / (Z3.n1 / Z3.n0), message: `Podzieliłeś przez ${fmtInt(Z3.n1 / Z3.n0)}, czyli tyle, ile razy więcej jest sesji. Rozrzut średnich nie maleje tak szybko jak liczba sesji.` },
      { value: Z3.sd, message: 'To ta sama szerokość co przy mniejszej próbie. Ale próby są większe, a od liczebności jednej próby szerokość zależy.' },
      { value: Z3.sd * Math.sqrt(Z3.n1 / Z3.n0), message: 'Kierunek jest odwrócony: większa próba daje węższy, a nie szerszy histogram średnich.' },
    ],
    solution: [
      `ile razy więcej sesji = ${fmtInt(Z3.n1)} / ${fmtInt(Z3.n0)} = ${fmtInt(Z3.n1 / Z3.n0)}`,
      `ile razy węższy histogram = pierwiastek z ${fmtInt(Z3.n1 / Z3.n0)} = ${fmtNum(Math.sqrt(Z3.n1 / Z3.n0))}`,
      `nowe odchylenie = ${fmtFixed(Z3.sd, 2)} / ${fmtNum(Math.sqrt(Z3.n1 / Z3.n0))} = ${fmtFixed(Z3_ANSWER, 2)} ms`,
    ],
    hints: [
      `Przypomnij sobie lejek z lekcji 2.1 i krok ${fmtInt(stepNo('liczebnosc'))} tej lekcji: jak szerokość zależy od liczby danych?`,
      `Sesji jest ${krotnie(Z3.n1 / Z3.n0)} więcej. Szerokość maleje jak 1 / pierwiastek z liczebności — ile to „pierwiastkowo”?`,
      `${fmtInt(Z3.n1)} / ${fmtInt(Z3.n0)} = ${fmtInt(Z3.n1 / Z3.n0)}; pierwiastek z ${fmtInt(Z3.n1 / Z3.n0)} = ${fmtNum(Math.sqrt(Z3.n1 / Z3.n0))}; ${fmtFixed(Z3.sd, 2)} / ${fmtNum(Math.sqrt(Z3.n1 / Z3.n0))} = ${fmtFixed(Z3_ANSWER, 2)} ms.`,
    ],
    explanation: `${krotnie(Z3.n1 / Z3.n0)} więcej sesji to ${krotnie(Math.sqrt(Z3.n1 / Z3.n0))} węższy histogram: ${fmtFixed(Z3.sd, 2)} / ${fmtNum(Math.sqrt(Z3.n1 / Z3.n0))} = ${fmtFixed(Z3_ANSWER, 2)} ms. Za połowę szerokości płaci się czterokrotną liczbą sesji.`,
    samples: { correct: fmtFixed(Z3_ANSWER, 2), wrong: fmtFixed(Z3.sd / (Z3.n1 / Z3.n0), 3) },
  },
  {
    kind: 'znajdz-blad',
    id: '6.1-z4',
    title: 'Jedna próba a obciążenie',
    prompt: 'Analityk testuje sampler na danych z generatora, który zna prawdę. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Próba ${sesji(SAMPLE_N)} z Areny, średnia czasu klatki ${ms(Z4_MEAN, 1)}. Generator podaje prawdziwą średnią całej Areny: ${ms(THEORY.mean)}.`,
    segments: [
      { id: 's1', text: `Moja średnia różni się od prawdy o ${ms(Z4_DIFF)},`, isError: false, why: `To zwykłe odejmowanie: ${fmtFixed(THEORY.mean, 2)} − ${fmtFixed(Z4_MEAN, 2)} = ${fmtFixed(Z4_DIFF, 2)}.` },
      {
        id: 's2',
        text: 'więc losowanie było obciążone.',
        isError: true,
        why: `${ms(Z4_DIFF)} to mniej niż typowy błąd losowy średniej z ${zSesji(SAMPLE_N)} (ok. ${ms(typical(SAMPLE_N), 1)}). Obciążenie to przesunięcie środka WIELU prób, a z jednej próby go nie widać.`,
      },
      {
        id: 's3',
        text: `Na przyszłość wylosuję kilka prób i zostawię tę, której średnia leży najbliżej ${fmtNum(Math.round(THEORY.mean), 0)} ms.`,
        isError: true,
        why: 'Wybieranie próby po wyniku psuje losowanie (wynik przestaje być losem jednej próby), a w pracy prawdy nie znamy — nie ma się do czego dopasować.',
      },
      { id: 's4', text: `Średnie z prób po ${sesji(SAMPLE_N)} różnią się od prawdy typowo o ok. ${ms(typical(SAMPLE_N), 1)}.`, isError: false, why: `Tyle wynosi odchylenie rozkładu z prób (krok ${fmtInt(stepNo('szerokosc'))}) — to typowa odległość jednej średniej od prawdy.` },
    ],
    correctReasoning: `Różnica ${ms(Z4_DIFF)} mieści się w zwykłym błędzie losowym (typowo ok. ${ms(typical(SAMPLE_N), 1)}), więc o obciążeniu nic nie mówi. Żeby sprawdzić obciążenie samplera, trzeba wielu prób: czy ich średnia trafia w prawdę. Próby nie wybiera się po wyniku.`,
    hints: [
      `Porównaj różnicę z pierwszego fragmentu z szerokością rozkładu z prób z kroku ${fmtInt(stepNo('szerokosc'))}.`,
      'Czym różni się błąd losowy od obciążenia (lekcja 5.2)? Który z nich widać w jednej próbie?',
      `Błędne są fragmenty drugi i trzeci. ${ms(Z4_DIFF)} < ok. ${ms(typical(SAMPLE_N), 1)}, więc to zwykły błąd losowy; obciążenie to przesunięcie środka wielu prób. A wybór próby po wyniku łamie losowanie i wymaga znajomości prawdy, której w pracy nie ma.`,
    ],
    explanation: 'Jedna próba nie powie, czy sampler jest obciążony — to cecha rozkładu z prób, nie pojedynczego klocka. Typowa odległość od prawdy (odchylenie rozkładu z prób) mówi, jakie chybienia są zwyczajne.',
    samples: { correct: ['s2', 's3'], wrong: ['s2'] },
  },
  {
    kind: 'manipulacja',
    id: '6.1-z5',
    title: `Średnia w ±${fmtNum(Z5.within)} ms`,
    prompt: `**Ustaw najmniejszą liczebność próby, przy której co najmniej ${fmtPct(Z5.need)} średnich leży nie dalej niż ${ms(Z5.within, 0)} od prawdy.** Dla każdego ustawienia sampler robi ${prob(Z5.reps)} na tej samej Arenie. Zadanie jest zaliczone dopiero wtedy, gdy żadna mniejsza liczebność na suwaku nie spełnia warunku.`,
    demo: nDemo,
    check: (state) => checkN(state as NState),
    hints: [
      `${fmtPct(Z5.need)} średnich leży mniej więcej w ±${fmtInt(K95)} odchyleniach rozkładu z prób od prawdy.`,
      `Żeby ±${fmtInt(K95)} odchylenia zmieściły się w ±${ms(Z5.within, 0)}, odchylenie średnich musi spaść do ${ms(Z5_SD_NEED, 1)}.`,
      `odchylenie sesji / pierwiastek z liczebności ≤ ${fmtNum(Z5_SD_NEED, 1)} → pierwiastek z liczebności ≥ ${fmtFixed(THEORY.sd, 2)} / ${fmtNum(Z5_SD_NEED, 1)} = ${fmtFixed(Z5_ROOT, 2)} → liczebność ≥ ${fmtFixed(Z5_ROOT, 2)} × ${fmtFixed(Z5_ROOT, 2)} ≈ ${fmtInt(Math.round(Z5_N))}. Na suwaku najbliższa większa wartość to ${fmtInt(Z5_ANSWER)}.${theoryNote(false)}`,
    ],
    explanation: `Rachunek kotwiczący: potrzebna liczebność ≥ (${fmtInt(K95)} × ${fmtFixed(THEORY.sd, 2)} / ${fmtNum(Z5.within)})² ≈ ${fmtInt(Math.round(Z5_N))}, na suwaku ${fmtInt(Z5_ANSWER)}. Symulacja potwierdza: przy ${przySesjach(Z5_ANSWER)} warunek jest spełniony, przy poprzedniej wartości suwaka jeszcze nie. Tak w małej skali wygląda planowanie liczebności próby (lekcja 5.20).${theoryNote(false)}`,
    samples: { correct: { n: Z5_ANSWER }, wrong: { n: N_VALUES[N_VALUES.indexOf(Z5_ANSWER) - 1] } },
  },
];
