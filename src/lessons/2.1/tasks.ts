/**
 * Lekcja 2.1 — pięć zadań z rozdz. 4.1 planu, w podanych rodzajach:
 *   1 liczbowe, 2 wybór, 3 manipulacja, 4 znajdź błąd, 5 predykcja.
 * Liczby w treściach pochodzą ze stałych poniżej i z funkcji src/stats — nic nie jest przepisane ręcznie.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct, plural } from '../../engine/format';
import { axisTicks } from '../../engine/scales';
import type { BlockItem, CameraSpec, Demo, LabelItem, LineSeries, LiveFormula, Readout, Task } from '../../engine/types';
import { binomialAtLeast, binomialAtMost, binomialBetween, frequencyStandardError, probNone } from '../../stats/prob';
import { CHANCE, STREAM_RARE, WORLDS, chartPoints, countHits, drawWorlds, worldsInBand } from './model';
import { SE_WORDS, chartActors, chartPos, przyciec, runningLine, seCalc, swiatow, wejsc, wejscGen, wejscLoc, type ChartFrame } from './scene';

const FLAT: CameraSpec = { mode: 'ortho', position: [0, 0, 30], target: [0, 0, 0], viewHeight: 13.4, viewWidth: 22.5 };

// ───────────────────────────── zadanie 1: liczbowe ─────────────────────────────

const Z1_ALL = 60;
const Z1_HITS = 18;
const Z1_SMOOTH = Z1_ALL - Z1_HITS;
const Z1_ANSWER = Z1_HITS / Z1_ALL;

// ───────────────────────────── zadanie 2: wybór ─────────────────────────────

const Z2_SMALL = { hits: 6, n: 10 };
const Z2_BIG = { hits: 600, n: 1000 };
const Z2_P_SMALL = binomialAtLeast(Z2_SMALL.hits, Z2_SMALL.n, CHANCE);
const Z2_P_BIG = binomialAtLeast(Z2_BIG.hits, Z2_BIG.n, CHANCE);
const Z2_SE_SMALL = frequencyStandardError(CHANCE, Z2_SMALL.n);
const Z2_SE_BIG = frequencyStandardError(CHANCE, Z2_BIG.n);
const Z2_FREQ = Z2_SMALL.hits / Z2_SMALL.n;
/** Poniżej tej szansy mówimy „praktycznie nigdy" zamiast podawać liczbę. */
const NEVER = 1e-12;
/** O ile częstość z raportów odbiega od szansy i ile to typowych rozrzutów przy każdej liczbie wejść. */
const Z2_GAP = Z2_FREQ - CHANCE;
const Z2_GAP_SMALL = Math.round(Z2_GAP / Z2_SE_SMALL);
const Z2_GAP_BIG = Math.floor(Z2_GAP / Z2_SE_BIG);
const rozrzuty = (n: number): string => `${fmtInt(n)} ${plural(n, 'typowy rozrzut', 'typowe rozrzuty', 'typowych rozrzutów')}`;
const Z2_BIG_TEXT = Z2_P_BIG < NEVER ? `rzadziej niż raz na ${fmtInt(1 / NEVER)} takich prób — praktycznie nigdy` : `średnio raz na ${fmtInt(1 / Z2_P_BIG)} takich prób`;

// ───────────────────────────── zadanie 3: manipulacja ─────────────────────────────

/** Pas wokół prawdziwej szansy, w procentach (brzegi wliczone). */
export const BAND = { loPct: 25, hiPct: 35 };
/** Tyle światów ma się mieścić w pasie. */
export const BAND_NEED = 19;
/** Suwak liczby wejść: wartości co 50. */
export const BAND_SLIDER = { min: 50, max: 1000, step: 50 };

export interface BandState {
  n: number;
  /** 20 światów, każdy po BAND_SLIDER.max wejść — stan zawiera też to, czego potrzeba do sprawdzenia mniejszych liczb wejść. */
  worlds: Uint8Array[];
}

/** Wartości suwaka mniejsze od n, rosnąco. */
function smallerSettings(n: number): number[] {
  const out: number[] = [];
  for (let v = BAND_SLIDER.min; v < n; v += BAND_SLIDER.step) out.push(v);
  return out;
}

export interface BandCheck {
  /** Ile światów mieści się w pasie przy ustawionej liczbie wejść. */
  inside: number;
  /** Czy warunek „co najmniej 19 z 20" jest spełniony. */
  enough: boolean;
  /** Najmniejsze ustawienie suwaka poniżej bieżącego, które też spełnia warunek (albo null). */
  smaller: number | null;
}

/** Sprawdzenie zadania — liczone wyłącznie ze stanu sceny. */
export function checkBand(s: BandState): BandCheck {
  const inside = worldsInBand(s.worlds, s.n, BAND.loPct, BAND.hiPct);
  const smaller = smallerSettings(s.n).find((v) => worldsInBand(s.worlds, v, BAND.loPct, BAND.hiPct) >= BAND_NEED) ?? null;
  return { inside, enough: inside >= BAND_NEED, smaller };
}

const BAND_FRAME: ChartFrame = { x0: -8.2, x1: 8.6, y0: -4.6, y1: 5.4, z: 0, nDomain: [20, BAND_SLIDER.max], fDomain: [0.1, 0.5] };
const BAND_POINTS = chartPoints(BAND_FRAME.nDomain[0], BAND_SLIDER.max, smallerSettings(BAND_SLIDER.max + 1), 0, 60);
const bandText = `${fmtFixed(BAND.loPct / 100, 2)}–${fmtFixed(BAND.hiPct / 100, 2)}`;
/** Podpowiedź 3: połowa szerokości pasa ma pomieścić tyle typowych rozrzutów… */
const BAND_SES = 2;
const BAND_HALF = (BAND.hiPct - BAND.loPct) / 200;
/** …więc jeden rozrzut może mieć najwyżej tyle… */
const BAND_SE = BAND_HALF / BAND_SES;
/** …a do tego trzeba tylu wejść (wzór na rozrzut odwrócony). */
const BAND_N = (CHANCE * (1 - CHANCE)) / (BAND_SE * BAND_SE);

const bandDemo: Demo<BandState> = {
  params: [
    {
      id: 'n',
      label: 'Liczba wejść w każdym świecie',
      kind: 'slider',
      default: BAND_SLIDER.min,
      min: BAND_SLIDER.min,
      max: BAND_SLIDER.max,
      step: BAND_SLIDER.step,
      format: fmtInt,
    },
  ],
  intro: `${swiatow(WORLDS)}, szansa przycięcia ${fmtPct(CHANCE)}. Linie pokazują częstość do ustawionej liczby wejść; kulka na końcu linii to częstość końcowa świata.`,
  init(env) {
    const n = typeof env.params.n === 'number' ? env.params.n : BAND_SLIDER.min;
    return { n, worlds: drawWorlds(env, WORLDS, BAND_SLIDER.max, CHANCE) };
  },
  view(s) {
    const series: LineSeries[] = [];
    const ends: BlockItem[] = [];
    s.worlds.forEach((w, k) => {
      const hits = countHits(w, s.n);
      const inside = hits * 100 >= BAND.loPct * s.n && hits * 100 <= BAND.hiPct * s.n;
      series.push({ key: `swiat-${k}`, points: runningLine(BAND_FRAME, w, s.n, BAND_POINTS), color: 'orange', width: 1.5, opacity: 0.55, tags: [inside ? 'w-pasie' : 'poza-pasem'] });
      ends.push({
        key: `koniec-${k}`,
        pos: chartPos(BAND_FRAME, s.n, hits / s.n, 0.15),
        size: 0.3,
        color: inside ? 'ink' : 'accent',
        glow: !inside,
        tags: [inside ? 'w-pasie' : 'poza-pasem'],
        info: `świat ${fmtInt(k + 1)}: ${przyciec(hits)} na ${wejsc(s.n)}, częstość ${fmtFixed(hits / s.n, 3)} — ${inside ? 'w pasie' : 'poza pasem'}`,
      });
    });
    const lo = chartPos(BAND_FRAME, BAND_FRAME.nDomain[0], BAND.loPct / 100);
    const hi = chartPos(BAND_FRAME, BAND_FRAME.nDomain[1], BAND.hiPct / 100);
    const labels: LabelItem[] = [{ key: 'pas', pos: [BAND_FRAME.x1 - 0.15, hi[1] + 0.3, 0.1], text: `pas ${bandText}`, style: 'muted', anchor: 'right', tags: ['w-pasie'] }];
    return {
      // trochę szerszy kadr: tytuł osi pionowej z lewej i podpis „szansa” z prawej mieszczą się w scenie zadania
      camera: { ...FLAT, viewWidth: 23.6 },
      actors: [
        { kind: 'plane', id: 'pas', center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, -0.02], size: [hi[0] - lo[0], hi[1] - lo[1]], normal: 'z', color: 'neutral', opacity: 0.3, outline: true, tags: ['w-pasie'] },
        ...chartActors(BAND_FRAME, { series, labels, dots: ends }, { chance: CHANCE, fDigits: 1 }),
      ],
      caption: `Szary pas: częstości ${bandText}. Kulka bez lampki: świat w pasie. Fioletowa z lampką: świat poza pasem.`,
    };
  },
  readouts(s): Readout[] {
    const c = checkBand(s);
    return [
      { label: `światy w pasie ${bandText}`, text: `${fmtInt(c.inside)} z ${fmtInt(s.worlds.length)}`, tag: 'w-pasie', strong: true },
      { label: 'światy poza pasem', text: fmtInt(s.worlds.length - c.inside), value: s.worlds.length - c.inside, tag: 'poza-pasem' },
    ];
  },
};

// ───────────────────────────── zadanie 4: znajdź błąd ─────────────────────────────

const Z4_HITS = 2;
const Z4_N = 4;
const Z4_FREQ = Z4_HITS / Z4_N;
const Z4_P = binomialAtLeast(Z4_HITS, Z4_N, CHANCE);

// ───────────────────────────── zadanie 5: predykcja ─────────────────────────────

/** Rzadkie zdarzenie: szansa przycięcia przy jednym wejściu. */
export const RARE_CHANCE = 0.01;
/** Liczba wejść w każdym świecie. */
export const RARE_N = 100;

export interface RareState {
  worlds: Uint8Array[];
}

/** Ile światów nie ma ani jednego przycięcia. */
export function quietWorlds(s: RareState): number {
  return s.worlds.filter((w) => countHits(w) === 0).length;
}

const RARE_NONE = probNone(RARE_CHANCE, RARE_N);
const RARE_EXPECTED = WORLDS * RARE_NONE;

/**
 * Zakres, w którym liczba światów bez przycięć wypada „zwykle": od najmniejszego wyniku, poniżej którego
 * leży najwyżej 10% losowań, do najmniejszego, powyżej którego leży najwyżej 10%. Liczone z rachunku.
 */
export function usualQuietRange(worlds: number, none: number): { lo: number; hi: number; share: number } {
  let lo = 0;
  while (lo < worlds && binomialAtMost(lo, worlds, none) < 0.1) lo += 1;
  let hi = lo;
  while (hi < worlds && binomialAtMost(hi, worlds, none) < 0.9) hi += 1;
  return { lo, hi, share: binomialBetween(lo, hi, worlds, none) };
}

const rareDemo: Demo<RareState> = {
  params: [],
  intro: `Każdy wiersz to jeden świat: ${wejsc(RARE_N)} po kolei, szansa przycięcia ${fmtPct(RARE_CHANCE)}. Duże pomarańczowe kulki to przycięcia.`,
  init(env) {
    return { worlds: drawWorlds(env, WORLDS, RARE_N, RARE_CHANCE, false, STREAM_RARE) };
  },
  view(s) {
    const x0 = -9.6;
    const pitch = 0.172;
    const rowY = (r: number): number => 5.9 - r * 0.6;
    const balls: BlockItem[] = [];
    const labels: LabelItem[] = [];
    const planes: Array<{ y: number; key: number }> = [];
    s.worlds.forEach((w, r) => {
      const hits = countHits(w);
      const quiet = hits === 0;
      if (quiet) planes.push({ y: rowY(r), key: r });
      for (let i = 0; i < w.length; i++) {
        const isHit = w[i] === 1;
        balls.push({
          key: `${r}-${i}`,
          pos: [x0 + i * pitch, rowY(r), isHit ? 0.2 : 0],
          size: isHit ? 0.42 : 0.13,
          color: isHit ? 'orange' : 'blue',
          tags: [quiet ? 'bez' : 'z-przycieciem', 'swiaty'],
          info: `świat ${fmtInt(r + 1)}, wejście ${fmtInt(i + 1)}: ${isHit ? 'przycięcie' : 'gładko'}`,
        });
      }
      labels.push({
        key: `ile-${r}`,
        pos: [x0 + w.length * pitch + 0.1, rowY(r), 0],
        text: quiet ? 'bez przycięć' : fmtInt(hits),
        style: quiet ? 'normal' : 'muted',
        color: quiet ? 'accent' : undefined,
        anchor: 'left',
        tags: [quiet ? 'bez' : 'z-przycieciem'],
      });
    });
    const width = RARE_N * pitch;
    return {
      camera: { ...FLAT, viewWidth: 24 },
      actors: [
        ...planes.map((p) => ({
          kind: 'plane' as const,
          id: `cichy-${p.key}`,
          center: [x0 + width / 2 - pitch / 2, p.y, -0.3] as [number, number, number],
          size: [width + 0.2, 0.5] as [number, number],
          normal: 'z' as const,
          color: 'accent' as const,
          opacity: 0.16,
          tags: ['bez'],
        })),
        { kind: 'blocks', id: 'wejscia', shape: 'sphere', items: balls },
        { kind: 'labels', id: 'podpisy', items: labels },
        {
          kind: 'axis',
          id: 'os',
          from: [x0, rowY(s.worlds.length - 1) - 0.55, 0],
          to: [x0 + (RARE_N - 1) * pitch, rowY(s.worlds.length - 1) - 0.55, 0],
          ticks: axisTicks([1, RARE_N], 5, fmtInt),
          title: 'numer wejścia',
        },
      ],
      caption: `Fioletowe wiersze: światy bez ani jednego przycięcia na ${wejsc(RARE_N)}. Liczba z prawej: ile przycięć było w świecie.`,
    };
  },
  readouts(s): Readout[] {
    const quiet = quietWorlds(s);
    const total = s.worlds.reduce((sum, w) => sum + countHits(w), 0);
    return [
      { label: 'światy bez ani jednego przycięcia', text: `${fmtInt(quiet)} z ${fmtInt(s.worlds.length)}`, tag: 'bez', strong: true },
      { label: 'przycięcia we wszystkich światach razem', text: `${fmtInt(total)} na ${fmtInt(s.worlds.length * RARE_N)} wejść`, tag: 'z-przycieciem' },
    ];
  },
  formulas(s): LiveFormula[] {
    const none = probNone(RARE_CHANCE, RARE_N);
    return [
      {
        result: { label: 'szansa, że w świecie nie będzie przycięcia', value: none, text: fmtFixed(none, 3) },
        expr: ['(', '1', '−', { label: 'szansa przycięcia', value: RARE_CHANCE, text: fmtNum(RARE_CHANCE) }, ')', 'do potęgi', { label: 'liczba wejść', value: RARE_N, text: fmtInt(RARE_N) }],
        note: 'Żeby świat został bez przycięć, „gładko” musi się udać przy każdym wejściu z osobna.',
      },
      {
        result: { label: 'oczekiwana liczba światów bez przycięć', value: s.worlds.length * none, text: fmtNum(s.worlds.length * none, 1) },
        expr: [
          { label: 'liczba światów', value: s.worlds.length, text: fmtInt(s.worlds.length), tag: 'swiaty' },
          '×',
          { label: 'szansa, że w świecie nie będzie przycięcia', value: none, text: fmtFixed(none, 3), tag: 'bez' },
        ],
      },
    ];
  },
};

// ───────────────────────────── lista zadań ─────────────────────────────

export const tasks: Task[] = [
  {
    kind: 'liczbowe',
    id: '2.1-z1',
    title: 'Częstość z logów',
    prompt: `W logach z wczoraj jest ${wejsc(Z1_ALL)} do Tunelu. ${fmtInt(Z1_SMOOTH)} przeszły gładko, ${fmtInt(Z1_HITS)} miało przycięcie.\n\n**Jaka była wczoraj częstość przycięć?** Wpisz ułamek dziesiętny, procent albo samo dzielenie.`,
    answer: Z1_ANSWER,
    tolerance: 0.005,
    answerText: `${fmtFixed(Z1_ANSWER, 2)} (czyli ${fmtPct(Z1_ANSWER)})`,
    mistakes: [
      { value: Z1_HITS / Z1_SMOOTH, message: 'W mianowniku stoją tu tylko wejścia gładkie. Częstość to część **wszystkich** wejść, więc dzielimy przez wszystkie.' },
      { value: Z1_SMOOTH / Z1_ALL, message: 'To częstość wejść **bez** przycięcia. Pytanie jest o wejścia z przycięciem.' },
      { value: Z1_ALL / Z1_HITS, tolerance: 0.01, message: 'Wygląda na odwrócone dzielenie: wszystkie wejścia przez przycięcia. Częstość to część całości, więc w liczniku stoi to, co liczymy.' },
    ],
    solution: [
      'częstość = liczba wejść z przycięciem / liczba wszystkich wejść',
      `= ${fmtInt(Z1_HITS)} / ${fmtInt(Z1_ALL)}`,
      `= ${fmtFixed(Z1_ANSWER, 2)}`,
    ],
    hints: [
      'Częstość to część całości. Ustal najpierw, co jest całością: wszystkie wejścia czy tylko gładkie?',
      `W mianowniku stoją wszystkie wejścia: ${fmtInt(Z1_ALL)}. W liczniku — te z przycięciem: ${fmtInt(Z1_HITS)}.`,
      `częstość = liczba wejść z przycięciem / liczba wszystkich wejść = ${fmtInt(Z1_HITS)} / ${fmtInt(Z1_ALL)} = ${fmtFixed(Z1_ANSWER, 2)}, czyli ${fmtPct(Z1_ANSWER)}.`,
    ],
    explanation: `Najczęstszy błąd: podzielić przycięcia przez wejścia gładkie (${fmtInt(Z1_HITS)} / ${fmtInt(Z1_SMOOTH)} = ${fmtFixed(Z1_HITS / Z1_SMOOTH, 2)}). To inna wielkość — stosunek przycięć do gładkich — i może być większa od 1. Częstość zawsze dzieli przez wszystkie wejścia, więc mieści się między 0 a 1.`,
    samples: { correct: `${Z1_HITS}/${Z1_ALL}`, wrong: `${Z1_HITS}/${Z1_SMOOTH}` },
  },
  {
    kind: 'wybor',
    id: '2.1-z2',
    title: 'Co bardziej zaskakuje',
    prompt: `Szansa przycięcia to ${fmtPct(CHANCE)}. Dostajesz dwa raporty:\n\n**A.** ${fmtInt(Z2_SMALL.hits)} przycięć na ${wejsc(Z2_SMALL.n)}.\n**B.** ${fmtInt(Z2_BIG.hits)} przycięć na ${wejsc(Z2_BIG.n)}.\n\nW obu częstość wynosi ${fmtFixed(Z2_FREQ, 2)}. **Który raport powinien Cię bardziej zaskoczyć — i dlaczego?**`,
    options: [
      {
        id: 'a',
        text: `Raport A (${fmtInt(Z2_SMALL.hits)} na ${fmtInt(Z2_SMALL.n)}): przy tak małej liczbie wejść każde odchylenie od ${fmtPct(CHANCE)} jest podejrzane.`,
        correct: false,
        why: `Kusi, bo mała próba kojarzy się z „niepewnymi danymi”. Ale właśnie dlatego duże odchylenia są w niej zwyczajne. Typowy rozrzut częstości z ${wejscGen(Z2_SMALL.n)} = ${SE_WORDS} = ${seCalc(CHANCE, Z2_SMALL.n, 2)}. Tu częstość odbiega od szansy o ${fmtFixed(Z2_GAP, 2)}, czyli o około ${rozrzuty(Z2_GAP_SMALL)}. Co najmniej ${fmtInt(Z2_SMALL.hits)} przycięć na ${fmtInt(Z2_SMALL.n)} wypada w ${fmtPct(Z2_P_SMALL, 1)} takich dziesiątek — średnio raz na ${fmtInt(1 / Z2_P_SMALL)}. Rzadko, ale nic niezwykłego.`,
      },
      {
        id: 'b',
        text: `Raport B (${fmtInt(Z2_BIG.hits)} na ${fmtInt(Z2_BIG.n)}): przy tylu wejściach częstość powinna leżeć tuż przy ${fmtFixed(CHANCE, 2)}.`,
        correct: true,
        why: `Tak. Typowy rozrzut częstości z ${wejscGen(Z2_BIG.n)} = ${SE_WORDS} = ${seCalc(CHANCE, Z2_BIG.n, 3)}. Tu częstość odbiega od szansy o ${fmtFixed(Z2_GAP, 2)} — ponad ${fmtInt(Z2_GAP_BIG)} razy więcej. Taki wynik przy szansie ${fmtPct(CHANCE)} zdarza się ${Z2_BIG_TEXT}. Rozsądny wniosek: szansa nie wynosi ${fmtPct(CHANCE)} albo dane są zepsute.`,
      },
      {
        id: 'c',
        text: `Oba tak samo: częstość to w obu przypadkach ${fmtFixed(Z2_FREQ, 2)}, czyli ${fmtInt(Z2_FREQ / CHANCE)} razy więcej niż obiecane ${fmtFixed(CHANCE, 2)}.`,
        correct: false,
        why: `Kusi, bo częstości są identyczne. Ale sama częstość nie mówi, z ilu wejść pochodzi, a od tego zależy, jak bardzo może skakać. Ta sama odległość od ${fmtFixed(CHANCE, 2)} to około ${rozrzuty(Z2_GAP_SMALL)} przy ${wejscLoc(Z2_SMALL.n)} i ponad ${fmtInt(Z2_GAP_BIG)} przy ${wejscLoc(Z2_BIG.n)}.`,
      },
      {
        id: 'd',
        text: 'Żaden: los to los, przy losowaniu każdy wynik jest możliwy.',
        correct: false,
        why: `Kusi, bo to prawda, że oba wyniki są możliwe. Ale „możliwe” to nie to samo co „równie prawdopodobne”. Raport A zdarza się średnio raz na ${fmtInt(1 / Z2_P_SMALL)} dziesiątek, raport B — ${Z2_BIG_TEXT}. Cała statystyka polega na odróżnianiu jednego od drugiego.`,
      },
    ],
    hints: [
      `Przypomnij sobie krok z dziesiątkami i krok z lejkiem: jak daleko od obiecanej szansy lądowała częstość z ${wejscGen(Z2_SMALL.n)}, a jak daleko z ${wejscGen(Z2_BIG.n)}?`,
      `Częstość ${fmtFixed(Z2_FREQ, 2)} w jednej dziesiątce nie była niczym dziwnym. Przy ${wejscLoc(Z2_BIG.n)} lejek jest już bardzo wąski — sprawdź w piaskownicy, jak wąski.`,
      `typowy rozrzut częstości = ${SE_WORDS}. Raport A: ${seCalc(CHANCE, Z2_SMALL.n, 2)}. Raport B: ${seCalc(CHANCE, Z2_BIG.n, 3)}. W obu raportach częstość odbiega od szansy o ${fmtFixed(Z2_GAP, 2)}. W raporcie A to około ${rozrzuty(Z2_GAP_SMALL)}, w raporcie B — ponad ${fmtInt(Z2_GAP_BIG)}. ${fmtInt(Z2_BIG.hits)} na ${fmtInt(Z2_BIG.n)} leży daleko poza lejkiem, więc bardziej zaskakuje raport B.`,
    ],
    explanation: `Zaskoczenie mierzy się nie samą odległością częstości od szansy, tylko tą odległością na tle typowego rozrzutu przy danej liczbie wejść. Typowy rozrzut częstości = ${SE_WORDS}, więc maleje jak 1 / pierwiastek z liczby wejść: przy ${wejscLoc(Z2_BIG.n)} jest ${fmtInt(Math.round(Z2_SE_SMALL / Z2_SE_BIG))} razy mniejszy niż przy ${wejscLoc(Z2_SMALL.n)}.`,
    samples: { correct: ['b'], wrong: ['c'] },
  },
  {
    kind: 'manipulacja',
    id: '2.1-z3',
    title: 'Ile wejść, żeby zmieścić się w pasie',
    prompt: `Chcesz zmierzyć szansę przycięcia z dokładnością do ${fmtInt((BAND.hiPct - BAND.loPct) / 2)} punktów procentowych. Masz ${swiatow(WORLDS)} z prawdziwą szansą ${fmtPct(CHANCE)}.\n\n**Znajdź najmniejszą liczbę wejść, przy której co najmniej ${fmtInt(BAND_NEED)} z ${fmtInt(WORLDS)} światów ma częstość w pasie ${bandText}** (brzegi pasa się liczą). Suwak zmienia liczbę wejść co ${fmtInt(BAND_SLIDER.step)}. Zadanie jest zaliczone dopiero wtedy, gdy żadne mniejsze ustawienie suwaka nie spełnia warunku.`,
    demo: bandDemo,
    hints: [
      'Przesuwaj suwak w prawo i licz fioletowe kulki z lampką — to światy poza pasem. Wolno zostawić najwyżej jedną.',
      `Gdy warunek jest spełniony, cofaj suwak po jednym stopniu, dopóki dalej jest spełniony. Uwaga: los bywa kapryśny i warunek może na chwilę wrócić przy mniejszej liczbie wejść — karta „Teraz” powie, czy da się zejść niżej.`,
      `Rachunek dla orientacji: typowy rozrzut częstości = ${SE_WORDS}. Około ${fmtInt(BAND_NEED)} z ${fmtInt(WORLDS)} światów mieści się w odległości ${fmtInt(BAND_SES)} takich rozrzutów od szansy. Od szansy do brzegu pasa jest ${fmtFixed(BAND_HALF, 2)}. Mają się w tym zmieścić ${fmtInt(BAND_SES)} rozrzuty, więc jeden może mieć najwyżej ${fmtFixed(BAND_SE, 3)}. Odwracamy wzór: liczba wejść = szansa × (1 − szansa) / (rozrzut × rozrzut) = ${fmtNum(CHANCE)} × ${fmtNum(1 - CHANCE)} / (${fmtFixed(BAND_SE, 3)} × ${fmtFixed(BAND_SE, 3)}) = ${fmtNum(CHANCE * (1 - CHANCE))} / ${fmtNum(BAND_SE * BAND_SE, 6)} = ${fmtInt(BAND_N)}. Najmniejsza liczba wejść na suwaku wychodzi zwykle trochę niżej, bo wystarczy, że warunek trafi się raz po drodze; dokładna odpowiedź zależy od ziarna.`,
    ],
    explanation: `Żeby częstość trzymała się szansy z dokładnością do ${fmtInt((BAND.hiPct - BAND.loPct) / 2)} punktów procentowych w ${fmtInt(BAND_NEED)} przypadkach na ${fmtInt(WORLDS)}, potrzeba kilkuset wejść — nie kilkudziesięciu. A żeby pas był ${fmtInt(2)} razy węższy, trzeba by ${fmtInt(4)} razy więcej. Kliknij „Nowe ziarno”: odpowiedź przesunie się, czasem o kilka stopni suwaka, ale zostanie w setkach wejść.`,
    check(state) {
      const s = state as BandState;
      const c = checkBand(s);
      const now = `Przy ${wejscLoc(s.n)} w pasie ${bandText} mieści się **${fmtInt(c.inside)} z ${fmtInt(s.worlds.length)}** światów`;
      if (!c.enough) {
        // los bywa kapryśny: warunek mógł być spełniony przy mniejszej liczbie wejść i przestać — wtedy nie każemy iść w górę
        const next =
          c.smaller === null
            ? 'Zwiększ liczbę wejść.'
            : `Ale przy mniejszej liczbie wejść warunek już był spełniony (dalej los go na chwilę zepsuł) — szukaj niżej.`;
        return { ok: false, status: `${now} — za mało, potrzeba co najmniej ${fmtInt(BAND_NEED)}. ${next}` };
      }
      if (c.smaller !== null) {
        return { ok: false, status: `${now}. Warunek jest spełniony, ale wystarczy mniej wejść — zejdź suwakiem niżej.` };
      }
      return { ok: true, status: `${now}, a żadne mniejsze ustawienie suwaka nie daje co najmniej ${fmtInt(BAND_NEED)}. To jest najmniejsza liczba wejść.` };
    },
    samples: { correct: { n: 300 }, wrong: { n: 1000 } },
  },
  {
    kind: 'znajdz-blad',
    id: '2.1-z4',
    title: 'Raport po jednym dniu',
    prompt: 'Analityk napisał poniższy wniosek. Rachunki sprawdź sam. **Zaznacz każdy fragment, w którym rozumowanie się psuje** (może być więcej niż jeden).',
    context: `Od miesięcy szansa przycięcia przy wejściu do Tunelu wynosi ${fmtPct(CHANCE)}. Wczoraj do Tunelu weszły tylko ${fmtInt(Z4_N)} sesje, każda jeden raz — w logach są więc ${fmtInt(Z4_N)} wejścia.`,
    segments: [
      { id: 's1', text: `Wczoraj ${fmtInt(Z4_HITS)} z ${fmtInt(Z4_N)} sesji miały przycięcie przy wejściu do Tunelu,`, isError: false, why: 'To opis danych, bez żadnego wniosku.' },
      {
        id: 's2',
        text: `więc wczorajsza częstość przycięć to ${fmtInt(Z4_HITS)} / ${fmtInt(Z4_N)} = ${fmtFixed(Z4_FREQ, 2)}.`,
        isError: false,
        why: `Rachunek jest poprawny: częstość = liczba wejść z przycięciem / liczba wszystkich wejść = ${fmtInt(Z4_HITS)} / ${fmtInt(Z4_N)}.`,
      },
      {
        id: 's3',
        text: `Szansa przycięcia wzrosła zatem z ${fmtPct(CHANCE)} do ${fmtPct(Z4_FREQ)}.`,
        isError: true,
        why: `Tu częstość z ${fmtInt(Z4_N)} wejść zostaje pomylona z szansą. Szansa to wartość, do której częstość zmierza przy wielu wejściach; ${fmtInt(Z4_N)} wejścia to o wiele za mało, żeby ją zmierzyć.`,
      },
      {
        id: 's4',
        text: `Gdyby szansa dalej wynosiła ${fmtPct(CHANCE)}, taki dzień praktycznie nie mógłby się zdarzyć.`,
        isError: true,
        why: `Mógłby, i to często. Przy szansie ${fmtPct(CHANCE)} co najmniej ${przyciec(Z4_HITS)} na ${fmtInt(Z4_N)} wejścia wypadają w około ${fmtPct(Z4_P)} takich dni — częściej niż co trzeci.`,
      },
      {
        id: 's5',
        text: 'Zanim zgłoszę regresję, sprawdzę częstość z całego ostatniego tygodnia.',
        isError: false,
        why: 'To rozsądny krok: więcej wejść w jednym rachunku daje spokojniejszą częstość.',
      },
    ],
    correctReasoning: `Wczoraj częstość wyniosła ${fmtFixed(Z4_FREQ, 2)}, ale policzono ją z ${fmtInt(Z4_N)} wejść. Przy niezmienionej szansie ${fmtPct(CHANCE)} taki albo gorszy dzień zdarza się w około ${fmtPct(Z4_P)} przypadków, więc sam w sobie niczego nie dowodzi. O zmianie szansy można mówić dopiero wtedy, gdy częstość z dużo większej liczby wejść leży wyraźnie poza lejkiem wokół ${fmtFixed(CHANCE, 2)}.`,
    hints: [
      'Dane i dzielenie są w porządku. Szukaj miejsc, w których z jednej liczby wyciąga się za dużo.',
      `Dwa fragmenty mówią coś o szansie, choć danych jest na to za mało. Dla jednego z nich warto policzyć: jak często przy szansie ${fmtPct(CHANCE)} wypadają co najmniej ${przyciec(Z4_HITS)} na ${fmtInt(Z4_N)} wejścia?`,
      `Błędne są fragmenty trzeci i czwarty. Trzeci myli częstość z ${fmtInt(Z4_N)} wejść z szansą. Czwarty twierdzi, że taki dzień jest prawie niemożliwy, a zdarza się w około ${fmtPct(Z4_P)} przypadków.`,
    ],
    explanation: `To ta sama pułapka co „Mała próba”: liczba jest policzona poprawnie, a wniosek z niej — nie. Pytanie kontrolne, które warto zadawać przy każdym raporcie: jak często taki wynik wychodzi, gdy nic się nie zmieniło?`,
    samples: { correct: ['s3', 's4'], wrong: ['s3'] },
  },
  {
    kind: 'predykcja',
    id: '2.1-z5',
    title: 'Rzadkie przycięcie',
    prompt: `Po poprawce przycięcie zdarza się rzadko: szansa przy jednym wejściu to ${fmtPct(RARE_CHANCE)}. Puszczamy ${swiatow(WORLDS)}, w każdym ${wejsc(RARE_N)}.\n\n**W ilu z ${fmtInt(WORLDS)} światów nie będzie ani jednego przycięcia?** Ustaw liczbę, potem zobacz losowanie.`,
    input: { type: 'slider', min: 0, max: WORLDS, step: 1, format: (v) => swiatow(v) },
    demo: rareDemo,
    hints: [
      `${fmtPct(RARE_CHANCE)} ze ${fmtInt(RARE_N)} wejść to średnio ${fmtNum(RARE_CHANCE * RARE_N)} przycięcie na świat. Czy „średnio jedno” znaczy, że w każdym świecie jest dokładnie jedno?`,
      `Żeby świat został bez przycięć, każde ze ${fmtInt(RARE_N)} wejść musi przejść gładko. Jedno wejście przechodzi gładko z szansą ${fmtNum(1 - RARE_CHANCE)}. Co się dzieje z tą szansą, gdy „gładko” ma się udać ${fmtInt(RARE_N)} razy z rzędu?`,
      `szansa, że w świecie nie będzie przycięcia = (1 − ${fmtNum(RARE_CHANCE)}) do potęgi ${fmtInt(RARE_N)} = ${fmtFixed(RARE_NONE, 3)}. Na ${swiatow(WORLDS)}: ${fmtInt(WORLDS)} × ${fmtFixed(RARE_NONE, 3)} = ${fmtNum(RARE_EXPECTED, 1)}, czyli około ${fmtInt(Math.round(RARE_EXPECTED))}.`,
    ],
    explanation: `Rzadkie zdarzenie łatwo przeoczyć: w mniej więcej co trzecim świecie ${wejsc(RARE_N)} nie pokazuje ani jednego przycięcia, choć problem istnieje. „Nie widziałem ani razu” nie znaczy „nie zdarza się”. Ile wejść trzeba, żeby rzadkie zdarzenie prawie na pewno zobaczyć — o tym jest lekcja 2.6.`,
    reveal(answer, state) {
      const s = state as RareState;
      const truth = quietWorlds(s);
      const guess = Number(answer);
      const miss = Math.abs(guess - truth);
      const none = probNone(RARE_CHANCE, RARE_N);
      const expected = s.worlds.length * none;
      // typ zgodny z rachunkiem jest najlepszy z możliwych — także wtedy, gdy los wypadł daleko od niego
      const byTheBook = Math.abs(guess - Math.round(expected)) <= 1;
      const usual = usualQuietRange(s.worlds.length, none);
      let own = '';
      if (byTheBook && miss > 1) {
        own = ` Twój typ zgadza się z rachunkiem — lepiej przewidzieć się nie da. Różnica między ${fmtInt(guess)} a ${fmtInt(truth)} to sam los.`;
      }
      if (guess <= 2) {
        own = ` Niski typ bierze się zwykle z rozumowania „średnio ${fmtNum(RARE_CHANCE * RARE_N)} przycięcie na świat, więc prawie każdy świat jakieś ma”. Ale przycięcia nie rozkładają się po równo: część światów dostaje dwa albo trzy, a część żadnego.`;
      } else if (guess >= s.worlds.length - 2) {
        own = ` Wysoki typ bierze się zwykle z myśli „${fmtPct(RARE_CHANCE)} to prawie nic”. Przy jednym wejściu — tak. Przy ${fmtInt(RARE_N)} wejściach szans na przycięcie jest ${fmtInt(RARE_N)} i w większości światów któraś się spełnia.`;
      }
      return {
        truthText: `${fmtInt(truth)} z ${swiatow(s.worlds.length)}`,
        verdict: miss <= 1 || byTheBook ? 'trafione' : miss <= 3 ? 'blisko' : 'daleko',
        comment: `Rachunek bez losowania: szansa, że w jednym świecie nie będzie przycięcia = (1 − ${fmtNum(RARE_CHANCE)}) do potęgi ${fmtInt(RARE_N)} = ${fmtFixed(none, 3)}. Na ${swiatow(s.worlds.length)} daje to średnio ${fmtInt(s.worlds.length)} × ${fmtFixed(none, 3)} = ${fmtNum(expected, 1)}. W tym losowaniu wyszło ${fmtInt(truth)}; z innym ziarnem w około ${fmtPct(usual.share)} przypadków wychodzi od ${fmtInt(usual.lo)} do ${fmtInt(usual.hi)}.${own}`,
      };
    },
    samples: { correct: Math.round(RARE_EXPECTED), wrong: 0 },
  },
];
