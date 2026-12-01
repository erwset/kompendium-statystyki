import type { Sheet } from '../../engine/types';

export const sheet: Sheet = {
  words: [
    { name: 'oszacowanie Monte Carlo', formula: 'średnia z wyników losowań', note: 'Dla objętości: objętość całości × odsetek trafień.' },
    { name: 'błąd standardowy', formula: 'odchylenie wyniku jednego losowania / √liczba losowań', note: 'Dokładność to dwa błędy standardowe.' },
    { name: 'liczba punktów do dokładności', formula: '4 × wariancja jednego punktu × (objętość całości / dokładność)²', note: 'Dwa razy dokładniej kosztuje cztery razy więcej punktów.' },
    { name: 'ile razy mniej losowań', formula: 'wariancja przy losowaniu jednostajnym / wariancja przy danym sposobie' },
    { name: 'waga przy losowaniu ważonym', formula: 'gęstość docelowa / gęstość losowania', note: 'To „1 / szansa” z lekcji 5.9.' },
    { name: 'para przeciwstawna', formula: 'losowa liczba u razem z liczbą 1 − u' },
  ],
  symbols: [
    { tex: '\\hat I = \\frac{1}{n}\\sum_{i=1}^{n} f(X_i)', words: 'oszacowanie = średnia z wyników f po n wylosowanych punktach X' },
    { tex: 'SE = \\sigma_f / \\sqrt{n}', words: 'błąd standardowy = odchylenie wyniku jednego losowania / pierwiastek z liczby losowań' },
    { tex: '\\hat I = \\frac{1}{n}\\sum_{i=1}^{n} f(X_i)\\,\\frac{p(X_i)}{q(X_i)}', words: 'losowanie ważone: p to gęstość docelowa (jak naprawdę rozłożone), q to gęstość losowania (jak losujemy), iloraz p / q to waga' },
  ],
  english: [
    { pl: 'metoda Monte Carlo', en: 'Monte Carlo method' },
    { pl: 'zmniejszanie rozrzutu', en: 'variance reduction' },
    { pl: 'warstwowanie', en: 'stratified sampling' },
    { pl: 'pary przeciwstawne', en: 'antithetic variates' },
    { pl: 'losowanie ważone', en: 'importance sampling' },
  ],
  python: [
    {
      title: 'Objętość kuli efektu w Arenie losowaniem jednostajnym',
      code: `import numpy as np

rng = np.random.default_rng(24)
n = 1000
lo = np.array([-4, 0, -10])    # narożniki Areny, m
hi = np.array([10, 6, -4])
srodek = np.array([7, 1.5, -7])
r = 3

punkty = rng.uniform(lo, hi, size=(n, 3))
w_kuli = ((punkty - srodek) ** 2).sum(axis=1) <= r * r
V = np.prod(hi - lo)           # 504 m³
odsetek = w_kuli.mean()
print(round(V * odsetek, 2))
print(round(V * np.sqrt(odsetek * (1 - odsetek) / n), 2))`,
      note: 'Wydruk przy tym ziarnie: `97.78` i `6.3`, czyli 97,78 m³ i błąd standardowy 6,3 m³ (prawdziwa objętość: 95,43 m³).',
    },
    {
      title: 'Pary przeciwstawne: średni czas przejścia Tunelu',
      code: `import numpy as np

rng = np.random.default_rng(24)
u = rng.random(500)            # 500 liczb, każda użyta dwa razy
czas = np.r_[6 / (1 + 0.8 * u), 6 / (1 + 0.8 * (1 - u))]
print(round(czas.mean(), 3))
print(round(6 * np.log(1.8) / 0.8, 3))   # prawda`,
      note: 'Wydruk przy tym ziarnie: `4.399` i `4.408`, czyli 4,399 s; prawda: 4,408 s. Zwykłe losowanie 1 000 czasów myli się typowo o 0,024 s, pary około pięć razy mniej.',
    },
    {
      title: 'Warstwy z drganiem: 63 komórki po 16 punktów',
      code: `import numpy as np

rng = np.random.default_rng(24)
lo = np.array([-4, 0, -10])
srodek = np.array([7, 1.5, -7])
komorki = np.indices((7, 3, 3)).reshape(3, -1).T   # 63 komórki 2 × 2 × 2 m
idx = np.repeat(komorki, 16, axis=0)                # 16 punktów w każdej
punkty = lo + 2 * (idx + rng.random(idx.shape))     # losowe miejsce w komórce
w_kuli = ((punkty - srodek) ** 2).sum(axis=1) <= 9
print(len(punkty), round(504 * w_kuli.mean(), 2))`,
      note: 'Wydruk przy tym ziarnie: `1008 97.5`, czyli 1 008 punktów i 97,5 m³. Każda komórka ma tyle samo punktów, więc udział trafień można liczyć ze wszystkich.',
    },
    {
      title: 'Losowanie ważone: mała strefa testowa 1 m³',
      code: `import numpy as np

rng = np.random.default_rng(24)
n = 1000
lo, hi = np.array([-4, 0, -10]), np.array([10, 6, -4])
sz_lo, sz_hi = np.array([-1.5, 0, -8.5]), np.array([1.5, 3, -5.5])        # sześcian 3 × 3 × 3 m
strefa_lo, strefa_hi = np.array([-0.5, 1, -7.5]), np.array([0.5, 2, -6.5])  # strefa 1 m³

w_szescianie = rng.random(n) < 0.5          # połowa punktów w sześcianie
punkty = np.where(w_szescianie[:, None],
                  rng.uniform(sz_lo, sz_hi, size=(n, 3)),
                  rng.uniform(lo, hi, size=(n, 3)))
w_sz = np.all((punkty >= sz_lo) & (punkty <= sz_hi), axis=1)
gestosc = np.where(w_sz, 0.5 + 0.5 * 504 / 27, 0.5)   # względem jednostajnej
w_strefie = np.all((punkty >= strefa_lo) & (punkty <= strefa_hi), axis=1)
print(round(504 * np.mean(w_strefie / gestosc), 2))`,
      note: 'Wydruk przy tym ziarnie: `0.77`, czyli 0,77 m³ (prawda: 1 m³; rozrzut jednego takiego wyniku to ok. 0,22 m³, przy losowaniu jednostajnym ok. 0,71 m³).',
    },
  ],
  sql: [
    {
      title: 'Monte Carlo w BigQuery: objętość kuli i błąd standardowy',
      code: `SELECT
  504 * AVG(trafienie) AS objetosc_m3,
  504 * STDDEV_SAMP(trafienie) / SQRT(COUNT(*)) AS blad_standardowy_m3
FROM (
  SELECT IF(POW(x - 7, 2) + POW(y - 1.5, 2) + POW(z + 7, 2) <= 9, 1, 0) AS trafienie
  FROM (
    SELECT -4 + 14 * RAND() AS x, 6 * RAND() AS y, -10 + 6 * RAND() AS z
    FROM UNNEST(GENERATE_ARRAY(1, 100000)) AS i
  )
);`,
      note: '`RAND()` nie ma ziarna, więc wynik jest za każdym razem inny (około 95 m³ z błędem standardowym ok. 0,6 m³). Do powtarzalnych symulacji użyj Pythona.',
    },
    {
      title: 'Pary przeciwstawne w BigQuery: średni czas przejścia Tunelu',
      code: `SELECT AVG((6 / (1 + 0.8 * u) + 6 / (1 + 0.8 * (1 - u))) / 2) AS sredni_czas_s
FROM (
  SELECT RAND() AS u
  FROM UNNEST(GENERATE_ARRAY(1, 500)) AS i
);`,
      note: 'Każda liczba u działa dwa razy: jako u i jako 1 − u. Wynik jest bliski 4,41 s i różny przy każdym uruchomieniu.',
    },
  ],
  links: [
    { label: 'Prawdopodobieństwo geometryczne', lessonId: '2.12' },
    { label: 'Z jednostajnego na dowolny rozkład', lessonId: '4.16' },
    { label: 'Losowe punkty i kierunki w 3D', lessonId: '4.17' },
    { label: 'Ciągi o niskiej rozbieżności i szum niebieski', lessonId: '4.18' },
    { label: 'Błąd losowy i obciążenie', lessonId: '5.2' },
    { label: 'Próbkowanie warstwowe', lessonId: '5.7' },
    { label: 'Nierówne szanse i wagi', lessonId: '5.9' },
    { label: 'Próbkowanie rzadkich zdarzeń', lessonId: '5.10' },
    { label: 'Próbkowanie w przestrzeni 3D', lessonId: '5.17' },
    { label: 'Ile próbek potrzeba', lessonId: '5.20' },
  ],
};
