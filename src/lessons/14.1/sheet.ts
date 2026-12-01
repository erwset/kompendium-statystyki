import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { HAND, P, inSeconds, sq } from './model';

const D_PA = P.map((v, j) => Math.abs(v - HAND.A[j]));
const HAND_KEYS = ['A', 'B', 'C'] as const;
/** Prawdziwy wydruk fragmentu PY_LLOYD (numpy, ziarno 0): k, suma kwadratów, sylwetka. */
const LLOYD_OUT: Array<[number, number, number]> = [[2, 949, 0.51], [3, 250, 0.7], [4, 216, 0.61], [5, 186, 0.5], [6, 161, 0.5]];
const LLOYD_NONE = 0.22;

const PY_HAND = `import numpy as np

P = np.array([12, 10, 30])               # gracz P: Arena, teleporty, sesja (min)
srodki = np.array([[25, 4, 35],          # A
                   [5, 18, 40],          # B
                   [3, 3, 8]])           # C
kw = ((srodki - P) ** 2).sum(axis=1)     # kwadraty odległości
print(kw, np.sqrt(kw).round(1))

sek = np.array([1, 1, 60])               # sesja w sekundach
print(np.sqrt((((srodki - P) * sek) ** 2).sum(axis=1)).round(1))`;

const PY_LLOYD = `import numpy as np

rng = np.random.default_rng(0)
typy = [(200, [25, 4, 35], [5, 2, 8]),      # wojownicy
        (150, [5, 18, 40], [3, 4, 10]),     # odkrywcy
        (250, [3, 3, 8], [2, 1.5, 4])]      # zaglądający
X = np.vstack([rng.normal(m, s, (n, 3)) for n, m, s in typy]).round().clip(0)
Z = (X - X.mean(0)) / X.std(0, ddof=1)      # standaryzacja jak w lekcji (przez n − 1)

def k_srednich(Z, k, rng):
    srodki = Z[rng.choice(len(Z), k, replace=False)]           # start: k losowych graczy
    while True:
        d2 = ((Z[:, None, :] - srodki[None]) ** 2).sum(axis=2)
        etykiety = d2.argmin(axis=1)                              # przypisz do najbliższego
        nowe = np.array([Z[etykiety == j].mean(0) if (etykiety == j).any() else srodki[j]
                         for j in range(k)])                      # przesuń do średniej
        if np.allclose(nowe, srodki):
            return etykiety, ((Z - srodki[etykiety]) ** 2).sum()
        srodki = nowe

def sylwetka(Z, etykiety):
    d = np.sqrt(((Z[:, None, :] - Z[None]) ** 2).sum(axis=2))
    s = np.zeros(len(Z))
    for i in range(len(Z)):
        swoi = etykiety == etykiety[i]
        a = d[i, swoi].sum() / (swoi.sum() - 1)
        b = min(d[i, etykiety == c].mean() for c in set(etykiety) if c != etykiety[i])
        s[i] = (b - a) / max(a, b)
    return s.mean()

for k in range(2, 7):
    etykiety, suma = min((k_srednich(Z, k, rng) for _ in range(10)), key=lambda w: w[1])
    print(k, round(suma), round(sylwetka(Z, etykiety), 2))

Z0 = rng.normal(0, 1, Z.shape)              # dane bez struktury: te same średnie i odchylenia
print(round(sylwetka(Z0, min((k_srednich(Z0, 3, rng) for _ in range(10)), key=lambda w: w[1])[0]), 2))`;

const PY_SKLEARN = `import pandas as pd
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

df = pd.read_csv('cechy_graczy.csv')        # kolumny: uzytkownik, arena_min, teleporty, sesja_min
Z = StandardScaler().fit_transform(df[['arena_min', 'teleporty', 'sesja_min']])
for k in range(2, 7):
    km = KMeans(n_clusters=k, n_init=10, random_state=0).fit(Z)
    print(k, round(km.inertia_), round(silhouette_score(Z, km.labels_), 2))
df['segment'] = KMeans(n_clusters=3, n_init=10, random_state=0).fit_predict(Z)`;

const SQL_FEATURES = `CREATE OR REPLACE TABLE \`projekt.stacja.cechy_graczy\` AS
WITH teleporty AS (
  SELECT sesja_id, COUNT(*) AS teleporty
  FROM \`projekt.stacja.zdarzenia\`
  WHERE typ = 'teleport'
  GROUP BY sesja_id
)
SELECT
  s.uzytkownik,
  AVG(IF(s.strefa = 'arena', s.dlugosc_min, 0)) AS arena_min,
  AVG(IFNULL(t.teleporty, 0)) AS teleporty,
  AVG(s.dlugosc_min) AS sesja_min
FROM \`projekt.stacja.sesje\` AS s
LEFT JOIN teleporty AS t USING (sesja_id)
WHERE s.dzien >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY)
GROUP BY s.uzytkownik;`;

const SQL_MODEL = `CREATE OR REPLACE MODEL \`projekt.stacja.segmenty\`
OPTIONS (
  model_type = 'kmeans',
  num_clusters = 3,
  standardize_features = TRUE,
  kmeans_init_method = 'KMEANS++'
) AS
SELECT arena_min, teleporty, sesja_min
FROM \`projekt.stacja.cechy_graczy\`;`;

const SQL_PREDICT = `-- przydział każdego gracza do skupiska
SELECT uzytkownik, centroid_id
FROM ML.PREDICT(MODEL \`projekt.stacja.segmenty\`,
                (SELECT * FROM \`projekt.stacja.cechy_graczy\`));

-- jakość podziału: davies_bouldin_index (mniej = lepiej), mean_squared_distance
SELECT * FROM ML.EVALUATE(MODEL \`projekt.stacja.segmenty\`);`;

export const sheet: Sheet = {
  words: [
    { name: 'odległość', formula: 'pierwiastek z (suma kwadratów różnic cech)', note: `P i A: pierwiastek z (${D_PA.map((x) => `${fmtInt(x)}²`).join(' + ')}) = pierwiastek z ${fmtInt(sq(P, HAND.A))} = ${fmtFixed(Math.sqrt(sq(P, HAND.A)), 1)}.` },
    { name: 'nowy środek', formula: 'średnia cech graczy w skupisku' },
    { name: 'suma kwadratów wewnątrz skupisk', formula: 'suma po graczach (odległość gracza od jego środka)²', note: 'Zawsze spada, gdy dokładamy skupiska — sama nie wybiera k.' },
    { name: 'sylwetka gracza', formula: '(b − a) / większe z (a, b)', note: 'a — średnia odległość do graczy własnego skupiska, b — do graczy najbliższego innego skupiska.' },
    { name: 'wynik z', formula: '(wartość − średnia) / odchylenie', note: 'Standaryzacja z lekcji 1.9; lekcja dzieli przez odchylenie liczone przez (liczba graczy − 1).' },
  ],
  symbols: [
    { tex: 'd(x, y) = \\sqrt{\\sum_j (x_j - y_j)^2}', words: 'odległość dwóch graczy; j = numer cechy' },
    { tex: '\\mu_k = \\frac{1}{n_k}\\sum_{i \\in k} x_i', words: 'środek skupiska k = średnia cech jego graczy (n_k = liczba graczy w skupisku)' },
    { tex: 'W = \\sum_k \\sum_{i \\in k} \\lVert x_i - \\mu_k \\rVert^2', words: 'suma kwadratów wewnątrz skupisk' },
    { tex: 's_i = \\frac{b_i - a_i}{\\max(a_i, b_i)}', words: 'sylwetka gracza numer i' },
  ],
  english: [
    { pl: 'cecha', en: 'feature' },
    { pl: 'odległość euklidesowa', en: 'Euclidean distance' },
    { pl: 'skupisko', en: 'cluster' },
    { pl: 'k-średnich', en: 'k-means (algorytm Lloyda)' },
    { pl: 'suma kwadratów wewnątrz skupisk', en: 'within-cluster sum of squares (inertia)' },
    { pl: 'łokieć', en: 'elbow method' },
    { pl: 'sylwetka', en: 'silhouette' },
    { pl: 'start k-means++', en: 'k-means++' },
  ],
  python: [
    { title: 'Odległości gracza P od środków A, B, C', code: PY_HAND, note: `Wydruk: kwadraty odległości ${HAND_KEYS.map((n) => fmtInt(sq(P, HAND[n]))).join(', ')}, odległości ${HAND_KEYS.map((n) => fmtFixed(Math.sqrt(sq(P, HAND[n])), 1)).join('; ')}; z sesją w sekundach ${HAND_KEYS.map((n) => fmtFixed(Math.sqrt(sq(inSeconds(P), inSeconds(HAND[n]))), 1)).join('; ')} — w sekundach najbliżej jest A. (Python pisze kropkę zamiast przecinka.)` },
    { title: 'k-średnich krok po kroku, sylwetka i dane bez struktury (numpy)', code: PY_LLOYD, note: `Wydruk (k: suma kwadratów, sylwetka) — ${LLOYD_OUT.map(([k, w, s]) => `${k}: ${fmtInt(w)}; ${fmtFixed(s, 2)}`).join(' · ')}; dane bez struktury: sylwetka ${fmtFixed(LLOYD_NONE, 2)}. W lekcji chmura bez struktury daje ok. 0,25, bo cechy obcięte do zera tworzą zagęszczenie przy 0. (Python pisze kropkę zamiast przecinka i obcina końcowe zera.)` },
    { title: 'To samo w scikit-learn', code: PY_SKLEARN, note: 'StandardScaler dzieli przez odchylenie liczone przez liczbę graczy (nie liczba − 1), więc sumy kwadratów różnią się od lekcji o ułamek procenta; podział ten sam.' },
  ],
  sql: [
    { title: 'Cechy na gracza z ostatnich 30 dni', code: SQL_FEATURES, note: 'Liczba teleportów z tabeli zdarzeń; sesja bez teleportu liczy się jako 0.' },
    { title: 'k-średnich w BigQuery ML', code: SQL_MODEL, note: 'standardize_features = TRUE robi standaryzację za nas.' },
    { title: 'Przydział i ocena modelu', code: SQL_PREDICT },
  ],
  links: [
    { label: 'Standaryzacja i wynik z', lessonId: '1.9' },
    { label: 'Środek ciężkości chmury', lessonId: '1.15' },
    { label: 'Mieszanki', lessonId: '3.17' },
    { label: 'Redukcja wymiaru: składowe główne (PCA)', lessonId: '14.2' },
    { label: 'Czy segmenty są prawdziwe', lessonId: '14.3' },
  ],
};
