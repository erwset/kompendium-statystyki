/** Lekcja 12.4 — pułapki: iloraz w kątach, „istotne” woksele bez poprawki, mapa z góry. Pokazy płaskie (ortho). */
import { fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Demo, Trap } from '../../engine/types';
import { cellCoords, cellCenter } from '../../stats/spatial';
import {
  ALPHA, BALCONY, CLUSTER_THR, FLOOR_HEAD, NEW_BOARD, PERMS, PRESENCE, STREAM_DATA, STREAM_NULL, STREAM_NULL_PERM, STREAM_PERM, analyze, bestPresentRatio, countBelow, drawWorld,
  isBalconyCluster, ratioStats, regionOf, type World,
} from './model';
import { CAM_FLAT_SIDE, CAM_FLAT_TOP, REGION_AT, cellInfo, clusterView, diffCube, pText, pView, ratioView, sceneOf, wokseli, type Cube } from './scene';

// 1. iloraz w kątach
const ratioDemo: Demo<{ world: World }> = {
  params: [{ id: 'obecnosc', label: 'Próg obecności', kind: 'slider', default: 0, min: 0, max: 0.2, step: 0.01, format: (v) => `${fmtFixed(v, 2)}%` }],
  init: (env) => ({ world: drawWorld(env.rng(STREAM_DATA)) }),
  view: (d, env) => {
    const a = analyze(d.world, PERMS, env.seed, STREAM_PERM), pres = Number(env.params.obecnosc) / 100;
    return sceneOf({ ...ratioView(a, pres, 'gora'), camera: CAM_FLAT_TOP, ratioLegend: false });
  },
  readouts: (d, env) => {
    const a = analyze(d.world, PERMS, env.seed, STREAM_PERM), pres = Number(env.params.obecnosc) / 100, rs = ratioStats(a, pres), bp = bestPresentRatio(a, pres);
    const shownAbove3 = pres > 0 ? rs.presentAbove3 : rs.above3;
    return [
      { label: 'wokseli z ilorazem ponad 3 (kolorowe)', text: fmtInt(shownAbove3), value: shownAbove3, strong: true },
      { label: 'w tym „∞” (przed = 0)', text: fmtInt(pres > 0 ? 0 : rs.infinite), value: pres > 0 ? 0 : rs.infinite },
      { label: 'najwyższy iloraz powyżej progu', text: bp && pres > 0 ? `${fmtFixed(bp.ratio, 1)} ${REGION_AT[regionOf(a.grid, bp.cell)]}` : 'bez progu: „∞”' },
    ];
  },
  intro: 'Przesuwaj próg obecności: woksele, w których udział przed albo po jest poniżej progu, szarzeją. Patrz, które kolorowe ilorazy zostają.',
};

// 2. „istotne” bez poprawki
const noiseDemo: Demo<{ world: World; nullWorld: World }> = {
  params: [
    { id: 'zero', label: 'Świat bez zmiany', kind: 'toggle', default: false },
    { id: 'mapa', label: 'Mapa', kind: 'choice', default: 'p', options: [{ value: 'p', label: 'p bez poprawki' }, { value: 'pmax', label: 'poprawka maksimum' }, { value: 'skupiska', label: 'poprawka skupiskowa' }] },
  ],
  init: (env) => ({ world: drawWorld(env.rng(STREAM_DATA)), nullWorld: drawWorld(env.rng(STREAM_NULL), { shift: 0 }) }),
  view: (d, env) => {
    const zero = env.params.zero === true, a = zero ? analyze(d.nullWorld, PERMS, env.seed, STREAM_NULL_PERM) : analyze(d.world, PERMS, env.seed, STREAM_PERM);
    const label = zero ? 'Świat bez zmiany' : 'Nasze dane';
    const v = env.params.mapa === 'skupiska' ? clusterView(a, CLUSTER_THR, 'gora', label) : pView(a, env.params.mapa === 'pmax' ? 'max' : 'unc', 'gora', label);
    return sceneOf({ ...v, camera: CAM_FLAT_TOP });
  },
  readouts: (d, env) => {
    const zero = env.params.zero === true, a = zero ? analyze(d.nullWorld, PERMS, env.seed, STREAM_NULL_PERM) : analyze(d.world, PERMS, env.seed, STREAM_PERM);
    const sig = a.clustersAt(CLUSTER_THR).clusters.filter((c) => c.p < ALPHA).length;
    return [
      { label: 'p < 0,05 bez poprawki', text: fmtInt(countBelow(a, a.pUnc)), value: countBelow(a, a.pUnc), strong: true },
      { label: 'p < 0,05 z poprawką maksimum', text: fmtInt(countBelow(a, a.pMax)), value: countBelow(a, a.pMax) },
      { label: 'istotne skupiska', text: fmtInt(sig), value: sig },
    ];
  },
  intro: 'Włącz „Świat bez zmiany” przy mapie „p bez poprawki”, potem przełącz mapę na poprawki.',
};

// 3. mapa z góry
/** Rzut z góry: różnice zsumowane w każdej kolumnie (od podłogi do sufitu), narysowane na podłodze. */
function columnCubes(a: ReturnType<typeof analyze>): Cube[] {
  const [nx, ny] = a.grid.shape, sums = new Map<number, number>();
  for (const c of a.active) {
    const [ix, , iz] = cellCoords(a.grid, c), bottom = ix + nx * ny * iz;
    sums.set(bottom, (sums.get(bottom) ?? 0) + a.diff[c]);
  }
  return [...sums].filter(([, d]) => Math.abs(d) >= 0.001).map(([c, d]) => {
    const [x, , z] = cellCenter(a.grid, c);
    return diffCube(c, d, `kolumna (${fmtFixed(x, 2)}; ${fmtFixed(z, 2)}) m: suma różnic ${fmtFixed(d * 100, 2)} punktu procentowego`);
  });
}
const flatDemo: Demo<{ world: World }> = {
  params: [{ id: 'rzut', label: 'Rzut z góry', kind: 'toggle', default: true }],
  init: (env) => ({ world: drawWorld(env.rng(STREAM_DATA)) }),
  view: (d, env) => {
    const a = analyze(d.world, PERMS, env.seed, STREAM_PERM);
    if (env.params.rzut === true) return sceneOf({ grid: a.grid, widok: 'gora', camera: CAM_FLAT_TOP, cubes: columnCubes(a), caption: 'Rzut z góry: różnice zsumowane w pionie i położone na podłodze.' });
    const cubes = Array.from(a.active).filter((c) => Math.abs(a.diff[c]) >= 0.001).map((c) => diffCube(c, a.diff[c], cellInfo(a, c)));
    return sceneOf({ grid: a.grid, widok: '3d', camera: CAM_FLAT_SIDE, cubes, caption: 'Widok z boku (od południa): wysokość woksela widać wprost.' });
  },
  readouts: (d, env) => {
    const a = analyze(d.world, PERMS, env.seed, STREAM_PERM), cl = a.clustersAt(CLUSTER_THR).clusters.find((c) => isBalconyCluster(a.grid, c));
    if (!cl) return [{ label: 'skupisko przy nowej tablicy', text: 'brak' }];
    const ys = cl.cells.map((c) => cellCenter(a.grid, c)[1]), xs = cl.cells.map((c) => cellCenter(a.grid, c)[0]), zs = cl.cells.map((c) => cellCenter(a.grid, c)[2]);
    const mid = (v: number[]): number => (Math.min(...v) + Math.max(...v)) / 2;
    return [
      { label: 'skupisko przy nowej tablicy', text: `${wokseli(cl.cells.length)}, p = ${pText(cl.p)}` },
      { label: 'środek w rzucie (x; z)', text: `${fmtFixed(mid(xs), 2)}; ${fmtFixed(mid(zs), 2)} m` },
      { label: 'wysokość wokseli (środki)', text: Math.min(...ys) === Math.max(...ys) ? `${fmtFixed(ys[0], 2)} m` : `od ${fmtFixed(Math.min(...ys), 2)} do ${fmtFixed(Math.max(...ys), 2)} m`, strong: true },
    ];
  },
  intro: 'Przełączaj „Rzut z góry”. W rzucie przyrost leży na podłodze przy tylnej ścianie; z boku widać, na jakiej jest wysokości.',
};

export const traps: Trap[] = [
  {
    id: 'iloraz-w-kacie', title: 'Iloraz w kącie',
    claim: '„Iloraz ×8 w kącie — tam wzrost jest największy.”',
    body: `Iloraz wygląda jak miara siły zmiany, ale rośnie tym bardziej, im mniej danych jest w mianowniku. Jedna próbka „przed” i osiem „po” to iloraz 8 — a w czasie gry setne części punktu procentowego; zero „przed” daje „∞”. W świecie bez żadnej zmiany kilkadziesiąt wokseli ma iloraz ponad 3. Iloraz pokazuj tylko tam, gdzie obie mapy przekraczają próg obecności (domyślnie ${fmtFixed(PRESENCE * 100, 2)}% czasu), a resztę opisuj różnicą.`,
    watch: 'Przy progu 0 kolorowych ilorazów jest dużo, a kąty świecą. Przy kolejnych progach znikają po kolei; zostają woksele przy nowej tablicy, gdzie danych jest dużo.',
    demo: ratioDemo,
    fix: { lessonId: '12.2', text: 'próg obecności' },
  },
  {
    id: 'istotne-bez-poprawki', title: 'Istotne woksele bez poprawki',
    claim: '„Bez poprawki kilkadziesiąt wokseli jest istotnych, czyli ruch zmienił się w kilkudziesięciu miejscach.”',
    body: 'Każdy woksel to osobny test, a testów są setki. Przy p < 0,05 każdy z nich może dać fałszywy alarm, więc sam szum daje kilkanaście czy kilkadziesiąt „istotnych” wokseli. Liczbę zmian ocenia się dopiero po poprawce na całą mapę: maksimum albo skupiskowej.',
    watch: 'W świecie bez zmiany mapa „p bez poprawki” nadal jest kolorowa. Z poprawką maksimum i skupiskową — pusta albo prawie pusta.',
    demo: noiseDemo,
    fix: { lessonId: '7.8', text: 'wiele porównań naraz' },
  },
  {
    id: 'mapa-z-gory', title: 'Mapa z góry',
    claim: '„Mapa z góry wystarczy — gracze chodzą po podłodze, wysokość jest zbędna.”',
    body: `W rzucie z góry przyrost na balkonie ląduje w pasie podłogi przy tylnej ścianie. Zespół szuka wtedy przyczyny na podłodze (nowe oświetlenie? zator?), choć zmiana jest ${fmtNum(BALCONY.y[0] - FLOOR_HEAD[0])} m wyżej, przy nowej tablicy. W 3D skupiska łączą się także w pionie, a balkon i podłoga pod nim to osobne miejsca.`,
    watch: `W rzucie przyrost leży przy x ≈ ${fmtNum(NEW_BOARD[0])}, z ≈ ${fmtNum(NEW_BOARD[2])}, jak gdyby na podłodze. Wyłącz rzut: te same woksele wiszą na wysokości balkonu (odczyt „wysokość wokseli”).`,
    demo: flatDemo,
    fix: { lessonId: '1.15', text: 'mapa z góry gubi piętra' },
  },
];
