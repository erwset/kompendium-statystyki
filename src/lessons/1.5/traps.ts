/**
 * Lekcja 1.5 — pułapki.
 *   1. „Pierwiastek z poprawionej wariancji to poprawione odchylenie” — średnie odchylenie przez n − 1
 *      dalej jest za małe (przy 5 sesjach ok. 1,88 ms zamiast 2).
 *   2. „Z poprawką 5 sesji wystarczy” — brak obciążenia to nie mała niepewność: pojedyncze wyniki skaczą
 *      od ok. 0,7 do 9,5 ms² (środkowe 90%).
 */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Readout, SceneSpec, Trap } from '../../engine/types';
import { percentile } from '../../stats/describe';
import { MIDDLE_PCT, N_BASE, TRAP1_NS, TRAP1_VALUES, TRAP2_SHOWN, TRIALS, TRUE_SD, TRUE_VAR, expectedSd, middleVar, shownMean, trialOf, drawRaw } from './model';
import { L_SMALL, histActors, maxBin, ms, ms2, sesjach, sesji, topActors } from './scene';
import { experimentHist, experimentState, type SbState } from './sandbox';

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);

// ───────────────────────────── pułapka 1: odchylenie ─────────────────────────────

const trap1Demo: Demo<SbState> = {
  params: [
    { id: 'n', label: 'Liczba sesji w próbie', kind: 'slider', default: N_BASE, values: [...TRAP1_VALUES], format: (v) => sesji(v) },
    { id: 'sd', label: 'Pokaż odchylenie zamiast wariancji', kind: 'toggle', default: true },
  ],
  init(env) {
    return experimentState(env, Math.round(num(env.params.n, N_BASE)), TRIALS, 'bell', env.params.sd !== false);
  },
  view(s): SceneSpec {
    return {
      camera: L_SMALL.cam,
      actors: [
        ...topActors(L_SMALL, { cloud: { xs: s.cloud, jitter: s.jitter }, cloudOpacity: 0.5, sample: s.last, squares: false, sampleTitle: 'średnia ostatniej próby' }),
        ...histActors(L_SMALL, experimentHist(s)),
      ],
      caption: `${fmtInt(TRIALS)} prób po ${sesji(s.n)}: ${s.sd ? 'odchylenia standardowe' : 'wariancje'} dzielone przez liczbę (pomarańczowe) i przez liczbę − 1 (niebieskie).`,
    };
  },
  readouts(s): Readout[] {
    const m = shownMean(s.blue);
    if (!s.sd) {
      return [
        { label: 'średnia wariancja przez liczbę − 1 (ms²)', text: fmtFixed(m, 2), value: m, tag: 'przez-n1', strong: true },
        { label: 'prawdziwa wariancja (ms²)', text: fmtNum(TRUE_VAR, 2), value: TRUE_VAR },
      ];
    }
    const e = expectedSd(s.n);
    return [
      { label: 'średnie odchylenie przez liczbę − 1 (ms)', text: fmtFixed(m, 2), value: m, tag: 'przez-n1', strong: true },
      { label: 'rachunek bez losowania (ms)', text: fmtFixed(e, 2), value: e },
      { label: 'prawdziwe odchylenie (ms)', text: fmtNum(TRUE_SD, 2), value: TRUE_SD },
      { label: 'brakuje średnio', text: `${fmtFixed((1 - e / TRUE_SD) * 100, 1)}%`, value: 1 - e / TRUE_SD },
    ];
  },
};

const [A, B] = TRAP1_NS;
/** Przykład dwóch wariancji symetrycznie wokół prawdy. */
const LOW = TRUE_VAR / 2;
const HIGH = (TRUE_VAR * 3) / 2;

// ───────────────────────────── pułapka 2: jedna próba ─────────────────────────────

interface OneState {
  k: number;
  cloud: Float64Array;
  jitter: Float64Array;
  sample: Float64Array;
  blue: Float64Array;
}

const trap2Demo: Demo<OneState> = {
  params: [{ id: 'k', label: 'Pokaż jedną próbę (numer)', kind: 'slider', default: 1, min: 1, max: TRAP2_SHOWN, step: 1, format: fmtInt }],
  init(env) {
    const k = Math.round(Math.min(TRAP2_SHOWN, Math.max(1, num(env.params.k, 1))));
    const s = experimentState(env, N_BASE, TRIALS, 'bell', false);
    const raw = drawRaw(env, N_BASE, TRIALS);
    return { k, cloud: s.cloud, jitter: s.jitter, sample: trialOf(raw, N_BASE, k - 1).slice(), blue: s.blue };
  },
  view(s): SceneSpec {
    const v = s.blue[s.k - 1];
    const m = shownMean(s.blue);
    return {
      camera: L_SMALL.cam,
      actors: [
        ...topActors(L_SMALL, { cloud: { xs: s.cloud, jitter: s.jitter }, cloudOpacity: 0.5, sample: s.sample, squares: false, sampleTitle: `średnia próby ${fmtInt(s.k)}` }),
        ...histActors(L_SMALL, {
          mode: 'var',
          orange: null,
          blue: s.blue,
          scaleMax: maxBin('var', s.blue),
          markers: [{ key: 'sr-n1', value: m, text: `przez liczbę − 1: średnio ${fmtFixed(m, 2)}`, color: 'blue', row: 1, tag: 'przez-n1' }],
          dot: { value: v, text: `próba ${fmtInt(s.k)}: ${ms2(v)}`, color: 'accent' },
        }),
      ],
      caption: `Niebieskie: wariancje ${fmtInt(TRIALS)} prób po ${sesji(N_BASE)}, dzielone przez liczbę − 1. Kropka: wynik wybranej próby.`,
    };
  },
  readouts(s): Readout[] {
    const v = s.blue[s.k - 1];
    const lo = percentile(s.blue, (100 - MIDDLE_PCT) / 2);
    const hi = percentile(s.blue, 100 - (100 - MIDDLE_PCT) / 2);
    const [tlo, thi] = middleVar(N_BASE);
    return [
      { label: `wariancja próby ${fmtInt(s.k)} (ms²)`, text: fmtFixed(v, 2), value: v, tag: 'wynik', strong: true },
      { label: `środkowe ${fmtInt(MIDDLE_PCT)}% wyników (ms²)`, text: `${fmtFixed(lo, 2)} – ${fmtFixed(hi, 2)}`, tag: 'przez-n1', strong: true },
      { label: `rachunek bez losowania (ms²)`, text: `${fmtFixed(tlo, 2)} – ${fmtFixed(thi, 2)}` },
      { label: `to samo jako odchylenie (ms)`, text: `${fmtFixed(Math.sqrt(tlo), 2)} – ${fmtFixed(Math.sqrt(thi), 2)}` },
    ];
  },
};

const [MLO, MHI] = middleVar(N_BASE);

export const traps: Trap[] = [
  {
    id: 'pierwiastek',
    title: 'Poprawione odchylenie',
    claim: '„Pierwiastek z poprawionej wariancji to poprawione odchylenie. Skoro wariancja przez n − 1 trafia, to odchylenie też.”',
    body: `Wariancja przez liczbę − 1 trafia średnio w prawdę: ${ms2(TRUE_VAR)}. Odchylenie to jej pierwiastek, a pierwiastek „spłaszcza” duże wyniki bardziej niż małe: dwie wariancje ${fmtNum(LOW, 2)} i ${fmtNum(HIGH, 2)} ms² mają średnią ${fmtNum(TRUE_VAR, 2)}, ale ich pierwiastki ${fmtFixed(Math.sqrt(LOW), 2)} i ${fmtFixed(Math.sqrt(HIGH), 2)} ms mają średnią ${fmtFixed((Math.sqrt(LOW) + Math.sqrt(HIGH)) / 2, 2)}, a nie ${fmtNum(TRUE_SD, 2)}. Pierwiastek skraca nadwyżkę dużych wyników bardziej niż niedobór małych: ${fmtNum(HIGH, 2)} ms² leży o ${fmtNum(HIGH - TRUE_VAR, 2)} nad prawdą, a jego pierwiastek tylko o ${fmtFixed(Math.sqrt(HIGH) - TRUE_SD, 2)} ms nad ${ms(TRUE_SD)}; ${fmtNum(LOW, 2)} ms² leży o ${fmtNum(TRUE_VAR - LOW, 2)} pod prawdą, a jego pierwiastek aż o ${fmtFixed(TRUE_SD - Math.sqrt(LOW), 2)} ms pod ${ms(TRUE_SD)}. Dlatego średnie odchylenie dalej jest za małe. Rachunek dla dzwonu: przy ${sesjach(A)} średnio ${ms(expectedSd(A))} zamiast ${ms(TRUE_SD)}, przy ${sesjach(B)} — ${ms(expectedSd(B))}. W praktyce to drobiazg, ale słowo „poprawione” nie znaczy „bez błędu”: poprawka Bessela usuwa obciążenie wariancji, nie odchylenia.`,
    watch: `Zostaw włączone odchylenie i porównaj niebieską linię średniej z linią prawdy przy ${sesjach(A)} i przy ${sesjach(B)}. Potem wyłącz odchylenie: przy wariancji niebieska linia stoi na prawdzie.`,
    demo: trap1Demo,
    fix: { lessonId: '6.4', text: 'Obciążenie i jego poprawianie' },
  },
  {
    id: 'jedna-proba',
    title: 'Pięć sesji z poprawką',
    claim: `„Z poprawką ${sesji(N_BASE)} wystarczy: przeciętnie trafia w prawdę.”`,
    body: `Przeciętnie — w wielu powtórzeniach. Ty masz jedno. Przy ${sesjach(N_BASE)} pojedyncza wariancja przez liczbę − 1 skacze ogromnie: środkowe ${fmtInt(MIDDLE_PCT)}% wyników leży od ${fmtFixed(MLO, 2)} do ${ms2(MHI)}, czyli odchylenie od ${fmtFixed(Math.sqrt(MLO), 2)} do ${ms(Math.sqrt(MHI))}. Brak obciążenia to nie mała niepewność: poprawka przesuwa środek, ale rozrzutu wyników nie zmniejsza. Zmniejsza go tylko więcej sesji.`,
    watch: `Przewijaj suwak „pokaż jedną próbę” i patrz, gdzie ląduje kropka. Porównaj ją z linią prawdy i odczytaj środkowe ${fmtInt(MIDDLE_PCT)}% wyników.`,
    demo: trap2Demo,
    fix: { lessonId: '6.1', text: 'Jak bardzo skacze wynik z próby' },
  },
];
