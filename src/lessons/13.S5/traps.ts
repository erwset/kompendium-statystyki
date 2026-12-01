/** Lekcja 13.S5 — pułapki: spadek w panelu = spadek chodzenia; stały mnożnik; interpolacja „przywraca” zakręty. */
import { makeEnv } from '../../engine/env';
import { fmtFixed } from '../../engine/format';
import type { ActorSpec, BlockItem, Demo, Env, LabelItem, SceneSpec, Trap } from '../../engine/types';
import { DEFAULT_SEED_S5, DIGITS, PAUSE_A, PAUSE_B, STEP_A, STEP_B, STOP_THR, afterAt, at, drawData, factsOf, fragmentOf, rd, seedA } from './model';
import { BOX_TRAP, CAM_TRAP, change, fragTitle, mTxt, pctAbs, pctTxt, polyLength, rTxt, sec, trackActors } from './scene';
import { fragmentSamples } from './model';
import { resampleTrackByTime } from '../../stats/spatial';

const F0 = factsOf(drawData(makeEnv(DEFAULT_SEED_S5, {})));
const PAUSE_MIN = 0.15;

interface Bar { key: string; label: string; value: number; color: 'blue' | 'orange' }
const Y0 = -4.6, H = 9, X = [-3, 3];
/** Dwa słupki drogi z wartościami (podpisy kategorii pod osią). */
function barsScene(bars: Bar[], title: string, caption: string, vmax: number): SceneSpec {
  const h = (v: number): number => Math.max(0.01, (v / vmax) * H);
  const items: BlockItem[] = bars.map((b, i) => ({ key: b.key, pos: [X[i], Y0 + h(b.value) / 2, 0], size: [3, h(b.value), 0.2], color: b.color, info: `${b.label}: ${mTxt(b.value)} m` }));
  const labels: LabelItem[] = [
    { key: 'tytul', pos: [0, 6.6, 0], text: title, style: 'title' },
    ...bars.flatMap((b, i): LabelItem[] => [
      { key: `w${b.key}`, pos: [X[i], Y0 + h(b.value) + 0.5, 0], text: `${mTxt(b.value)} m`, style: 'value', color: b.color },
      { key: `k${b.key}`, pos: [X[i], Y0 - 0.7, 0], text: b.label, color: b.color },
    ]),
  ];
  const actors: ActorSpec[] = [
    { kind: 'lines', id: 'podstawa', series: [{ key: 'p', points: [[-6, Y0, 0], [6, Y0, 0]], color: 'grid', width: 1 }] },
    { kind: 'blocks', id: 'slupki', shape: 'box', items },
    { kind: 'labels', id: 'podpisy', items: labels },
  ];
  return { camera: CAM_TRAP, actors, caption };
}
const VMAX = 720;

const demoPanel: Demo<{ wspolny: boolean }> = {
  params: [{ id: 'wspolny', label: `wspólny krok ${sec(STEP_A)}`, kind: 'toggle', default: false, help: `Wyłączone: porównanie z panelu (build 1.7 co ${sec(STEP_B)}, build 1.8 co ${sec(STEP_A)}).` }],
  init: (env) => ({ wspolny: env.params.wspolny === true }),
  view: (s, env) => {
    const { b, a } = drawData(env);
    const first: Bar = s.wspolny ? { key: 'b', label: `build 1.7 co ${sec(STEP_A)}`, value: b.L[at(STEP_A)], color: 'orange' } : { key: 'b', label: `build 1.7 co ${sec(STEP_B)}`, value: b.L[at(STEP_B)], color: 'blue' };
    return barsScene([first, { key: 'a', label: `build 1.8 co ${sec(STEP_A)}`, value: a.L[at(STEP_A)], color: 'orange' }], 'Średnia droga w sesji', s.wspolny ? 'Oba buildy przy tym samym kroku zapisu.' : 'Porównanie z panelu: różne kroki zapisu.', VMAX);
  },
  readouts: (s, env) => {
    const { b, a } = drawData(env), from = s.wspolny ? b.L[at(STEP_A)] : b.L[at(STEP_B)];
    return [{ label: 'zmiana drogi', text: pctTxt(change(from, a.L[at(STEP_A)], DIGITS.L)), strong: true }];
  },
};

const pauseOf = (env: Env): number => rd(Number.isFinite(Number(env.params.pauza)) ? Number(env.params.pauza) : PAUSE_A, 2);
const demoFactor: Demo<{ pause: number; L05: number; L2: number; ratio: number; factor: number }> = {
  params: [{ id: 'pauza', label: 'Szansa postoju po (build 1.8)', kind: 'slider', default: PAUSE_A, min: PAUSE_MIN, max: 0.45, step: 0.05, format: (v) => fmtFixed(v, 2), help: `W buildzie 1.7 szansa postoju wynosi ${fmtFixed(PAUSE_B, 2)}.` }],
  init: (env) => ({ pause: pauseOf(env), ...afterAt(env.seed, pauseOf(env)), factor: factsOf(drawData(env)).ratioB }),
  view: (s) => barsScene([
    { key: 'b', label: `build 1.8 co ${sec(STEP_B)} (symulacja)`, value: s.L05, color: 'blue' },
    { key: 'a', label: `co ${sec(STEP_A)} / ${rTxt(s.factor)}`, value: rd(s.L2, DIGITS.L) / rd(s.factor, DIGITS.R), color: 'orange' },
  ], 'Droga buildu 1.8: prawdziwy zapis gęsty i przeliczona z rzadkiego', `Lewy słupek: zapis co ${sec(STEP_B)} z symulacji. Prawy: zapis co ${sec(STEP_A)} podzielony przez mnożnik z buildu 1.7.`, VMAX),
  readouts: (s) => {
    const conv = rd(s.L2, DIGITS.L) / rd(s.factor, DIGITS.R);
    return [
      { label: 'błąd przeliczenia', text: pctTxt(change(s.L05, conv, DIGITS.L)), strong: true },
      { label: 'mnożnik z buildu 1.7', text: rTxt(s.factor) },
      { label: 'prawdziwy mnożnik w buildzie 1.8 przy tej szansie postoju', text: rTxt(s.ratio) },
    ];
  },
};

const demoInterp: Demo<{ interp: boolean }> = {
  params: [{ id: 'interp', label: `interpolacja do ${sec(STEP_B)}`, kind: 'toggle', default: false }],
  init: (env) => ({ interp: env.params.interp === true }),
  view: (s, env) => {
    const frag = fragmentOf(seedA(env.seed, 1), PAUSE_A);
    return { camera: CAM_TRAP, actors: trackActors({ frag, blue: null, orange: STEP_A, thr: STOP_THR, interp: s.interp ? STEP_B : undefined, showLen: true, title: fragTitle('1.8', frag) }, BOX_TRAP),
      caption: s.interp ? 'Mniejsze kropki to punkty dopisane interpolacją: leżą na tych samych odcinkach.' : `Zapis co ${sec(STEP_A)} z buildu 1.8.` };
  },
  readouts: (s, env) => {
    const frag = fragmentOf(seedA(env.seed, 1), PAUSE_A), smp = fragmentSamples(frag, STEP_A);
    const len = s.interp ? polyLength(resampleTrackByTime(smp.times, smp.pos, STEP_B).positions) : polyLength(smp.pos);
    return [
      { label: s.interp ? 'droga fragmentu po interpolacji' : 'droga fragmentu', text: `${mTxt(len)} m`, strong: true },
      { label: `średnia droga buildu 1.8 co ${sec(STEP_A)}`, text: `${mTxt(drawData(env).a.L[at(STEP_A)])} m — interpolacja nie zmienia żadnej sesji` },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 's5-panel', title: 'Spadek drogi w panelu to spadek chodzenia',
    claim: `„Droga spadła o ${fmtFixed(-F0.panelL * 100, 0)}% — gracze chodzą mniej.”`,
    body: `Kusi, bo liczba pochodzi z tego samego panelu co zawsze. Ale panel porównuje zapis co ${sec(STEP_B)} z zapisem co ${sec(STEP_A)}, a sam rzadszy zapis zabiera drodze ${pctAbs(F0.loss[at(STEP_A)])}. Przy wspólnym kroku ${sec(STEP_A)} droga zmienia się o ${pctTxt(F0.commonL)}. Zanim zmianę metryki przypiszesz graczom, sprawdź dziennik zmian pomiaru i porównaj buildy przy tym samym kroku.`,
    watch: `Włącz „wspólny krok ${sec(STEP_A)}” i patrz na znak zmiany w odczycie.`,
    demo: demoPanel,
    fix: { lessonId: '12.5', text: 'Trajektorie' },
  },
  {
    id: 's5-mnoznik', title: 'Stały mnożnik przeliczeniowy',
    claim: `„Przeliczę stare dane współczynnikiem ${rTxt(F0.ratioB)} i wykres będzie ciągły.”`,
    body: `Kusi, bo jeden współczynnik jest prosty. Ale iloraz drogi różni się między sesjami (w buildzie 1.7 od ${rTxt(F0.rMin)} do ${rTxt(F0.rMax)}) i zależy od zachowania: w buildzie 1.8 wynosi średnio ${rTxt(F0.ratioA)}. Gdy zmienia się zachowanie, przeliczenie przekłamuje właśnie efekt, który chcesz zmierzyć.`,
    watch: `Ustaw „Szansa postoju po (build 1.8)” na ${fmtFixed(PAUSE_B, 2)} — tyle, ile w buildzie 1.7 — a potem na ${fmtFixed(PAUSE_MIN, 2)}. Porównaj „błąd przeliczenia”.`,
    demo: demoFactor,
    fix: { lessonId: '5.14', text: 'Trajektoria z próbek' },
  },
  {
    id: 's5-interpolacja', title: 'Interpolacja przywróci zakręty',
    claim: `„Zagęszczę nowy zapis interpolacją do ${sec(STEP_B)} i porównam ze starym.”`,
    body: `Kusi, bo „uzupełniamy brakujące punkty”. Ale [[interpolacja liniowa]] (linear interpolation) kładzie nowe punkty na odcinkach między zapisami co ${sec(STEP_A)}. Łamana się nie zmienia, więc droga też nie: zakręty, których zapis nie widział, nie wracają. Porównanie robi się w drugą stronę — stary, gęsty zapis przepróbkowujemy do ${sec(STEP_A)}.`,
    watch: `Włącz „interpolacja do ${sec(STEP_B)}”: kropek przybywa, a łamana i droga fragmentu zostają te same.`,
    demo: demoInterp,
    fix: { lessonId: '12.5', text: 'Trajektorie' },
  },
];
