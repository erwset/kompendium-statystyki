/**
 * Lekcja 3.6 — ściąga: wzory słowne, symbole, terminy PL–EN, Python i SQL (BigQuery), odnośniki. Bez C#.
 *
 * Python uruchomiono w tej postaci (numpy 2); wyniki losowania (ziarno 7) zapisane po uruchomieniu w PY_RUN —
 * nie da się ich policzyć w TypeScripcie. Granice Areny, liczby i bok woksela wstawiane ze stałych lekcji.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany: tabela `projekt.stacja.zdarzenia` (kolumny jak w karcie:
 * `sesja_id`, `czas`, `typ`, `x`, `y`, `z` w metrach; bez kolumny strefy — Arenę wycinamy jej granicami).
 */
import { fmtCount, fmtFixed, fmtInt, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { ARENA, EXP_EMPTY, GRID, INTENSITY, K_HOT, N0, NVOX, PER_VOX, P_EMPTY, VOLUME, VOX, VOX_VOLUME } from './model';

/** Liczba w kodzie: kropka dziesiętna, bez zbędnych zer. */
const c = (x: number): string => String(Math.round(x * 1e6) / 1e6);
const vec = (v: readonly number[]): string => `[${v.map(c).join(', ')}]`;
/** Wyniki uruchomienia (numpy, ziarno 7). */
const PY_RUN = { seed: 7, n: 63, mean: 1.0, empty: 26, formula: 24.3, max: 4, index: 1.3, share: 0.655, days: 2000 };

const PY_SIM = `import numpy as np

rng = np.random.default_rng(seed=${PY_RUN.seed})
dol = np.array(${vec(ARENA.min)})     # narożnik Areny (m): x, y, z
gora = np.array(${vec(ARENA.max)})     # przeciwny narożnik
V = np.prod(gora - dol)          # objętość: ${fmtInt(VOLUME)} m³
lam = ${N0} / V                     # intensywność: zdarzeń na m³
bok = ${VOX}                          # bok woksela (m)
osie = [(d, g) for d, g in zip(dol, gora)]
siatka = tuple(((gora - dol) // bok).astype(int))   # (${GRID.dims.join(', ')})

n = rng.poisson(lam * V)                             # (1) ile zdarzeń
pts = rng.uniform(dol, gora, size=(n, 3))           # (2) gdzie: każde niezależnie, jednostajnie
counts, _ = np.histogramdd(pts, bins=siatka, range=osie)
srednia = counts.mean()
print(n, counts.size, round(srednia, 3))
print("puste:", int((counts == 0).sum()), "wzór:", round(counts.size * np.exp(-lam * bok**3), 1))
print("najwięcej w wokselu:", int(counts.max()))
print("wskaźnik rozproszenia:", round(counts.var() / srednia, 2))

# jak często sam przypadek daje woksel z co najmniej ${K_HOT} (${N0} zdarzeń, ${PY_RUN.days} dni)
maks = [np.histogramdd(rng.uniform(dol, gora, size=(${N0}, 3)), bins=siatka, range=osie)[0].max()
        for _ in range(${PY_RUN.days})]
print("dni z wokselem >= ${K_HOT}:", round(np.mean(np.array(maks) >= ${K_HOT}), 3))`;

const shift = (col: string, x0: number): string => (x0 === 0 ? col : x0 < 0 ? `(${col} + ${c(-x0)})` : `(${col} - ${c(x0)})`);
const where = `typ = 'kolizja'
    AND czas >= TIMESTAMP '2026-11-02 00:00:00'
    AND czas < TIMESTAMP '2026-11-03 00:00:00'
    AND x BETWEEN ${c(ARENA.min[0])} AND ${c(ARENA.max[0])}
    AND y BETWEEN ${c(ARENA.min[1])} AND ${c(ARENA.max[1])}
    AND z BETWEEN ${c(ARENA.min[2])} AND ${c(ARENA.max[2])}`;

const SQL_VOXELS = `-- liczba kolizji w każdym wokselu ${VOX} × ${VOX} × ${VOX} m; woksele bez kolizji dostają 0
WITH siatka AS (
  SELECT wx, wy, wz
  FROM UNNEST(GENERATE_ARRAY(0, ${GRID.dims[0] - 1})) AS wx
  CROSS JOIN UNNEST(GENERATE_ARRAY(0, ${GRID.dims[1] - 1})) AS wy
  CROSS JOIN UNNEST(GENERATE_ARRAY(0, ${GRID.dims[2] - 1})) AS wz
),
kolizje AS (
  SELECT
    sesja_id,
    LEAST(CAST(FLOOR(${shift('x', ARENA.min[0])} / ${VOX}) AS INT64), ${GRID.dims[0] - 1}) AS wx,
    LEAST(CAST(FLOOR(${shift('y', ARENA.min[1])} / ${VOX}) AS INT64), ${GRID.dims[1] - 1}) AS wy,
    LEAST(CAST(FLOOR(${shift('z', ARENA.min[2])} / ${VOX}) AS INT64), ${GRID.dims[2] - 1}) AS wz
  FROM \`projekt.stacja.zdarzenia\`
  WHERE ${where}
)
SELECT s.wx, s.wy, s.wz, COUNT(k.sesja_id) AS n
FROM siatka AS s
LEFT JOIN kolizje AS k USING (wx, wy, wz)
GROUP BY s.wx, s.wy, s.wz
ORDER BY n DESC;`;

const SQL_STATS = `WITH siatka AS (
  SELECT wx, wy, wz
  FROM UNNEST(GENERATE_ARRAY(0, ${GRID.dims[0] - 1})) AS wx
  CROSS JOIN UNNEST(GENERATE_ARRAY(0, ${GRID.dims[1] - 1})) AS wy
  CROSS JOIN UNNEST(GENERATE_ARRAY(0, ${GRID.dims[2] - 1})) AS wz
),
kolizje AS (
  SELECT
    sesja_id,
    LEAST(CAST(FLOOR(${shift('x', ARENA.min[0])} / ${VOX}) AS INT64), ${GRID.dims[0] - 1}) AS wx,
    LEAST(CAST(FLOOR(${shift('y', ARENA.min[1])} / ${VOX}) AS INT64), ${GRID.dims[1] - 1}) AS wy,
    LEAST(CAST(FLOOR(${shift('z', ARENA.min[2])} / ${VOX}) AS INT64), ${GRID.dims[2] - 1}) AS wz
  FROM \`projekt.stacja.zdarzenia\`
  WHERE ${where}
),
woksele AS (
  SELECT s.wx, s.wy, s.wz, COUNT(k.sesja_id) AS n
  FROM siatka AS s
  LEFT JOIN kolizje AS k USING (wx, wy, wz)
  GROUP BY s.wx, s.wy, s.wz
)
SELECT
  COUNT(*) AS woksele,
  AVG(n) AS srednia_na_woksel,
  COUNTIF(n = 0) AS puste,
  COUNT(*) * EXP(-AVG(n)) AS puste_wzor,
  MAX(n) AS najwiecej,
  VAR_POP(n) / AVG(n) AS wskaznik_rozproszenia
FROM woksele;`;

export const sheet: Sheet = {
  words: [
    { name: 'intensywność', formula: 'liczba zdarzeń / objętość (albo czas)', note: `Arena: ${fmtInt(N0)} / ${fmtInt(VOLUME)} m³ = ${fmtFixed(INTENSITY, 3)} zdarzenia na m³.` },
    { name: 'średnia w komórce', formula: 'intensywność × wielkość komórki', note: `Woksel ${fmtInt(VOX_VOLUME)} m³: ${fmtFixed(INTENSITY, 3)} × ${fmtInt(VOX_VOLUME)} = ${fmtNum(PER_VOX, 2)}.` },
    { name: 'oczekiwane puste komórki', formula: 'liczba komórek × e do potęgi (−średnia w komórce)', note: `${fmtInt(NVOX)} × e^(−${fmtNum(PER_VOX, 2)}) = ${fmtInt(NVOX)} × ${fmtFixed(P_EMPTY, 4)} = ${fmtNum(EXP_EMPTY, 1)}. e do potęgi — przycisk eˣ na kalkulatorze.` },
    { name: 'wskaźnik rozproszenia komórek', formula: 'wariancja liczby zdarzeń w komórce / średnia', note: 'Ok. 1 — czysty przypadek; wyraźnie więcej — skupianie (albo intensywność zależna od miejsca); mniej — regularność.' },
    { name: 'czysty przypadek (przepis)', formula: '(1) ile: liczba z rozkładu Poissona o średniej intensywność × wielkość obszaru; (2) gdzie: każde zdarzenie niezależnie, każde miejsce równie możliwe' },
  ],
  symbols: [
    { tex: 'N(A) \\sim \\mathrm{Pois}(\\lambda |A|)', words: 'N(A) — liczba zdarzeń w obszarze A — ma rozkład Poissona ze średnią lambda razy |A|; lambda to intensywność, |A| to wielkość obszaru (objętość albo długość okna)' },
    { tex: 'A \\cap B = \\varnothing \\Rightarrow N(A) \\perp N(B)', words: 'gdy obszary A i B się nie nakładają, liczby zdarzeń w nich są niezależne (znak ⊥ czytaj „niezależne od”)' },
    { tex: '\\mathbb{E}[\\#\\{\\text{puste}\\}] = m\\, e^{-\\lambda v}', words: 'oczekiwana liczba pustych komórek: m (liczba komórek) razy e do potęgi minus lambda razy v (objętość komórki)' },
  ],
  english: [
    { pl: 'proces Poissona', en: 'Poisson process' },
    { pl: 'intensywność', en: 'intensity' },
    { pl: 'pełna losowość przestrzenna', en: 'complete spatial randomness (CSR)' },
    { pl: 'skupianie', en: 'clustering' },
    { pl: 'regularność', en: 'regularity (inhibition)' },
    { pl: 'woksel', en: 'voxel' },
    { pl: 'zliczenia w komórkach', en: 'quadrat counts' },
  ],
  python: [
    {
      title: 'Czysty przypadek w Arenie, woksele i wskaźnik rozproszenia (numpy)',
      code: PY_SIM,
      note: `Wynik przy ziarnie ${PY_RUN.seed}: ${fmtCount(PY_RUN.n, 'zdarzenie', 'zdarzenia', 'zdarzeń')}, ${fmtCount(NVOX, 'woksel', 'woksele', 'wokseli')}, średnio ${fmtFixed(PY_RUN.mean, 3)}; pustych ${fmtInt(PY_RUN.empty)} (wzór ${fmtNum(PY_RUN.formula, 1)} — lekcja zaokrągla średnią do ${fmtNum(PER_VOX, 2)}, stąd jej ${fmtNum(EXP_EMPTY, 1)}); najwięcej w wokselu ${fmtInt(PY_RUN.max)}; wskaźnik ${fmtFixed(PY_RUN.index, 2)}; dni z wokselem ≥ ${fmtInt(K_HOT)}: ${fmtFixed(PY_RUN.share, 3)}. \`histogramdd\` z \`range\` liczy też puste woksele; \`counts.var()\` dzieli przez liczbę wokseli, jak lekcja.`,
    },
  ],
  sql: [
    {
      title: 'Kolizje w wokselach z pustymi wokselami',
      code: SQL_VOXELS,
      note: `\`FLOOR((x − początek osi) / bok)\` daje numer woksela na osi, \`LEAST\` dokłada zdarzenie leżące dokładnie na tylnej ścianie do ostatniego woksela. Siatka z \`GENERATE_ARRAY\` ma wszystkie ${fmtInt(NVOX)} wokseli, a \`LEFT JOIN\` z \`COUNT(k.sesja_id)\` daje pustym 0. Bez siatki puste woksele znikają z wyniku i średnia na woksel wychodzi za duża. \`zdarzenia\` nie mają kolumny strefy — Arenę wycinamy jej granicami.`,
    },
    {
      title: 'Średnia, puste (dane i wzór), najgęstszy woksel, wskaźnik rozproszenia',
      code: SQL_STATS,
      note: `\`VAR_POP\` dzieli przez liczbę wokseli (jak lekcja). \`puste_wzor\` to liczba komórek × e^(−średnia) — porównaj z \`puste\`. Najgęstszy woksel porównuj z symulacją czystego przypadku, nie ze średnią.`,
    },
  ],
  links: [
    { label: 'Rozkład Poissona: liczba zdarzeń w oknie', lessonId: '3.5' },
    { label: 'Wykładniczy: przerwy między zdarzeniami', lessonId: '3.10' },
    { label: 'Erlanga: czas do k-tego zdarzenia', lessonId: '3.11' },
    { label: 'Jednostajny: położenie przy znanej liczbie zdarzeń', lessonId: '3.8' },
    { label: 'Opis danych przestrzennych: woksele', lessonId: '1.15' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Test zliczeń w komórkach', lessonId: '8.H1' },
    { label: 'Test najbliższego sąsiada', lessonId: '8.H2' },
    { label: 'Mapy gęstości: zdarzenia na czas ekspozycji', lessonId: '12.2' },
    { label: 'Skupiska zdarzeń na jednostkę ekspozycji', lessonId: '12.7' },
    { label: 'Rozmiar woksela i problem zmiennej jednostki', lessonId: '5.18' },
  ],
};
