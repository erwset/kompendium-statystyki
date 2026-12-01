/** Lekcja 5.14 — ściąga. */
import { fmtFixed, fmtNum } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CIRCLE_R, DENSE, SPARSE, WALK, chordRatio } from './model';

export const sheet: Sheet = {
  words: [
    { name: 'długość drogi', formula: 'suma odległości między kolejnymi próbkami' },
    { name: 'odległość między dwiema próbkami', formula: 'pierwiastek z (różnica x do kwadratu + różnica y do kwadratu + różnica z do kwadratu)' },
    { name: 'średnia prędkość', formula: 'długość drogi / czas' },
    { name: 'kąt na okręgu (w radianach)', formula: 'prędkość × odstęp zapisu / promień' },
    { name: 'cięciwa / łuk', formula: 'sin(kąt / 2) / (kąt / 2)', note: `Na okręgu o promieniu ${fmtNum(CIRCLE_R)} m przy ${fmtNum(WALK, 1)} m/s: zapis co ${fmtNum(DENSE)} s zachowuje ${fmtFixed(chordRatio(DENSE), 3)} drogi, co ${fmtNum(SPARSE)} s ${fmtFixed(chordRatio(SPARSE), 3)}.` },
    { name: 'część zachowanej drogi', formula: 'droga z próbek / prawdziwa droga', note: 'Zawsze najwyżej 1: odcinek prosty jest najkrótszą drogą między próbkami.' },
  ],
  symbols: [
    { tex: 'L = \\sum_{i} \\lVert p_{i+1} - p_i \\rVert', words: 'długość drogi L to suma długości odcinków między kolejnymi położeniami p' },
    { tex: '\\lVert a - b \\rVert', words: 'odległość między punktami a i b (długość odcinka)' },
  ],
  english: [
    { pl: 'trajektoria', en: 'trajectory' },
    { pl: 'ścinanie zakrętów', en: 'corner cutting' },
    { pl: 'interpolacja liniowa', en: 'linear interpolation' },
    { pl: 'krzywa Catmulla–Roma', en: 'Catmull–Rom spline' },
    { pl: 'krętość', en: 'tortuosity' },
    { pl: 'odstęp zapisu', en: 'sampling interval' },
  ],
  python: [
    {
      title: 'Długość drogi i przerzedzanie gęstego zapisu',
      code: `import numpy as np

# gracz okrąża filar: promień 3 m, 1,4 m/s, gęsty zapis co 0,05 s przez 60 s
t = np.arange(1201) * 0.05
kat = 1.4 * t / 3
xyz = np.column_stack([3 * np.cos(kat), np.full_like(t, 1.6), 3 * np.sin(kat)])

def dlugosc(p):
    return np.linalg.norm(np.diff(p, axis=0), axis=1).sum()

L = dlugosc(xyz)            # prawie prawdziwa droga (prawda: 1,4 × 60 = 84 m)
co_1s = dlugosc(xyz[::20])  # co 20. zapis = co 1 s
co_4s = dlugosc(xyz[::80])  # co 80. zapis = co 4 s
print(round(L, 2), round(co_1s / L, 3), round(co_4s / L, 3))`,
      note: 'Wynik: `84.0 0.991 0.861` — te same ilorazy co wzór na cięciwę.',
    },
    {
      title: 'Droga w każdej sesji (pandas)',
      code: `import numpy as np
import pandas as pd

df = pd.DataFrame({
    'sesja_id': ['a', 'a', 'a', 'b', 'b'],
    'czas': [0, 1, 2, 0, 1],
    'x': [0.0, 3.0, 3.0, 1.0, 1.0],
    'y': [1.6, 1.6, 1.6, 1.7, 1.7],
    'z': [0.0, 4.0, 8.0, 0.0, 2.0],
})

def droga(g):
    p = g.sort_values('czas')[['x', 'y', 'z']].to_numpy()
    return np.linalg.norm(np.diff(p, axis=0), axis=1).sum()

print(df.groupby('sesja_id').apply(droga, include_groups=False))`,
      note: 'Wydruk: sesja a — `9.0`, sesja b — `2.0` (metry). Przed liczeniem sortuj po czasie.',
    },
  ],
  sql: [
    {
      title: 'Droga w każdej sesji (BigQuery, 3D)',
      code: `-- ST_DISTANCE liczy odległości na kuli ziemskiej, nie w 3D: liczymy ręcznie
WITH odcinki AS (
  SELECT
    sesja_id,
    SQRT(POW(x - LAG(x) OVER w, 2)
       + POW(y - LAG(y) OVER w, 2)
       + POW(z - LAG(z) OVER w, 2)) AS odcinek_m
  FROM \`projekt.stacja.probki_pozycji\`
  WINDOW w AS (PARTITION BY sesja_id ORDER BY czas)
)
SELECT sesja_id, SUM(odcinek_m) AS droga_m
FROM odcinki
GROUP BY sesja_id;`,
      note: 'Pierwsza próbka sesji nie ma poprzedniej: odcinek to NULL, a `SUM` go pomija.',
    },
    {
      title: 'Ta sama droga z co czwartej próbki',
      code: `WITH numerowane AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY sesja_id ORDER BY czas) AS nr
  FROM \`projekt.stacja.probki_pozycji\`
),
rzadkie AS (
  SELECT * FROM numerowane WHERE MOD(nr - 1, 4) = 0
),
odcinki AS (
  SELECT
    sesja_id,
    SQRT(POW(x - LAG(x) OVER w, 2)
       + POW(y - LAG(y) OVER w, 2)
       + POW(z - LAG(z) OVER w, 2)) AS odcinek_m
  FROM rzadkie
  WINDOW w AS (PARTITION BY sesja_id ORDER BY czas)
)
SELECT sesja_id, SUM(odcinek_m) AS droga_co_czwarta_m
FROM odcinki
GROUP BY sesja_id;`,
      note: 'Porównaj z poprzednim zapytaniem na tych samych sesjach: iloraz pokazuje, ile drogi zgubiłby 4 razy rzadszy zapis.',
    },
  ],
  links: [
    { label: 'Opis danych przestrzennych', lessonId: '1.15' },
    { label: 'Na jakim poziomie losować', lessonId: '5.6' },
    { label: 'Próbkowanie grupowe i wielostopniowe', lessonId: '5.8' },
    { label: 'Częstość i aliasing', lessonId: '5.13' },
    { label: 'Co klatkę czy co czas', lessonId: '5.15' },
    { label: 'Próbkowanie okresowe a zdarzeniowe', lessonId: '5.16' },
    { label: 'Miary trajektorii', lessonId: '12.5' },
    { label: 'Przepływy między strefami', lessonId: '12.6' },
  ],
};
