/** Lekcja 5.18 — pułapki: stosunek do średniej jako sygnał; mapa bez poprawki na brzeg. */
import { fmtCount, fmtFixed, fmtInt, fmtNum, fmtPct, krotnie } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import type { MapStats, World } from './model';
import { BIG, B_TARGET, MID, SMALL, bgPerM3, drawWorld, edgeStats, fullVoxels, mapStats, meanPerVoxel, probMaxAtLeast, typicalMax } from './model';
import { avg, m, sceneOf } from './scene';

const TINY = 0.25, TINY_K = 2, HALF = 0.5;
const bgOnly = (w: World): World => ({ bg: w.bg, a: [] });
/** Szansa, że samo tło da woksel ponad medianą maksimum (obwódkę) przy danym rozmiarze. */
export const glowChance = (size: number): number => { const t = typicalMax(size); return probMaxAtLeast(t.median + 1, t.mean, t.n); };

const ratioDemo: Demo<{ w: World; ms: MapStats }> = {
  params: [{ id: 'rozmiar', label: 'Rozmiar woksela', kind: 'slider', default: SMALL, values: [TINY, SMALL, MID, 2], format: (v) => m(v) }],
  init(env) {
    const w = bgOnly(drawWorld(env));
    const size = typeof env.params.rozmiar === 'number' ? env.params.rozmiar : SMALL;
    return { w, ms: mapStats(w, [], { size, sx: 0, sz: 0 }) };
  },
  view: (s) => sceneOf({ w: s.w, bPts: [], map: s.ms, marks: false, caption: `Samo tło, bez skupiska. Woksele ${m(s.ms.setting.size)}; obwódka = ponad typowym maksimum tła.` }),
  readouts(s) {
    let max = 0;
    for (const c of s.ms.counts) if (c > max) max = c;
    const t = s.ms.tmax;
    return [
      { label: 'średnio w wokselu', text: avg(t.mean), value: t.mean },
      { label: 'najgorętszy woksel', text: fmtInt(max), value: max },
      { label: 'stosunek do średniej', text: krotnie(max / t.mean), value: max / t.mean, strong: true },
      { label: 'typowe maksimum tła (mediana / 95%)', text: `${fmtInt(t.median)} / ${fmtInt(t.q95)}`, value: t.median },
    ];
  },
};

const edgeDemo: Demo<{ w: World; ms: MapStats; edges: ReturnType<typeof edgeStats> }> = {
  params: [{ id: 'poprawka', label: 'Poprawka na brzeg', kind: 'toggle', default: false }],
  init(env) {
    const w = bgOnly(drawWorld(env));
    return { w, ms: mapStats(w, [], { size: MID, sx: MID / 2, sz: MID / 2 }), edges: edgeStats(w) };
  },
  view: (s, env) => sceneOf({ w: s.w, bPts: [], map: s.ms, marks: false, correction: env.params.poprawka === true, caption: `Samo tło, woksele ${m(MID)} przesunięte o ${m(MID / 2)} w x i z.` }),
  readouts(s, env) {
    const corr = env.params.poprawka === true;
    const names = ['pełne woksele', 'w połowie wewnątrz', 'w ćwierci wewnątrz'];
    return s.edges.map((e, i) => {
      const digits = i === 2 ? 3 : 2, shown = Number(e.mean.toFixed(digits));   // narożne: 3 miejsca, żeby 0,375 / 0,25 = 1,50 się zgadzało
      const v = corr ? shown / e.frac : shown;
      return { label: `${names[i]}: ${corr ? 'gęstość na m³' : 'średnio przycięć'}`, text: fmtFixed(v, corr ? 2 : digits), value: v, strong: i > 0 };
    });
  },
};

export const traps: Trap[] = [
  {
    id: 'stosunek-do-sredniej',
    title: 'Największy stosunek do średniej = największy problem',
    claim: `„B ma ${fmtInt(B_TARGET / meanPerVoxel(SMALL))} razy więcej niż średnia — to najmocniejszy sygnał.”`,
    body: `Stosunek do średniej rośnie sam, gdy woksel maleje. Przy ${m(SMALL)} woksel z ${fmtInt(B_TARGET)} przycięciami to ${fmtInt(B_TARGET)} / ${avg(meanPerVoxel(SMALL))} = ${fmtNum(B_TARGET / meanPerVoxel(SMALL))} razy średnia. Przy ${m(TINY)} woksel z ${fmtInt(TINY_K)} przycięciami to ${fmtInt(TINY_K)} / ${fmtNum(meanPerVoxel(TINY), 5)} = ${fmtNum(TINY_K / meanPerVoxel(TINY))} razy — choć to wciąż sam szum. Mała średnia i tysiące wokseli: gdzieś zawsze wypadnie „rekord”. Liczy się porównanie z typowym maksimum tła, nie ze średnią. ${fmtCount(fullVoxels(SMALL), 'woksel', 'woksele', 'wokseli')} to ${fmtCount(fullVoxels(SMALL), 'porównanie', 'porównania', 'porównań')} naraz.`,
    watch: `Przesuwaj rozmiar woksela od największego do najmniejszego. Stosunek do średniej rośnie, a najgorętszy woksel samego tła zwykle nie wychodzi ponad wartość 95% maksimum tła, więc to wciąż zwykły przypadek. Ponad medianę maksimum (obwódka) sam przypadek wychodzi często: przy ${m(SMALL)} w ${fmtPct(glowChance(SMALL))} map, przy ${m(BIG)} w ${fmtPct(glowChance(BIG))}. Dlatego potrzebny jest test trwałości.`,
    demo: ratioDemo,
    fix: { lessonId: '7.8', text: 'Wiele porównań naraz' },
  },
  {
    id: 'brzeg-bez-poprawki',
    title: 'Mapa bez poprawki na brzeg',
    claim: '„Przy ścianach przycięć prawie nie ma — ściany są bezpieczne.”',
    body: `Woksel, który w połowie leży poza strefą, zbiera przycięcia tylko z połowy swojej objętości: średnio ${fmtNum(bgPerM3())} × ${fmtNum(HALF)} = ${fmtNum(bgPerM3() * HALF)} zamiast ${fmtNum(bgPerM3())}. Zimne brzegi to skutek geometrii, nie bezpieczeństwa. Poprawka: gęstość = przycięcia w wokselu / objętość woksela wewnątrz strefy. Woksel brzegowy z ${fmtInt(bgPerM3() * HALF)} przycięciem na pół objętości ma tę samą gęstość co środkowy z ${fmtInt(bgPerM3())}.`,
    watch: 'Włącz poprawkę na brzeg. Odczyt dla wokseli połówkowych wraca do poziomu pełnych. Narożnych jest tylko 8, więc ich średnia skacze między ziarnami, ale wokół tych samych 2 na m³.',
    demo: edgeDemo,
    fix: { lessonId: '12.2', text: 'Mapy i normalizacja' },
  },
];
