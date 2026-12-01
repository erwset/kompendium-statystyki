import { fmtInt, fmtPct } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { BIG, DEFAULT_PARAMS, N_DAY, OBSERVED, WORLD_NAME, exactWorld, fisherP, mapRate, noRate, scaleTab, type WorldData } from './model';
import { tableReadouts } from './sandbox';
import { CAM_TRAP, pWords, sceneOf } from './scene';

const pct = (x: number): string => fmtPct(x, 1);
const N_BIG = N_DAY * BIG;
const BIG_TAB = scaleTab(OBSERVED, BIG);

const moreData: Demo<{ data: WorldData; n: number }> = {
  params: [
    { id: 'swiat', label: 'Świat', kind: 'choice', default: 'B', options: (['B', 'C'] as const).map((w) => ({ value: w, label: `${w}: ${WORLD_NAME[w]}` })) },
    { id: 'n', label: 'Liczba sesji', kind: 'slider', default: N_DAY, values: [N_DAY, 2 * N_DAY, 5 * N_DAY, N_BIG], format: (v) => fmtInt(v) },
  ],
  init: (env) => {
    const n = Number(env.params.n ?? N_DAY);
    return { data: exactWorld(env.params.swiat === 'C' ? 'C' : 'B', { ...DEFAULT_PARAMS, n }), n };
  },
  view: (s, env) => sceneOf({
    data: s.data, seed: env.seed, nRef: s.n, colored: true, diagram: s.data.world, split: 0, gray: 'brak', camera: CAM_TRAP,
    caption: `Świat ${s.data.world}: mapa nic nie zmienia, przy każdej liczbie sesji.`,
  }),
  readouts: (s) => tableReadouts(s.data),
  intro: 'Przesuwaj liczbę sesji i patrz na wartość p.',
};

const D = exactWorld('D');
const splitDemo: Demo<{ split: boolean }> = {
  params: [{ id: 'rozbij', label: 'rozbij na staż', kind: 'toggle', default: false }],
  init: (env) => ({ split: env.params.rozbij === true }),
  view: (s, env) => sceneOf({
    data: D, seed: env.seed, nRef: N_DAY, colored: true, diagram: 'D', split: s.split ? 1 : 0, gray: 'poza', camera: CAM_TRAP,
    caption: s.split ? 'Świat D rozbity na nowych i weteranów.' : 'Świat D: zależność tworzy filtr zbierania danych.',
  }),
  readouts: (s) => s.split
    ? D.strata.map((t, i) => ({ label: i === 0 ? 'nowi: z mapą i bez' : 'weterani: z mapą i bez', text: `${pct(mapRate(t))} i ${pct(noRate(t))}` }))
    : [{ label: 'razem: z mapą i bez', text: `${pct(mapRate(D.tab))} i ${pct(noRate(D.tab))}` }],
  intro: 'Włącz rozbicie na staż i porównaj odsetki w pasach.',
};

export const traps: Trap[] = [
  {
    id: 'wiecej-danych', title: 'Więcej danych rozstrzygnie',
    claim: '„Więcej danych rozstrzygnie, czy mapa szkodzi.”',
    body: `Kusi, bo przy dużych liczbach wynik wydaje się „pewny”. Ale ${fmtInt(N_BIG)} sesji usuwa tylko świat E. Światy A–D dają wtedy tabelę ${fmtInt(BIG_TAB.mapDone)} / ${fmtInt(BIG_TAB.mapN)} kontra ${fmtInt(BIG_TAB.noDone)} / ${fmtInt(BIG_TAB.noN)}, a jej [[wartość p]] wynosi ${pWords(fisherP(BIG_TAB))}. Wartość p odpowiada na jedno pytanie: czy taka różnica byłaby zwyczajna, gdyby cechy były niezależne. Nie mówi, który z pozostałych mechanizmów ją wytworzył.`,
    watch: `Przy świecie B albo C przesuń liczbę sesji z ${fmtInt(N_DAY)} do ${fmtInt(N_BIG)}. Wartość p spada z ${pWords(fisherP(OBSERVED))} do ${pWords(fisherP(BIG_TAB))}, a w obu światach mapa nic nie robi.`,
    demo: moreData,
    fix: { lessonId: '11.3', text: 'Losowy przydział' },
  },
  {
    id: 'rozbij-wszystko', title: 'Rozbić na wszystkie kolumny',
    claim: '„Rozbiję na wszystkie kolumny, jakie mam, i zostanie prawdziwy wpływ.”',
    body: 'Kusi po świecie C, gdzie rozbicie na staż usunęło zależność. Ale w świecie D zależność tworzy filtr zbierania danych, a nie trzecia cecha, więc rozbicie na staż niczego nie zmienia. W świecie B rozbicie na „czy utknął” to rozbicie według samego wyniku: w każdym pasie wszystkie sesje mają ten sam los, więc różnica „z mapą − bez mapy” wynosi w obu pasach zero. Taki podział nic nie mówi o mapie: w świecie A dałby to samo zero, choć tam mapa naprawdę szkodzi. Rozbija się według podejrzanego mechanizmu, a nie według wszystkich dostępnych kolumn.',
    watch: `Włącz „rozbij na staż”: w obu pasach nadal ${pct(mapRate(D.strata[0]))} kontra ${pct(noRate(D.strata[0]))}.`,
    demo: splitDemo,
    fix: { lessonId: '11.5', text: 'Co kontrolować, a czego nie' },
  },
];
