/** Lekcja 13.3 — pułapki. */
import { axisTicks } from '../../engine/scales';
import { fmtFixed, fmtNum, fmtP, fmtSigned } from '../../engine/format';
import type { ActorSpec, Demo, Trap } from '../../engine/types';
import {
  type Daily, N_GROUP, OVERLAP_EFFECT, RATE_HOLD, RATE_TEST, SE_ONE, TOP_SHARE, TRAP1_MAX, TRAP1_MIN, Z_CI,
  bandOf, dailyCorrelation, drawDaily, holdPlayers, jitter, overlapOf, summarize, testPlayers, topOnlyPlayers, topWorld,
} from './model';
import { CAM_TRAP, type Rect, TRAP_RECT, dualChart, fmtEff, fmtQ, fmtRate, scene, stripChart, whiskChart } from './scene';
import { dualLook } from './sandbox';

// ── pułapka 1: nakładanie przedziałów ──
const T1_LEFT: Rect = { ...TRAP_RECT, x1: 1.4 }, T1_RIGHT: Rect = { ...TRAP_RECT, x0: 5.2, x1: 9.6 };
const D_LO = -1.5, D_HI = 0.5;
function diffActors(r: Rect, effect: number): ActorSpec[] {
  const ov = overlapOf(effect), band = bandOf(), y = (v: number): number => r.y0 + ((v - D_LO) / (D_HI - D_LO)) * (r.y1 - r.y0), x = r.x0 + 1.2;
  return [
    { kind: 'axis', id: 'r-os', from: [r.x0, r.y0, 0], to: [r.x0, r.y1, 0], ticks: axisTicks([D_LO, D_HI], 4, (v) => fmtNum(v, 1)), tickDir: [-1, 0, 0], title: 'różnica [/h]' },
    { kind: 'plane', id: 'r-pas', center: [(r.x0 + r.x1) / 2, (y(band[0]) + y(band[1])) / 2, -0.1], size: [r.x1 - r.x0, y(band[1]) - y(band[0])], normal: 'z', color: 'accent', opacity: 0.18, tags: ['pas'] },
    { kind: 'lines', id: 'r-linie', series: [
      { key: 'zero', points: [[r.x0, y(0), 0.1], [r.x1, y(0), 0.1]], color: 'neutral', width: 2 },
      { key: 'przedzial', points: [[x, y(ov.diffLo), 0.2], [x, y(ov.diffHi), 0.2]], color: ov.significant ? 'orange' : 'neutral', width: 4 },
    ] },
    { kind: 'blocks', id: 'r-punkt', shape: 'sphere', items: [{ key: 'est', pos: [x, y(effect), 0.3], size: 0.3, color: ov.significant ? 'orange' : 'neutral', info: `różnica ${fmtEff(effect)}, przedział ${fmtEff(ov.diffLo)} … ${fmtEff(ov.diffHi)}` }] },
    { kind: 'labels', id: 'r-podpisy', items: [
      { key: 'zero', pos: [r.x1, y(0) + 0.35, 0.3], text: 'zero', style: 'muted', anchor: 'right' },
      { key: 'pas', pos: [r.x1, y((band[0] + band[1]) / 2), 0.3], text: 'pas', style: 'normal', color: 'accent', anchor: 'right' },
    ] },
  ];
}
const demo1: Demo<Record<string, never>> = {
  params: [{ id: 'effect', label: 'prawdziwy efekt', kind: 'slider', default: OVERLAP_EFFECT, min: TRAP1_MIN, max: TRAP1_MAX, step: 0.01, format: (v) => fmtSigned(v, 2) }],
  init: () => ({}),
  view: (_s, env) => {
    const e = Number(env.params.effect);
    return scene([...whiskChart(T1_LEFT, { effect: e, n: N_GROUP, kind: 'ci', names: ['build 1.6', 'ze zmianą'] }), ...diffActors(T1_RIGHT, e)],
      'Lewo: dwie grupy z przedziałami 95%. Prawo: przedział różnicy; podświetlony pas — przedziały grup zachodzą, a różnica jest istotna.', CAM_TRAP);
  },
  readouts: (_s, env) => {
    const ov = overlapOf(Number(env.params.effect)), band = bandOf();
    const inBand = ov.effect > band[0] && ov.effect < band[1];
    return [
      { label: 'przedziały grup', text: ov.overlaps ? 'zachodzą' : 'rozłączne' },
      { label: 'przedział różnicy', text: `${fmtEff(ov.diffLo)} … ${fmtEff(ov.diffHi)}`, strong: true },
      { label: 'wartość p', text: fmtP(ov.p), value: ov.p },
      { label: 'w pasie sprzeczności', text: inBand ? 'tak' : 'nie' },
    ];
  },
};

// ── pułapka 2: podwójna oś ──
const T2_RECT: Rect = { ...TRAP_RECT, x1: 7.8 };
const demo2: Demo<{ daily: Daily }> = {
  params: [
    { id: 'rightLo', label: 'prawa oś: dół', kind: 'slider', default: 0, min: -12, max: 4, step: 1, format: (v) => fmtNum(v) },
    { id: 'rightHi', label: 'prawa oś: góra', kind: 'slider', default: 8, min: 5, max: 24, step: 1, format: (v) => fmtNum(v) },
  ],
  init: (env) => ({ daily: drawDaily(env) }),
  view: (s, env) => scene(dualChart(T2_RECT, s.daily, Number(env.params.rightLo), Number(env.params.rightHi)), 'Szara linia: aktywni gracze (lewa oś); pomarańczowa: przycięcia na godzinę (prawa oś).', CAM_TRAP),
  readouts: (s, env) => [
    { label: 'wygląda na', text: `linie ${dualLook(s.daily, Number(env.params.rightLo), Number(env.params.rightHi))}` },
    { label: 'korelacja dzienna (w tym losowaniu)', text: fmtFixed(dailyCorrelation(s.daily), 2), value: dailyCorrelation(s.daily), strong: true },
  ],
};

// ── pułapka 3: sama średnia ──
const TW = topWorld();
const demo3: Demo<{ jit: number[] }> = {
  params: [{ id: 'top', label: `poprawa tylko dla ${fmtNum(TOP_SHARE * 100)}% najgorszych`, kind: 'toggle', default: false }],
  init: (env) => ({ jit: jitter(env) }),
  view: (s, env) => {
    const v17 = env.params.top === true ? topOnlyPlayers() : testPlayers();
    return scene(stripChart(TRAP_RECT, [
      { key: 'g16', values: holdPlayers(), color: 'blue', name: 'build 1.6', sum: summarize(holdPlayers()) },
      { key: 'g17', values: v17, color: 'orange', name: env.params.top === true ? 'build 1.7: tylko ogon' : 'build 1.7: wszyscy', sum: summarize(v17) },
    ], s.jit), 'Gracze obu grup z pudełkami; przerywana kreska: średnia.', CAM_TRAP);
  },
  readouts: (_s, env) => {
    const a = summarize(holdPlayers()), b = summarize(env.params.top === true ? topOnlyPlayers() : testPlayers());
    return [
      { label: 'średnia: build 1.6 → build 1.7', text: `${fmtRate(a.mean)} → ${fmtRate(b.mean)}`, strong: true },
      { label: 'mediana: build 1.6 → build 1.7', text: `${fmtQ(a.median)} → ${fmtQ(b.median)}` },
      { label: 'dolny kwartyl: build 1.6 → build 1.7', text: `${fmtQ(a.q1)} → ${fmtQ(b.q1)}` },
      { label: 'górny kwartyl: build 1.6 → build 1.7', text: `${fmtQ(a.q3)} → ${fmtQ(b.q3)}` },
    ];
  },
};

const BAND = bandOf(), MED = summarize(holdPlayers()).median;
export const traps: Trap[] = [
  {
    id: 'naklad', title: 'Przedziały się nakładają',
    claim: '„Przedziały się nakładają, więc różnicy nie ma.”',
    body: `Kusi, bo na wykresie wygląda to jak remis. Ale przedziały grup są szersze, niż trzeba do oceny różnicy. Przy równych grupach połowa przedziału różnicy to ${fmtFixed(Z_CI, 2)} × √2 × błąd = ${fmtFixed(Z_CI, 2)} × 1,414 × ${fmtFixed(SE_ONE, 3)} = ${fmtFixed(-BAND[1], 2)}, a przedziały grup przestają się stykać dopiero przy różnicy 2 × ${fmtFixed(Z_CI, 2)} × ${fmtFixed(SE_ONE, 3)} = ${fmtFixed(-BAND[0], 2)}. Każda różnica między ${fmtFixed(-BAND[1], 2)} a ${fmtFixed(-BAND[0], 2)} daje oba naraz: przedziały grup zachodzą, a przedział różnicy nie obejmuje zera. Na wykresie dla decydenta rysuj przedział różnicy, nie dwa przedziały grup.`,
    watch: `Przesuwaj suwak „prawdziwy efekt” od ${fmtSigned(TRAP1_MIN, 2)} do ${fmtSigned(TRAP1_MAX, 2)}. W podświetlonym pasie przedziały grup po lewej zachodzą, a przedział różnicy po prawej leży cały poniżej zera.`,
    demo: demo1 as Demo<unknown>,
    fix: { lessonId: '7.6', text: 'Test i przedział to to samo' },
  },
  {
    id: 'dwie-osie', title: 'Dwie osie, jeden „związek”',
    claim: '„Dwie linie na dwóch osiach idą razem — związek widać gołym okiem.”',
    body: 'Kusi, bo [[podwójna oś]] wygląda profesjonalnie. Ale zakres każdej osi wybiera autor, więc może linie dowolnie zbliżyć, rozsunąć albo skrzyżować. Dane i ich korelacja zostają przy tym te same. Lepiej: dwa wykresy jeden pod drugim ze wspólną osią czasu albo wykres punktowy jednej wielkości względem drugiej.',
    watch: 'Przesuwaj suwaki „prawa oś: dół” i „prawa oś: góra”: linie raz idą razem, raz się rozjeżdżają, raz krzyżują. Odczyt korelacji stoi w miejscu.',
    demo: demo2 as Demo<unknown>,
    fix: { lessonId: '1.10', text: 'Dwie zmienne: rozrzut, kowariancja, korelacja' },
  },
  {
    id: 'srednia', title: 'Sama średnia „dla zarządu”',
    claim: '„Pokazuję średnią, bo zarząd nie zrozumie rozkładu.”',
    body: `Kusi, bo jedna liczba jest prosta. Ale spadek średniej z ${fmtRate(RATE_HOLD)} do ${fmtRate(RATE_TEST)} nie mówi, czy poprawa objęła wszystkich, czy tylko ogon. Przy tym samym spadku średniej możliwy jest świat, w którym [[mediana]] stoi: gracze powyżej 80. [[percentyl|percentyla]] (${fmtFixed(TW.cutValue, 1)} na godzinę, ich średnia ${fmtRate(TW.topMean)}) dostają tempo × ${fmtFixed(TW.factor, 3)}, czyli średnio o ${fmtRate(TW.topMean * (1 - TW.factor))} mniej. Cała grupa traci wtedy średnio ${fmtNum(TOP_SHARE, 1)} × ${fmtRate(TW.topMean * (1 - TW.factor))} = ${fmtRate(TOP_SHARE * TW.topMean * (1 - TW.factor))} — tyle samo. Najmniejszy z nich ma po zmianie ${fmtQ(TW.minAfter)}, więcej niż mediana ${fmtQ(MED)}, więc mediana i dolna połowa pudełka się nie ruszają; zmieniają się tylko górna połowa pudełka i ogon.`,
    watch: `Przełącz „poprawa tylko dla ${fmtNum(TOP_SHARE * 100)}% najgorszych”. Średnia grupy z buildem 1.7 zostaje ta sama, a mediana i dolny kwartyl wracają do poziomu grupy z buildem 1.6.`,
    demo: demo3 as Demo<unknown>,
    fix: { lessonId: '1.3', text: 'Średnia kontra mediana' },
  },
];
