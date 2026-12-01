/**
 * Lekcja 4.2 — pułapka „więcej cyfr to naprawi”: średnia liczba różnych stanów przy 2, 4 i 6 cyfrach
 * na tle liczby stanów (skala logarytmiczna). Liczone dokładnie dla wszystkich ziaren (także miliona przy 6 cyfrach).
 */
import { fmtCountCase, fmtInt, fmtNum, fmtPct } from '../../engine/format';
import { logAxisTicks } from '../../engine/scales';
import type { Demo, SceneSpec, Trap } from '../../engine/types';
import { BIG, DIGIT_CHOICES, digitStats, meanPlaces, stateCount } from './model';
import { CAM_TRAP, LOGBARS, cyfr, logBarActors, type LogBarRow } from './scene';

interface TrapState {
  rows: Array<LogBarRow & { digits: number }>;
}

/** Udział w procentach z dwiema cyframi znaczącymi (5,8%, 0,44%, 0,033%). */
export function shareText(mean: number, states: number): string {
  const share = mean / states;
  const places = meanPlaces(digitsOf(states));
  if (places > 1) return fmtPct(share, places);
  const digits = Math.max(1, Math.min(4, 1 - Math.floor(Math.log10(share * 100))));
  return fmtPct(share, digits);
}

/** Liczba cyfr z liczby stanów (100 → 2). */
const digitsOf = (states: number): number => Math.round(Math.log10(states));
const meanText = (r: LogBarRow): string => `średnio ${fmtNum(r.mean, meanPlaces(digitsOf(r.states)))} (${shareText(r.mean, r.states)})`;

function rowsNow(): TrapState['rows'] {
  return DIGIT_CHOICES.map((d) => ({ digits: d, name: cyfr(d), states: stateCount(d), mean: digitStats(d).mean }));
}

const demo: Demo<TrapState> = {
  params: [],
  init: () => ({ rows: rowsNow() }),
  view(s): SceneSpec {
    return {
      camera: CAM_TRAP,
      actors: [
        ...logBarActors(s.rows, logAxisTicks([1, 10 ** LOGBARS.decades], 4, fmtInt), meanText),
        { kind: 'labels', id: 'podpisy', items: [{ key: 'tytul', pos: [0, 7.1, 0.3], text: 'niebieski: liczba stanów; pomarańczowy: średnio różnych stanów', style: 'title', keepLit: true }] },
      ],
      caption: 'Skala logarytmiczna: każda kreska to dziesięć razy więcej. Pomarańczowy słupek odstaje od niebieskiego coraz bardziej.',
    };
  },
  readouts(s) {
    return s.rows.map((r) => ({
      label: `${cyfr(r.digits)}: wykorzystana część stanów`,
      text: `${fmtNum(r.mean, meanPlaces(r.digits))} / ${fmtInt(r.states)} = ${shareText(r.mean, r.states)}`,
      tag: 'srednia',
      strong: r.digits === BIG,
    }));
  },
};

const big = digitStats(BIG);

export const traps: Trap[] = [
  {
    id: '4.2-wiecej-cyfr',
    title: 'Więcej cyfr to naprawi',
    claim: '„Cztery cyfry to za mało; z sześcioma będzie milion losowań.”',
    body: `Liczba stanów rośnie stokrotnie z każdą parą cyfr, ale średnia liczba różnych stanów — dużo wolniej. Przy ${fmtCountCase(BIG, 'cyfrze', 'cyfrach')} stanów jest ${fmtInt(big.count)}, a ziarno daje średnio ${fmtNum(big.mean, 1)} różnego stanu, najwięcej ${fmtInt(big.max)}. Wykorzystana część stanów nie rośnie, tylko maleje. Przepis „kwadrat i środek” ma tę samą wadę przy każdej długości: kwadrat z zerami w środku szybko ciągnie ciąg w krótką pętlę albo w zero.`,
    watch: 'Porównaj długość pomarańczowych słupków z niebieskimi w każdym wierszu i odczytaj odsetki pod sceną.',
    demo,
    fix: { lessonId: '4.4', text: 'przepis z gwarantowanym pełnym okresem (co znaczy naprawdę ogromny okres: lekcja 4.9)' },
  },
];
