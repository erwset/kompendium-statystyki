import { fmtFixed, fmtInt } from '../../engine/format';
import { SCENE_AREA } from '../../engine/pixels';
import type { Demo, Trap } from '../../engine/types';
import { BASE, D_AUC, D_MAX, D_SE, K, P6, P6_MAX, P6_SE, REPEATS, boundAuc, makeRun, repeatWinners, round, type Run, type SplitKind } from './model';
import { SPLIT_PLAYER, compactCam, fa, sceneOf } from './scene';

const CAM_T = compactCam(SCENE_AREA.pulapki);
interface TwoBars { run: Run; split: SplitKind; bound: number }
const barsDemo = (paramId: string, label: string, toRun: (on: boolean) => { email: boolean; split: SplitKind }, caption: (on: boolean) => string): Demo<TwoBars> => ({
  params: [{ id: paramId, label, kind: 'toggle', default: true }],
  init: (env) => {
    const c = toRun(env.params[paramId] === true);
    return { run: makeRun(env, { ...BASE, ...c }, 1), split: c.split, bound: round(boundAuc(), D_AUC) };
  },
  view: (d, env) => sceneOf({ split: d.split, bars: { test: d.run.test, deploy: d.run.deploy, bound: d.bound }, bound: d.bound, camera: CAM_T, caption: caption(env.params[paramId] === true) }),
  readouts: (d) => [
    { label: 'AUC na teście', text: fa(d.run.test), value: d.run.test, tag: 'test', strong: true },
    { label: 'AUC po wdrożeniu', text: fa(d.run.deploy), value: d.run.deploy, tag: 'wdrozenie', strong: true },
    { label: 'granica możliwości', text: fa(d.bound), value: d.bound, tag: 'granica' },
  ],
});

interface Winners { winners: number[] | null; bound: number }
const winnersDemo: Demo<Winners> = {
  params: [],
  init: () => ({ winners: null, bound: round(boundAuc(), D_AUC) }),
  view: (d) => {
    const mean = d.winners ? d.winners.reduce((a, b) => a + b, 0) / d.winners.length : null;
    return sceneOf({ split: 'gracze', hist: { winners: d.winners ?? [], truth: P6.auc }, bars: mean === null ? null : { test: mean, deploy: P6.auc, bound: d.bound }, bound: d.bound, camera: CAM_T,
      caption: `Pokaz idei: ${fmtInt(P6.variants)} wariantów to ${fmtInt(P6.variants)} losowań z dzwonu (średnia ${fmtFixed(P6.auc, 2)}, odchylenie ${fmtFixed(P6_SE, D_SE)}); modeli nie uczymy.` });
  },
  readouts: (d) => d.winners ? [
    { label: 'średni zwycięzca na teście', text: fa(d.winners.reduce((a, b) => a + b, 0) / d.winners.length), value: d.winners.reduce((a, b) => a + b, 0) / d.winners.length, tag: 'zwyciezcy', strong: true },
    { label: 'prawdziwe AUC (po wdrożeniu)', text: fa(P6.auc), value: P6.auc, tag: 'wdrozenie' },
  ] : [],
  actions: [{
    id: 'powtorz', label: `Powtórz ${fmtInt(REPEATS)} razy`,
    run: function* (d, env) {
      const all = repeatWinners(env, P6.auc, P6_SE, P6.variants);
      for (let k = 40; k < all.length; k += 40) yield { ...d, winners: all.slice(0, k) };
      return { ...d, winners: all };
    },
    progress: (d) => (d.winners ? d.winners.length / REPEATS : 0),
  }],
};

export const traps: Trap[] = [
  {
    id: 'wyzsze-lepsze', title: 'Wyższe AUC na teście',
    claim: '„Im wyższe AUC na teście, tym lepiej — lepszy wynik to lepszy model.”',
    body: 'Wynik wyraźnie powyżej tego, co dają uczciwe cechy, to najczęściej przeciek, nie geniusz. Granicą jest AUC samej prawdziwej szansy odejścia: żaden model na cechach dostępnych w dniu decyzji nie przekroczy jej wyraźnie. Zanim się ucieszysz, sprawdź okno każdej cechy i to, czy test udaje wdrożenie.',
    watch: 'Przełączaj cechę „e-mail Wróć”. Z e-mailem słupek testu wystrzeliwuje wysoko ponad przerywaną linię granicy, a słupek wdrożenia zostaje pod nią.',
    demo: barsDemo('email', 'Cecha „e-mail Wróć”', (on) => ({ email: on, split: 'gracze' }), (on) => (on ? 'Z e-mailem: model uczy się cechy, której po wdrożeniu nie ma.' : 'Bez e-maila: test i wdrożenie blisko siebie.')),
    fix: { lessonId: '14.12', text: 'AUC i jego granice' },
  },
  {
    id: 'cv-po-wierszach', title: 'Walidacja krzyżowa po wierszach',
    claim: '„Walidację krzyżową robimy po wierszach — tak jest domyślnie, a losowy podział jest bezstronny.”',
    body: 'Losowy podział jest bezstronny względem wierszy, a nie graczy. Przy powtarzanych pomiarach (gracz × tydzień, sesje, próbki pozycji) wiersze jednego gracza są do siebie podobne, więc informacja o graczu przecieka między częściami. To ten sam problem co [[pseudoreplikacja]]: wiersze udają niezależne, a niezależni są gracze. Dziel po graczach — każdy gracz w całości po jednej stronie.',
    watch: `Przełączaj podział. Po wierszach „sąsiedzi” (${fmtInt(K)} najbliższych wierszy) widzą w nauce inne tygodnie tego samego gracza i test wypada wyżej niż po graczach. Słupek wdrożenia zmienia się przy tym mniej niż słupek testu.`,
    demo: barsDemo('wiersze', 'Podział po wierszach', (on) => ({ email: false, split: on ? 'wiersze' : 'gracze' }), (on) => (on ? `Po wierszach: tygodnie gracza ${fmtInt(SPLIT_PLAYER)} po obu stronach.` : 'Po graczach: każdy gracz w całości po jednej stronie.')),
    fix: { lessonId: '12.1', text: 'pseudoreplikacja' },
  },
  {
    id: 'wybor-na-tescie', title: 'Najlepszy z 20 na teście',
    claim: '„Sprawdziliśmy 20 wariantów na teście i wybraliśmy najlepszy — nic nie dopasowywaliśmy.”',
    body: `Wybór jest dopasowaniem do szumu testu. Gdy warianty są równie dobre, zwycięża ten, który miał najwięcej szczęścia, więc jest średnio o ${fmtFixed(P6_MAX, D_MAX)} błędu standardowego lepszy, niż jest naprawdę (tyle przy niezależnych wynikach wariantów; na wspólnym teście wyniki są powiązane, więc nieco mniej, ale nadal więcej niż zero). Warianty wybieraj na danych walidacyjnych albo walidacją krzyżową, a test otwórz raz.`,
    watch: `Kliknij „Powtórz ${fmtInt(REPEATS)} razy”. Każde powtórzenie to ${fmtInt(P6.variants)} wariantów o prawdziwym AUC ${fmtFixed(P6.auc, 2)} i wybór najlepszego na teście. Histogram zwycięzców leży na prawo od niebieskiej linii prawdy.`,
    demo: winnersDemo,
    fix: { lessonId: '7.9', text: 'ogród rozwidlających się ścieżek' },
  },
];
