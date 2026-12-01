/**
 * Lekcja 2.1 — piaskownica: prawdziwa szansa, liczba wejść, liczba światów (ziarno ustawia pole pod spodem).
 * Ta sama scena co w krokach: wieże świata 1 z przodu, wykres wszystkich światów z tyłu.
 */
import { fmtFixed, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import type { Demo, LabelItem, LineSeries, LiveFormula, Readout } from '../../engine/types';
import { frequencyStandardError } from '../../stats/prob';
import { CHANCE, LONG_RUN, countHits, drawWorlds, freqDigits as digits, frequency, spreadAt } from './model';
import { CAM_MAIN, CHART_MAIN, chartActors, chartPos, entryDots, floorActor, krotnie, runningLine, seCalc, seFormula, swiatow, towerItems, towerLabels, wejsc, wejscLoc } from './scene';

export interface SandboxState {
  chance: number;
  /** Liczba wejść w każdym świecie. */
  n: number;
  /** Światy; pierwszy to świat 1 (jego wejścia stoją na wieżach). */
  worlds: Uint8Array[];
}

/** Wartości suwaka liczby wejść. */
const N_VALUES = [10, 30, 100, 300, 1000, 3000, LONG_RUN];
/** Dwa stopnie tego suwaka to tyle razy więcej wejść — o to pyta wstęp. */
const N_JUMP = N_VALUES[2] / N_VALUES[0];
/** Od tej częstości na górnym końcu kreski lejka jej podpis stoi pod kreską (u góry jest tytuł osi). */
const LABEL_BELOW_FROM = 0.85;
/** Szansa, przy której iloczyn szansa × (1 − szansa) jest największy. */
const WIDEST_AT = 0.5;

/** Najmniej i najwięcej przycięć w jednym świecie. */
function hitRange(worlds: Uint8Array[]): { min: number; max: number } {
  const hits = worlds.map((w) => countHits(w));
  return { min: Math.min(...hits), max: Math.max(...hits) };
}

export const sandbox: Demo<SandboxState> = {
  params: [
    { id: 'chance', label: 'Prawdziwa szansa przycięcia', kind: 'slider', default: CHANCE, min: 0.05, max: 0.95, step: 0.05, format: (v) => fmtPct(v) },
    { id: 'n', label: 'Liczba wejść w każdym świecie', kind: 'slider', default: 1000, values: N_VALUES, scale: 'log', format: fmtInt },
    { id: 'worlds', label: 'Liczba światów', kind: 'slider', default: 20, values: [1, 2, 5, 10, 20, 50], format: fmtInt },
  ],
  intro:
    `Ty ustawiasz prawdziwą szansę — scena pokazuje, co widać z próby. Sprawdź trzy rzeczy: czy linie zawsze zbiegają do ustawionej szansy; przy jakiej szansie lejek jest najszerszy; ile razy zwęża się lejek, gdy wejść jest ${fmtInt(N_JUMP)} razy więcej. Odpowiedzi na dwa ostatnie pytania porównaj z ostatnim wzorem pod sceną. „Nowe ziarno” losuje wszystko od początku.`,
  init(env) {
    const chance = typeof env.params.chance === 'number' ? env.params.chance : CHANCE;
    const n = typeof env.params.n === 'number' ? env.params.n : 1000;
    const count = typeof env.params.worlds === 'number' ? env.params.worlds : 20;
    return { chance, n, worlds: drawWorlds(env, count, n, chance) };
  },
  view(s) {
    const first = s.worlds[0];
    const hits = countHits(first);
    const series: LineSeries[] = [];
    s.worlds.forEach((w, k) => {
      if (k > 0) series.push({ key: `swiat-${k}`, points: runningLine(CHART_MAIN, w, s.n), color: 'orange', width: 1.5, opacity: 0.5, tags: ['swiaty'] });
    });
    const labels: LabelItem[] = [];
    if (s.worlds.length >= 2) {
      const sp = spreadAt(s.worlds, s.n);
      const top = chartPos(CHART_MAIN, s.n, sp.max, 0.08);
      series.push({ key: 'lejek', points: [chartPos(CHART_MAIN, s.n, sp.min, 0.08), top], color: 'accent', width: 4, tags: ['lejek'] });
      // podpis nad kreską; gdy kreska sięga pod sam szczyt wykresu (wysoka szansa) — pod nią, żeby nie wchodził na tytuł osi
      const high = sp.max > LABEL_BELOW_FROM;
      const at = high ? chartPos(CHART_MAIN, s.n, sp.min, 0.08) : top;
      labels.push({ key: 'lejek', pos: [at[0], at[1] + (high ? -0.25 : 0.25), at[2]], text: `lejek: ${fmtFixed(sp.width, 3)}`, style: 'value', color: 'accent', anchor: high ? 'top' : 'bottom', tags: ['lejek'] });
    } else {
      const f = frequency(hits, s.n);
      const p = chartPos(CHART_MAIN, s.n, f, 0.1);
      labels.push({ key: 'teraz', pos: [p[0], p[1] + 0.28, p[2]], text: fmtFixed(f, digits(s.n)), style: 'value', color: 'orange', anchor: 'bottom', tags: ['czestosc'] });
    }
    series.push({ key: 'swiat-0', points: runningLine(CHART_MAIN, first, s.n), color: 'orange', width: 3, tags: ['czestosc', 'swiaty'] });
    return {
      camera: CAM_MAIN,
      actors: [
        floorActor(),
        { kind: 'blocks', id: 'awatary', shape: 'sphere', items: towerItems(first, s.n) },
        {
          kind: 'labels',
          id: 'podpisy',
          items: [...towerLabels(hits, s.n, { tunnel: false }), { key: 'swiat-1', pos: [-5.2, 0.02, 3.5], text: 'wieże: świat 1 (gruba linia)', style: 'muted' }],
        },
        ...chartActors(CHART_MAIN, { series, labels, dots: entryDots(CHART_MAIN, first, s.n) }, { chance: s.chance, chanceLabel: `szansa ${fmtPct(s.chance)}` }),
      ],
      caption: `${swiatow(s.worlds.length)} po ${wejsc(s.n)}, prawdziwa szansa ${fmtPct(s.chance)}.${s.worlds.length >= 2 ? ' Fioletowa kreska: szerokość lejka na końcu.' : ' Przy jednym świecie lejka nie ma — dodaj światy suwakiem.'}`,
    };
  },
  readouts(s): Readout[] {
    const hits = countHits(s.worlds[0]);
    const f = frequency(hits, s.n);
    const out: Readout[] = [
      { label: 'świat 1: wejścia z przycięciem', text: `${fmtInt(hits)} z ${fmtInt(s.n)}`, tag: 'przyciecie' },
      { label: 'świat 1: częstość', text: fmtFixed(f, digits(s.n)), value: f, tag: 'czestosc', strong: true },
      { label: 'świat 1: odległość częstości od prawdziwej szansy', text: fmtFixed(Math.abs(f - s.chance), digits(s.n)), value: Math.abs(f - s.chance) },
    ];
    if (s.worlds.length >= 2) {
      const sp = spreadAt(s.worlds, s.n);
      out.push(
        { label: 'średnia częstość ze wszystkich światów', text: fmtFixed(sp.mean, digits(s.n) + 1), value: sp.mean, tag: 'swiaty' },
        { label: 'szerokość lejka na końcu', text: fmtFixed(sp.width, 3), value: sp.width, tag: 'lejek', strong: true },
        { label: 'ile typowych rozrzutów (z ostatniego wzoru) mieści się w szerokości lejka', text: `około ${fmtNum(sp.width / frequencyStandardError(s.chance, s.n), 1)}`, tag: 'lejek' },
      );
    }
    return out;
  },
  formulas(s): LiveFormula[] {
    const hits = countHits(s.worlds[0]);
    const f = frequency(hits, s.n);
    const out: LiveFormula[] = [
      {
        result: { label: 'częstość (świat 1)', value: f, text: fmtFixed(f, digits(s.n)), tag: 'czestosc' },
        expr: [
          { label: 'liczba wejść z przycięciem', value: hits, text: fmtInt(hits), tag: 'przyciecie' },
          '/',
          { label: 'liczba wszystkich wejść', value: s.n, text: fmtInt(s.n), tag: 'wszystkie' },
        ],
      },
    ];
    if (s.worlds.length >= 2) {
      // Na liczbach przycięć, nie na częstościach: przy 30, 300 i 3 000 wejściach częstości nie mają dokładnego
      // zapisu dziesiętnego i odejmowanie zaokrąglonych liczb nie zgadzałoby się co do ostatniej cyfry.
      const sp = spreadAt(s.worlds, s.n);
      const range = hitRange(s.worlds);
      out.push({
        result: { label: 'szerokość lejka', value: sp.width, text: fmtFixed(sp.width, 3), tag: 'lejek' },
        expr: [
          '(',
          { label: 'najwięcej przycięć w jednym świecie', value: range.max, text: fmtInt(range.max), tag: 'lejek' },
          '−',
          { label: 'najmniej przycięć w jednym świecie', value: range.min, text: fmtInt(range.min), tag: 'lejek' },
          ')',
          '/',
          { label: 'liczba wejść', value: s.n, text: fmtInt(s.n), tag: 'wszystkie' },
        ],
        note: 'To samo co największa częstość − najmniejsza częstość wśród światów, tylko policzone na liczbach przycięć — tak rachunek zgadza się co do cyfry.',
      });
    }
    const smaller = s.n / N_JUMP;
    const compare =
      smaller >= N_VALUES[0]
        ? ` Dla porównania przy ${wejscLoc(smaller)}: ${seCalc(s.chance, smaller)}.`
        : '';
    out.push(
      seFormula(
        s.chance,
        s.n,
        'typowy rozrzut częstości',
        `Rachunek bez losowania — nie zależy od ziarna. Widać z niego odpowiedzi na pytania ze wstępu. Iloczyn szansa × (1 − szansa) jest największy przy szansie ${fmtPct(WIDEST_AT)} (${fmtNum(WIDEST_AT)} × ${fmtNum(1 - WIDEST_AT)} = ${fmtNum(WIDEST_AT * (1 - WIDEST_AT))}), więc tam lejek jest najszerszy. ${fmtInt(N_JUMP)} razy więcej wejść zmniejsza rozrzut o pierwiastek z ${fmtInt(N_JUMP)}, czyli około ${krotnie(Math.sqrt(N_JUMP))}.${compare}${s.worlds.length >= 2 ? ' Ile takich rozrzutów mieści się w szerokości lejka, pokazuje ostatni odczyt — to zależy od liczby światów i od losu.' : ''}`,
      ),
    );
    return out;
  },
};
