/** Lekcja 12.4 — ściąga: wzory słowne, symbole, PL–EN, Python (uruchomiony) i SQL BigQuery. */
import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'różnica w wokselu', formula: 'udział po − udział przed', note: 'w punktach procentowych; cała mapa różnic sumuje się do zera' },
    { name: 'iloraz w wokselu', formula: 'udział po / udział przed', note: 'tylko gdy oba udziały przekraczają próg obecności; przy równych liczbach próbek w grupach to samo co próbki po / próbki przed' },
    { name: 'p woksela bez poprawki', formula: '(tasowania z |różnicą| ≥ zaobserwowanej + 1) / (tasowania + 1)' },
    { name: 'p woksela z poprawką maksimum', formula: '(tasowania, w których największa |różnica| na mapie ≥ |różnica woksela|, + 1) / (tasowania + 1)' },
    { name: 'masa skupiska', formula: 'suma |różnic| sąsiadujących wokseli ponad progiem (ten sam znak, sąsiedzi przez ściankę)' },
    { name: 'p skupiska', formula: '(tasowania z największą masą skupiska ≥ masa skupiska + 1) / (tasowania + 1)' },
    { name: 'przesunięty ruch', formula: 'suma |różnic| wszystkich komórek / 2', note: 'licz na grubych strefach; na drobnych wokselach rośnie z szumem' },
  ],
  symbols: [
    { tex: 'd_v = \\bar{u}_v^{po} - \\bar{u}_v^{przed}', words: 'd: różnica w wokselu v; u z kreską: średni udział woksela w sesjach grupy' },
    { tex: 'r_v = \\bar{u}_v^{po} / \\bar{u}_v^{przed}', words: 'r: iloraz w wokselu v' },
    { tex: 'M = \\sum_{v \\in K} |d_v|', words: 'M: masa skupiska K, czyli suma |różnic| jego wokseli' },
  ],
  english: [
    { pl: 'mapa różnic', en: 'difference map' },
    { pl: 'iloraz map', en: 'ratio map (relative change)' },
    { pl: 'poprawka maksimum', en: 'max-statistic correction' },
    { pl: 'poprawka skupiskowa', en: 'cluster-based permutation correction (TFCE to jej wariant bez progu)' },
    { pl: 'masa skupiska', en: 'cluster mass' },
    { pl: 'próg obecności', en: 'minimum exposure' },
    { pl: 'przesunięty ruch', en: 'total variation distance' },
  ],
  python: [
    {
      title: 'Mapa różnic, tasowania sesji, poprawka maksimum i skupiska 3D',
      code: `import numpy as np
from scipy import ndimage

rng = np.random.default_rng(7)
nz, ny, nx = 12, 12, 28                    # Arena w wokselach 0,5 m: 4 032 woksele
podloga = np.zeros((nz, ny, nx)); podloga[:, 2:4, :] = 1    # dwie warstwy głów nad podłogą
stara = np.zeros_like(podloga); stara[5:9, 3, 23:27] = 1    # przy starej tablicy
nowa = np.zeros_like(podloga); nowa[1:3, 9, 6:10] = 1       # na balkonie, przy nowej

def sesja(srednie, probki=300):            # udziały składników ~ Dirichlet, potem próbki pozycji
    w = rng.dirichlet(20 * np.array(srednie))
    m = sum(wi * s.ravel() / s.sum() for wi, s in zip(w, (podloga, stara, nowa)))
    return rng.multinomial(probki, m / m.sum())

counts = np.array([sesja([0.82, 0.16, 0.02]) for _ in range(40)] + [sesja([0.82, 0.06, 0.12]) for _ in range(40)])
lab = np.r_[np.zeros(40), np.ones(40)].astype(bool)          # False = przed, True = po

U = counts / counts.sum(1, keepdims=True)  # udziały: każda sesja sumuje się do 1
d = U[lab].mean(0) - U[~lab].mean(0)       # mapa różnic
aktywne = counts.sum(0) > 0                # woksele bez danych nie są testowane

def masy_skupisk(d, prog=0.002):           # próg 0,2 punktu procentowego
    g = d.reshape(nz, ny, nx); out = []
    for znak in (1, -1):
        etyk, k = ndimage.label(znak * g >= prog)            # sąsiedzi przez ściankę, 6 kierunków
        out += [znak * m for m in ndimage.sum(np.abs(g), etyk, np.arange(1, k + 1))]
    return out

P = 199
maks, maks_masy, ile = np.zeros(P), np.zeros(P), np.zeros(d.size)
for i in range(P):
    l = rng.permutation(lab)               # tasujemy CAŁE sesje
    dp = U[l].mean(0) - U[~l].mean(0)
    ile += np.abs(dp) >= np.abs(d)
    maks[i] = np.abs(dp).max()
    maks_masy[i] = max(np.abs(masy_skupisk(dp)), default=0)

p_bez = (ile + 1) / (P + 1)
p_maks = ((maks[:, None] >= np.abs(d)).sum(0) + 1) / (P + 1)
print('wokseli z danymi:', aktywne.sum())
print('p < 0,05 bez poprawki:', (p_bez[aktywne] < 0.05).sum(), '| z poprawką maksimum:', (p_maks[aktywne] < 0.05).sum())
for m in sorted(masy_skupisk(d), key=abs, reverse=True)[:2]:
    print(f'skupisko: masa {100 * m:+.1f} punktu procentowego, p = {((maks_masy >= abs(m)).sum() + 1) / (P + 1):.3f}')`,
      note: 'Wydruk (ziarno 7): 680 wokseli z danymi; 43 z p < 0,05 bez poprawki i 16 z poprawką maksimum; dwa skupiska o masie +11,0 i −10,8 punktu procentowego, oba z p = 0,005. Gotowa funkcja: mne.stats.permutation_cluster_test (biblioteka spoza scipy, opcjonalnie).',
    },
  ],
  sql: [
    {
      title: 'Udziały wokseli w sesjach, mapy przed i po, różnica i iloraz',
      code: `-- udziały wokseli 0,5 m w każdej sesji Areny, mapy przed i po, różnica i iloraz z progiem obecności
WITH woksele AS (
  SELECT
    sesja_id,
    IF(s.build = '1.7', 'po', 'przed') AS okres,
    CAST(FLOOR((p.x + 4) / 0.5) AS INT64) AS ix,
    CAST(FLOOR(p.y / 0.5) AS INT64) AS iy,
    CAST(FLOOR((p.z + 10) / 0.5) AS INT64) AS iz,
    COUNT(*) AS probki
  FROM \`projekt.stacja.probki_pozycji\` AS p
  JOIN \`projekt.stacja.sesje\` AS s USING (sesja_id)
  WHERE p.strefa = 'arena' AND s.build IN ('1.6', '1.7')
  GROUP BY sesja_id, okres, ix, iy, iz
),
udzialy AS (
  SELECT *, probki / SUM(probki) OVER (PARTITION BY sesja_id) AS udzial
  FROM woksele
),
liczby AS (
  SELECT okres, COUNT(DISTINCT sesja_id) AS liczba_sesji
  FROM udzialy
  GROUP BY okres
),
mapy AS (
  SELECT okres, ix, iy, iz, SUM(udzial) / ANY_VALUE(liczba_sesji) AS udzial
  FROM udzialy JOIN liczby USING (okres)
  GROUP BY okres, ix, iy, iz
)
SELECT
  ix, iy, iz,
  IFNULL(po.udzial, 0) - IFNULL(przed.udzial, 0) AS roznica,
  IF(przed.udzial >= 0.0005 AND po.udzial >= 0.0005, po.udzial / przed.udzial, NULL) AS iloraz
FROM (SELECT * FROM mapy WHERE okres = 'przed') AS przed
FULL OUTER JOIN (SELECT * FROM mapy WHERE okres = 'po') AS po USING (ix, iy, iz)
ORDER BY ABS(roznica) DESC;`,
      note: 'Tasowania i skupiska licz w Pythonie na wyeksportowanej macierzy sesje × woksele (kolumna udzial).',
    },
  ],
  links: [
    { label: 'test permutacyjny', lessonId: '7.1' },
    { label: 'wiele porównań', lessonId: '7.8' },
    { label: 'ogród ścieżek', lessonId: '7.9' },
    { label: 'wiele testów na mapie', lessonId: '8.H5' },
    { label: 'porównanie map udziałów', lessonId: '8.H6' },
    { label: 'mapy gęstości', lessonId: '12.2' },
    { label: 'niepewność mapy', lessonId: '12.3' },
    { label: 'skład sesji przed i po', lessonId: '11.11' },
  ],
};
