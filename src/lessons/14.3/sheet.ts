import { fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { DAYS_DEF, DAYS_NEXT, FALLS, HAND_FULL, HAND_SAMPLE, LAMBDA_30, SEG_THRESHOLD, STABLE, agreeing, ariParts, pairCount } from './model';

const P = ariParts(HAND_FULL, HAND_SAMPLE);
const ALL = pairCount(HAND_FULL.length), AGREE = agreeing(HAND_FULL, HAND_SAMPLE);

// Prawdziwe wydruki skryptów (numpy 2.2, ziarno 0); Python pisze kropkę zamiast przecinka.
const PY_RAND = `import numpy as np
from math import comb

pelny = np.array([1, 1, 1, 2, 2, 2])     # skupisko każdego gracza w podziale pełnym
proba = np.array([1, 1, 2, 2, 2, 2])     # to samo w podziale z próby

def pary_razem(grupy):
    return sum(comb(int(m), 2) for m in np.unique(grupy, return_counts=True)[1])

wszystkie = comb(len(pelny), 2)                       # 6 * 5 / 2
razem_w_obu = pary_razem(pelny * 10 + proba)          # pary razem i w pierwszym, i w drugim podziale
w_pierwszym, w_drugim = pary_razem(pelny), pary_razem(proba)
zgodne = wszystkie - w_pierwszym - w_drugim + 2 * razem_w_obu
print(zgodne, wszystkie, round(zgodne / wszystkie, 2))   # indeks Randa

oczekiwane = w_pierwszym * w_drugim / wszystkie
najwiecej = (w_pierwszym + w_drugim) / 2
print(round((razem_w_obu - oczekiwane) / (najwiecej - oczekiwane), 2))   # skorygowany indeks Randa`;

const PY_STABILITY = `import numpy as np

rng = np.random.default_rng(0)
typy = [(200, [25, 4, 35], [5, 2, 8]),      # wojownicy
        (150, [5, 18, 40], [3, 4, 10]),     # odkrywcy
        (250, [3, 3, 8], [2, 1.5, 4])]      # zaglądający
A = np.vstack([rng.normal(m, s, (n, 3)) for n, m, s in typy]).round().clip(0)
B = rng.normal(A.mean(0), A.std(0), A.shape).round().clip(0)   # jedna chmura: te same średnie i odchylenia

def ari(a, b):
    tab = np.zeros((a.max() + 1, b.max() + 1))
    np.add.at(tab, (a, b), 1)
    po2 = lambda x: x * (x - 1) / 2
    razem, w_a, w_b = po2(tab).sum(), po2(tab.sum(1)).sum(), po2(tab.sum(0)).sum()
    oczekiwane = w_a * w_b / po2(len(a))
    return (razem - oczekiwane) / ((w_a + w_b) / 2 - oczekiwane)

def przypisz(Z, srodki):
    return ((Z[:, None] - srodki[None]) ** 2).sum(2).argmin(1)

def k_srednich(Z, k, rng, starty=5):
    najlepszy = None
    for _ in range(starty):
        srodki = Z[rng.choice(len(Z), k, replace=False)]
        while True:
            et = przypisz(Z, srodki)
            nowe = np.array([Z[et == j].mean(0) if (et == j).any() else srodki[j] for j in range(k)])
            if np.allclose(nowe, srodki):
                break
            srodki = nowe
        koszt = ((Z - srodki[przypisz(Z, srodki)]) ** 2).sum()
        if najlepszy is None or koszt < najlepszy[0]:
            najlepszy = (koszt, srodki)
    return najlepszy[1]

def stabilnosc(X, k, rng, proby=30):
    Z = (X - X.mean(0)) / X.std(0, ddof=1)
    pelny = przypisz(Z, k_srednich(Z, k, rng))
    wyniki = []
    for _ in range(proby):
        idx = rng.integers(0, len(Z), len(Z))                  # próba bootstrapowa
        wyniki.append(ari(pelny, przypisz(Z, k_srednich(Z[idx], k, rng))))   # wszyscy gracze do nowych środków
    return np.array(wyniki)

for nazwa, X in [('A', A), ('B', B)]:
    w = stabilnosc(X, 3, rng)
    print(nazwa, round(w.mean(), 2), round(w.min(), 2), round(w.max(), 2))   # średni, najmniejszy, największy`;

const PY_SEGMENT = `import numpy as np

rng = np.random.default_rng(0)
n = 100_000
s1 = rng.poisson(30 / 7, n)      # sesje w dniach 1–30; wszyscy gracze jednakowi
s2 = rng.poisson(30 / 7, n)      # sesje tych samych graczy w dniach 31–60
seg = s1 >= 5                    # segment „zaangażowani” wycięty z wyniku okresu 1
print(round(seg.mean(), 3))                                  # udział segmentu
print(round(s1[seg].mean() / s1[~seg].mean(), 2))            # iloraz w okresie definicji
print(round(s2[seg].mean() / s2[~seg].mean(), 2))            # iloraz w następnym okresie`;

const PY_SKLEARN = `from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_rand_score

# Z: wystandaryzowane cechy graczy (tablica n x liczba cech)
km0 = KMeans(3, n_init=10, random_state=0).fit(Z)
ari = []
for _ in range(30):
    idx = rng.integers(0, len(Z), len(Z))                       # próba bootstrapowa
    km = KMeans(3, n_init=10).fit(Z[idx])
    ari.append(adjusted_rand_score(km0.labels_, km.predict(Z)))  # wszyscy gracze do nowych środków`;

const SQL_SEGMENT = `WITH sesje_z_dniem AS (
  SELECT
    uzytkownik,
    MIN(dzien) OVER (PARTITION BY uzytkownik) AS pierwszy_dzien,
    DATE_DIFF(dzien, MIN(dzien) OVER (PARTITION BY uzytkownik), DAY) + 1 AS dzien_od_startu
  FROM \`projekt.stacja.sesje\`
),
s AS (
  SELECT
    uzytkownik,
    COUNTIF(dzien_od_startu BETWEEN 1 AND ${DAYS_DEF}) AS s1,
    COUNTIF(dzien_od_startu BETWEEN ${DAYS_DEF + 1} AND ${DAYS_NEXT}) AS s2
  FROM sesje_z_dniem
  WHERE pierwszy_dzien <= DATE_SUB(CURRENT_DATE(), INTERVAL ${DAYS_NEXT} DAY)   -- pełne ${DAYS_NEXT} dni obserwacji
  GROUP BY uzytkownik
)
SELECT
  s1 >= ${SEG_THRESHOLD} AS zaangazowani,
  COUNT(*) AS gracze,
  AVG(s1) AS sesje_okres_definicji,
  AVG(s2) AS sesje_okres_pomiaru
FROM s
GROUP BY zaangazowani;`;

export const sheet: Sheet = {
  words: [
    { name: 'wszystkie pary', formula: 'liczba graczy × (liczba graczy − 1) / 2', note: `${fmtInt(HAND_FULL.length)} × ${fmtInt(HAND_FULL.length - 1)} / 2 = ${fmtInt(ALL)}.` },
    { name: 'indeks Randa', formula: 'pary zgodne / wszystkie pary', note: `Para jest zgodna, gdy oba podziały wkładają ją razem albo oba rozdzielają. Przykład: ${fmtInt(AGREE)} / ${fmtInt(ALL)} = ${fmtFixed(AGREE / ALL, 2)}.` },
    {
      name: 'skorygowany indeks Randa', formula: '(pary razem w obu podziałach − oczekiwane) / (największe możliwe − oczekiwane)',
      note: `Oczekiwane = pary razem w pierwszym podziale × pary razem w drugim / wszystkie pary. Największe możliwe = średnia z liczb par razem w każdym z dwóch podziałów. Przykład: (${fmtInt(P.together)} − ${fmtFixed(P.expected, 1)}) / (${fmtFixed(P.most, 1)} − ${fmtFixed(P.expected, 1)}) = ${fmtFixed(P.ari, 2)}.`,
    },
    { name: 'stabilność skupisk', formula: 'średni skorygowany indeks Randa między podziałem pełnym a podziałami z prób bootstrapowych', note: `Orientacyjnie: powyżej ${fmtFixed(STABLE, 2)} stabilny, od ${fmtFixed(FALLS, 2)} do ${fmtFixed(STABLE, 2)} widać jakiś wzór, ale granice płyną, poniżej ${fmtFixed(FALLS, 1)} podział się rozpada.` },
    { name: 'segment wyznaczony po wyniku', formula: 'definicja w okresie 1, pomiar w okresie 2', note: `Segment z okresu 1 mierzymy w okresie 2. Przykład: co najmniej ${fmtInt(SEG_THRESHOLD)} sesji w ${fmtInt(DAYS_DEF)} dniach przy średniej ${fmtFixed(LAMBDA_30, 2)} sesji ma w okresie 1 przewagę, której w okresie 2 nie ma.` },
  ],
  symbols: [
    { tex: '\\mathrm{ARI} = \\frac{RI - E[RI]}{\\max RI - E[RI]}', words: 'skorygowany indeks Randa = (indeks Randa − indeks oczekiwany przy losowym podziale) / (największy możliwy − oczekiwany)' },
    { tex: '\\binom{n}{2} = \\frac{n(n-1)}{2}', words: 'liczba par z n graczy („n po 2”): n × (n − 1) / 2' },
  ],
  english: [
    { pl: 'skorygowany indeks Randa', en: 'adjusted Rand index (ARI)' },
    { pl: 'indeks Randa', en: 'Rand index' },
    { pl: 'stabilność skupisk', en: 'cluster stability' },
    { pl: 'segment wyznaczony po wyniku', en: 'outcome-defined segment (circular segmentation)' },
    { pl: 'podział', en: 'partition' },
    { pl: 'próba bootstrapowa', en: 'bootstrap resample' },
    { pl: 'współczynnik Jaccarda', en: 'Jaccard similarity' },
  ],
  python: [
    { title: 'Indeks Randa i skorygowany indeks Randa ręcznie (numpy)', code: PY_RAND, note: `Wydruk: ${fmtInt(AGREE)} ${fmtInt(ALL)} ${fmtFixed(AGREE / ALL, 2)}, potem ${fmtFixed(P.ari, 2)}. (Python pisze kropkę zamiast przecinka.)` },
    { title: 'Stabilność skupisk: bootstrap i skorygowany indeks (numpy)', code: PY_STABILITY, note: 'Wydruk: A 1,0 1,0 1,0, B 0,56 0,26 0,96 (średnia, najmniejszy, największy). Zestaw A (trzy typy) wraca za każdym razem, zestaw B (jedna chmura) ma średnią w okolicach połowy i duży rozrzut. Liczby w lekcji wychodzą nieco inne, bo lekcja używa innego generatora losowego. (Python pisze kropkę zamiast przecinka.)' },
    { title: 'Segment po wyniku: okres definicji i następny okres (numpy)', code: PY_SEGMENT, note: 'Wydruk: 0,426, 2,19, 1,0 — udział segmentu, iloraz sesji w okresie definicji i w następnym. (Python pisze kropkę zamiast przecinka.)' },
    { title: 'To samo w scikit-learn', code: PY_SKLEARN, note: 'Fragment z scikit-learn: nie uruchamiany w tym środowisku (biblioteki tu nie ma). Daje te same wielkości co wersja z numpy.' },
  ],
  sql: [
    { title: 'Segment z okresu 1 zmierzony w okresie 2', code: SQL_SEGMENT, note: `dzien_od_startu = DATE_DIFF(dzien, pierwszy dzień gracza, DAY) + 1. Filtr na pierwszy dzień zostawia graczy, którzy zaczęli co najmniej ${fmtInt(DAYS_NEXT)} dni temu: tylko dla nich okres pomiaru jest pełny. COUNTIF liczy sesje, bo wiersz tabeli to jedna sesja.` },
  ],
  links: [
    { label: 'Segmentacja: klastrowanie k-średnich', lessonId: '14.1' },
    { label: 'Redukcja wymiaru: składowe główne (PCA)', lessonId: '14.2' },
    { label: 'Bootstrap', lessonId: '6.8' },
    { label: 'Wiele porównań naraz', lessonId: '7.8' },
    { label: 'Ogród rozwidlających się ścieżek', lessonId: '7.9' },
    { label: 'Regresja do średniej', lessonId: '9.7' },
  ],
};
