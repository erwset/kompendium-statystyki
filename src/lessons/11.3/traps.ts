import { fmtFixed, fmtInt, fmtSigned } from '../../engine/format';
import type { Demo, Env, LabelItem, Trap } from '../../engine/types';
import {
  BASE_OPTS, DAYS_BEFORE, EVENING_SHIFT, N_BIG, N_SMALL, STREAM_BIG, STREAM_SALT, STREAM_TRAP, type Balance, type Week,
  assignOf, balance, biasTruth, drawWeekExact, frameTest, freshWeights, newSalt, ultraAfterFreshWeighted, ultraShareOf, weightedDiff,
} from './model';
import { CAM_TRAP, diffPts, pctText, ptsText, sceneOf } from './scene';

const ms = (x: number): string => `${fmtSigned(x, 2)} ms`;
const RAW_TRUTH = biasTruth('kalendarz', BASE_OPTS);
const ADJ_TRUTH = (ultraAfterFreshWeighted(BASE_OPTS.ultraDiff) - ultraShareOf(DAYS_BEFORE, BASE_OPTS.ultraDiff)) * BASE_OPTS.ultraMs;
const info = (items: Array<[string, string]>): LabelItem[] => items.map(([key, text], i) => ({ key, pos: [-12.2, 0.2 - i * 0.9, 0.2], text, style: i === 0 ? 'value' : 'normal', anchor: 'left' }));

// ── pułapka 1: „wyrównam w analizie” ──
interface T1 { on: boolean; bal: Balance; diff: number }
const t1Memo = new Map<number, Week>();
const t1Week = (env: Env): Week => {
  let w = t1Memo.get(env.seed);
  if (!w) { if (t1Memo.size > 20) t1Memo.clear(); w = drawWeekExact(N_BIG, env.rng(STREAM_BIG), BASE_OPTS); t1Memo.set(env.seed, w); }
  return w;
};
const adjustDemo: Demo<T1> = {
  params: [{ id: 'wyrownaj', label: 'Wyrównaj nowych graczy', kind: 'toggle', default: false }],
  init: (env) => {
    const w = t1Week(env), g = assignOf('kalendarz', w, 0), on = Boolean(env.params.wyrownaj);
    if (!on) return { on, bal: balance(w, g), diff: frameTest(w.frame, g, 0).diff };
    const wt = freshWeights(w, g);
    return { on, bal: balance(w, g, wt), diff: weightedDiff(w.frame, g, wt) };
  },
  view: (s) => sceneOf({
    cam: CAM_TRAP, grid: null, hists: null, bars: null,
    board: { rows: [{ key: 'fresh', pair: s.bal.fresh }, { key: 'ultra', pair: s.bal.ultra }], x: -5, title: `kalendarz, ${fmtInt(N_BIG)} sesji${s.on ? ', nowi wyrównani wagami' : ''}` },
    extra: info([
      ['efekt', `pozorny efekt w tym losowaniu: ${ms(s.diff)}`],
      ['rachunek', `rachunek bez losowania: ${ms(s.on ? ADJ_TRUTH : RAW_TRUTH)}`],
      ['prawda', 'prawdziwy efekt oświetlenia: 0 ms'],
    ]),
    caption: s.on ? 'Wagi wyrównały nowych graczy. Ultra nie ma w logach, więc wyrównać się go nie da.' : 'Przydział kalendarzem: grupy różnią się i nowymi graczami, i ultra.',
  }),
  readouts: (s) => [
    { label: 'różnica udziału nowych graczy', text: ptsText(diffPts(s.bal.fresh)), value: diffPts(s.bal.fresh) },
    { label: 'różnica udziału ultra', text: ptsText(diffPts(s.bal.ultra)), value: diffPts(s.bal.ultra) },
    { label: 'pozorny efekt (w tym losowaniu)', text: ms(s.diff), value: s.diff, strong: true },
  ],
};

// ── pułapka 2: „kto pierwszy, ten nowy” ──
interface T2 { first: boolean; n: number; week: Week; g: number[]; bal: Balance; salt: number }
const firstDemo: Demo<T2> = {
  params: [
    { id: 'pierwsi', label: 'Nowe dostaje pierwsze 50% sesji każdego dnia', kind: 'toggle', default: true },
    { id: 'n', label: 'Liczba sesji', kind: 'choice', default: String(N_SMALL), options: [N_SMALL, N_BIG].map((v) => ({ value: String(v), label: `${fmtInt(v)} sesji` })) },
  ],
  init: (env) => {
    const first = Boolean(env.params.pierwsi), n = String(env.params.n) === String(N_BIG) ? N_BIG : N_SMALL;
    const week = drawWeekExact(n, env.rng(STREAM_TRAP), { ...BASE_OPTS, eveningShift: EVENING_SHIFT }), salt = newSalt(env.rng(STREAM_SALT));
    const g = assignOf(first ? 'pierwsi' : 'losowy', week, salt);
    return { first, n, week, g, salt, bal: balance(week, g) };
  },
  view: (s) => sceneOf({
    cam: CAM_TRAP, hists: null, bars: null,
    grid: s.n === N_SMALL ? { week: s.week, colors: s.g.map((k) => (k === 1 ? 'orange' : 'blue')), showUltra: true, marks: true } : null,
    gridTitle: `${fmtInt(N_SMALL)} sesji; w dniu od rana do wieczora`,
    board: { rows: [{ key: 'weak', pair: s.bal.weak }, { key: 'fresh', pair: s.bal.fresh }, { key: 'ultra', pair: s.bal.ultra }], x: s.n === N_SMALL ? 1.2 : -5, title: `${s.first ? 'pierwsza połowa dnia' : 'losowo'}, ${fmtInt(s.n)} sesji` },
    extra: info([['ultra', `ultra: nowe − stare = ${ptsText(diffPts(s.bal.ultra))}`]]),
    caption: s.first ? 'Poranne sesje dostają nowe oświetlenie; wieczorni gracze częściej grają na ultra.' : 'Skrót identyfikatora nie wie, o której kto gra.',
  }),
  readouts: (s) => [
    { label: 'ultra w grupach: stare / nowe', text: `${pctText(s.bal.ultra[0])} / ${pctText(s.bal.ultra[1])}` },
    { label: 'różnica udziału ultra', text: ptsText(diffPts(s.bal.ultra)), value: diffPts(s.bal.ultra), strong: true },
  ],
};

export const traps: Trap[] = [
  {
    id: 'wyrownam-w-analizie', title: 'Wyrównam w analizie',
    claim: '„Wyrównam w analizie sprzęt i staż graczy — po co mi losowanie?”',
    body: `Kusi, bo lekcja 11.11 tak robi. Ale wyrównać można tylko cechy zapisane w logach. Ultra w logach nie ma, więc dalej przechyla wynik. W tym świecie wagi wyrównujące nowych graczy przesuwają pozorny efekt tylko z ${ms(RAW_TRUTH)} do ${ms(ADJ_TRUTH)} (rachunek bez losowania): nowi gracze nie wpływają na klatkę, a ultra zostaje nierówne. Losowanie wyrównuje także cechy, których nie zapisujemy.`,
    watch: 'Włącz „Wyrównaj nowych graczy”. Wiersz nowych na tablicy się wyrównuje, wiersz ultra prawie się nie rusza, a pozorny efekt zostaje.',
    demo: adjustDemo,
    fix: { lessonId: '11.14', text: 'analiza wrażliwości na ukrytą cechę' },
  },
  {
    id: 'kto-pierwszy', title: 'Kto pierwszy, ten nowy',
    claim: '„Losowo, czyli kto pierwszy, ten dostaje nowe oświetlenie — przecież to przypadkowe.”',
    body: `Kusi, bo kolejność wejścia wydaje się bez znaczenia. Ale pierwsze sesje dnia to poranni gracze, a oni różnią się od wieczornych ([[rytm dobowy]]): w tym świecie wieczorem ultra jest o ${fmtFixed(200 * EVENING_SHIFT, 0)} punktów procentowych częstsze niż rano. „Przypadkowe” to nie „losowe”: o przydziale decyduje godzina, a godzina wiąże się z tym, kto gra. Taka różnica nie maleje z liczbą sesji. Losowanie przez skrót identyfikatora (lekcja 4.12) nie wie, o której kto gra.`,
    watch: `Przy włączonym przełączniku porównaj ${fmtInt(N_SMALL)} i ${fmtInt(N_BIG)} sesji: różnica udziału ultra stoi w miejscu. Wyłącz przełącznik: przy skrócie identyfikatora różnica bierze się tylko z losu i zwykle jest mała.`,
    demo: firstDemo,
    fix: { lessonId: '5.12', text: 'próba wygodna' },
  },
];
