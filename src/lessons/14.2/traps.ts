/**
 * Lekcja 14.2 — pułapki: „PCA wybiera ważne cechy” (skala cech) i „dużo rozrzutu = dużo informacji o wyniku”.
 * Sceny płaskie (ortho). Pułapka 1 liczy prawdę z macierzy (bez losowania), pułapka 2 używa tych samych graczy co kroki.
 */
import { fmtFixed, fmtInt, fmtPct, plural } from '../../engine/format';
import type { CameraSpec, Demo, Env, Readout, Trap } from '../../engine/types';
import { BINS, CORR, SD_MIN_DEFAULT, TRUTH, churnBins, truthOf, world } from './model';
import { barsScene, c2, pct1, type BarSpec } from './scene';

const FEATURE_LABELS = ['sesje', 'minuty', 'strefy'];
const pp = (x: number): string => `${fmtInt(x)} ${plural(x, 'punkt procentowy', 'punkty procentowe', 'punktów procentowych')}`;

// ───────────────────────────── 1. skala cech ─────────────────────────────

const memo = new Map<string, unknown>();
const cached = <T,>(key: string, make: () => T): T => {
  if (!memo.has(key)) {
    if (memo.size > 40) memo.clear();
    memo.set(key, make());
  }
  return memo.get(key) as T;
};

const scaleTruth = (env: Env): ReturnType<typeof truthOf> => {
  const std = env.params.std === true, sd = Number(env.params.sdmin ?? SD_MIN_DEFAULT);
  return cached(`skala|${std}|${sd}`, () => truthOf(CORR, std ? [1, 1, 1] : [1, sd, 1]));
};
/** Udział 1. składowej przy odchyleniu minut 10 razy większym niż pozostałych i bez standaryzacji. */
export const SCALE_TRAP = truthOf(CORR, [1, SD_MIN_DEFAULT, 1]);

const CAM_BARS: CameraSpec = { mode: 'ortho', position: [0, 0, 20], target: [4.1, 0.9, 0], viewHeight: 10.5, viewWidth: 12 };

const demoScale: Demo<Record<string, never>> = {
  params: [
    { id: 'std', label: 'Standaryzacja', kind: 'toggle', default: false },
    { id: 'sdmin', label: 'Odchylenie minut (pozostałe cechy mają 1)', kind: 'slider', default: SD_MIN_DEFAULT, min: 1, max: 20, step: 1, format: (v) => fmtInt(v) },
  ],
  init: () => ({}),
  view: (_d, env) => {
    const t = scaleTruth(env);
    const shares: BarSpec[] = [0, 1, 2].map((i) => ({ key: `u${i}`, x: i * 1.3, value: t.ratios[i], color: 'blue', name: `${i + 1}.`, text: pct1(Math.round(t.ratios[i] * 1000) / 10) }));
    const w: BarSpec[] = [0, 1, 2].map((j) => ({ key: `w${j}`, x: 5.2 + j * 1.3, value: Math.abs(t.vectors[0][j]), color: 'orange', name: FEATURE_LABELS[j], text: c2(t.vectors[0][j]) }));
    return barsScene({
      groups: [{ id: 'udzial', title: 'udział rozrzutu składowej', bars: shares }, { id: 'waga', title: 'przepis 1. składowej (waga cechy)', bars: w }],
      unit: 6, titleY: 4.4, camera: CAM_BARS,
      caption: env.params.std === true || Number(env.params.sdmin ?? SD_MIN_DEFAULT) === 1 ? 'Każda cecha ma rozrzut 1 (po standaryzacji albo z założenia): przepis 1. składowej ma prawie równe wagi.' : 'Bez standaryzacji cecha o największych liczbach sama tworzy 1. składową.',
    });
  },
  readouts: (_d, env) => {
    const t = scaleTruth(env), w = t.vectors[0].map(Math.abs);
    const top = w.indexOf(Math.max(...w)), next = Math.max(...w.filter((_, j) => j !== top));
    const out: Readout[] = [
      { label: 'udział 1. składowej', text: pct1(Math.round(t.ratios[0] * 1000) / 10), value: Math.round(t.ratios[0] * 1000) / 1000, strong: true },
      { label: 'przepis 1. składowej (sesje; minuty; strefy)', text: t.vectors[0].map(c2).join('; ') },
      { label: 'cecha z największą wagą', text: `${FEATURE_LABELS[top]} (waga o ${fmtFixed(w[top] - next, 2)} większa niż następnej)` },
    ];
    return out;
  },
};

// ───────────────────────────── 2. rozrzut a wynik ─────────────────────────────

const demoChurn: Demo<Record<string, never>> = {
  params: [{ id: 'od2', label: 'Odejście zależy od 2. składowej', help: 'Włączony: szansa odejścia rośnie z wynikiem na 2. składowej. Wyłączony: z wynikiem na 1. składowej.', kind: 'toggle', default: true }],
  init: () => ({}),
  view: (_d, env) => {
    const b = churnBins(env, world(env), env.params.od2 === false ? 0 : 1);
    const group = (c: number, x0: number, color: 'blue' | 'orange'): BarSpec[] => b.rates[c].map((r, i) => ({ key: `k${c}${i}`, x: x0 + i, value: r, color, name: `${i + 1}`, text: fmtPct(r, 0) }));
    return barsScene({
      groups: [{ id: 'sk1', title: 'koszyki 1. składowej', bars: group(0, 0, 'blue') }, { id: 'sk2', title: 'koszyki 2. składowej', bars: group(1, 7.5, 'orange') }],
      unit: 8, titleY: 4.6, camera: { mode: 'ortho', position: [0, 0, 20], target: [5.75, 0.9, 0], viewHeight: 10, viewWidth: 13 },
      line: { value: b.mean, text: `średnia ${fmtPct(b.mean, 0)}`, x: 5.75 },
      caption: 'Odsetek graczy, którzy odeszli, w pięciu koszykach po równo (1 = najniższe wyniki składowej, 5 = najwyższe).',
    });
  },
  readouts: (_d, env) => {
    const b = churnBins(env, world(env), env.params.od2 === false ? 0 : 1), range = (c: number): number => Math.round(100 * (Math.max(...b.rates[c]) - Math.min(...b.rates[c])));
    return [
      { label: 'odejścia w koszykach 1. składowej', text: b.rates[0].map((r) => fmtPct(r, 0)).join(' / ') },
      { label: 'odejścia w koszykach 2. składowej', text: b.rates[1].map((r) => fmtPct(r, 0)).join(' / ') },
      { label: 'średni odsetek odejść', text: fmtPct(b.mean, 0), value: Math.round(b.mean * 100) / 100 },
      { label: 'rozstęp między skrajnymi koszykami: 1. / 2. składowa', text: `${pp(range(0))} / ${pp(range(1))}`, strong: true },
    ];
  },
};

export const traps: Trap[] = [
  {
    id: 'minuty-najwazniejsze', title: 'PCA nie wybiera ważnych cech',
    claim: '„Minuty mają największy udział w 1. składowej, więc PCA mówi, że minuty są najważniejsze.”',
    body: `Kusi, bo przepis 1. składowej jest prawie samymi minutami, a ona sama niesie ${pct1(Math.round(SCALE_TRAP.ratios[0] * 1000) / 10)} rozrzutu. Ale to skutek skali: gdy odchylenie minut jest ${fmtInt(SD_MIN_DEFAULT)} razy większe niż pozostałych cech i nie ma standaryzacji, cecha o największych liczbach sama robi 1. składową. PCA mierzy jednostki. Po standaryzacji każda cecha ma rozrzut 1, a przepis wraca do prawie równych wag (${TRUTH.vectors[0].map(c2).join('; ')}). Nawet wtedy „ważna” znaczy tylko: ma duży wspólny rozrzut z innymi cechami. O odejściach czy przychodach PCA nic nie wie.`,
    watch: `Przy wyłączonej standaryzacji przesuwaj „Odchylenie minut” od 1 do ${fmtInt(SD_MIN_DEFAULT)}: udział 1. składowej rośnie, a przepis zamienia się w same minuty. Potem włącz standaryzację: przepis wraca do prawie równych wag, jakie suwak by nie stał.`,
    demo: demoScale,
    fix: { lessonId: '14.1', text: 'Segmentacja: skala cech zmienia skupiska' },
  },
  {
    id: 'rozrzut-nie-wynik', title: 'Dużo rozrzutu to jeszcze nie informacja o wyniku',
    claim: `„1. składowa niesie ${fmtInt(Math.round(TRUTH.ratios[0] * 100))}% rozrzutu, więc wystarczy do przewidywania odejść.”`,
    body: 'Kusi, bo duży udział rozrzutu brzmi jak duża ilość informacji. Ale PCA widzi same cechy, nigdy wyniku. Rozrzut mówi, gdzie gracze różnią się między sobą, a nie czy te różnice mają związek z odejściem. Odejście może zależeć od kierunku o małym rozrzucie. Przełącznik wybiera, od której składowej zależy szansa odejścia (te same losy w obu ustawieniach). Gdy zależy od 2. składowej, odsetek odejść w koszykach 1. składowej jest prawie równy średniej, a w koszykach 2. rośnie wyraźnie, choć 2. składowa niesie tylko niewielką część rozrzutu. To model z wynikiem, a nie sam rozrzut, rozstrzyga, które kierunki się przydają.',
    watch: `Zostaw „Odejście zależy od 2. składowej” włączone i porównaj koszyki obu składowych (${fmtInt(BINS)} koszyków po równo): w jednej grupie słupki są prawie równe, w drugiej rosną. Wyłącz przełącznik: role się odwracają.`,
    demo: demoChurn,
    fix: { lessonId: '14.11', text: 'Przewidywanie odejścia gracza' },
  },
];
