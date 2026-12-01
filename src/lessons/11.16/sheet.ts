import type { Sheet } from '../../engine/types';
import { F_RULE } from './model';

// Dane jak w lekcji: 4 000 graczy, zapaleńcy 30%, 5 na 7 pozostałych zostawia domyślne, efekt cieni −2 min, szum 12 min.
const PY_RATIO = `import numpy as np

rng = np.random.default_rng(11)
n = 4000
nieparzysty = np.arange(n) % 2                       # instrument: 1 = domyślnie wysokie cienie
zapaleniec = rng.random(n) < 0.30                    # ukryta cecha, nie ma jej w logach
zostawia = rng.random(n) < 5 / 7                     # kto nie zmienił domyślnych ustawień
wysokie = (zapaleniec | ((nieparzysty == 1) & zostawia)).astype(float)
czas = 30 + 10 * zapaleniec - 2 * wysokie + rng.normal(0, 12, n)

z1, z0 = nieparzysty == 1, nieparzysty == 0
naiwnie = czas[wysokie == 1].mean() - czas[wysokie == 0].mean()
na_wynik = czas[z1].mean() - czas[z0].mean()         # wpływ instrumentu na wynik
na_ceche = wysokie[z1].mean() - wysokie[z0].mean()   # wpływ instrumentu na cechę
print(f"naiwnie: {naiwnie:+.2f} min")
print(f"wpływ na czas {na_wynik:+.2f} min, wpływ na odsetek {na_ceche:.3f}")
print(f"iloraz: {na_wynik / na_ceche:+.1f} min")`;

const PY_CI = `import numpy as np
from scipy import stats

rng = np.random.default_rng(11)
n = 4000
nieparzysty = np.arange(n) % 2
zapaleniec = rng.random(n) < 0.30
zostawia = rng.random(n) < 5 / 7
wysokie = (zapaleniec | ((nieparzysty == 1) & zostawia)).astype(float)
czas = 30 + 10 * zapaleniec - 2 * wysokie + rng.normal(0, 12, n)

z = nieparzysty - nieparzysty.mean()
efekt = (z * (czas - czas.mean())).sum() / (z * (wysokie - wysokie.mean())).sum()
reszty = czas - (czas.mean() - efekt * wysokie.mean()) - efekt * wysokie
sigma = np.sqrt((reszty**2).sum() / (n - 2))
blad = sigma * np.sqrt((z**2).sum()) / abs((z * (wysokie - wysokie.mean())).sum())
polowa = stats.t.ppf(0.975, n - 2) * blad
print(f"efekt {efekt:.2f} min, przedział od {efekt - polowa:.2f} do {efekt + polowa:.2f}")

pierwszy_etap = stats.linregress(nieparzysty, wysokie)
print(f"F pierwszego etapu: {(pierwszy_etap.slope / pierwszy_etap.stderr) ** 2:.0f}  (reguła: powyżej 10)")`;

const PY_WEAK = `import numpy as np


def iloraz(rng, zostawia_odsetek, n=4000):
    nieparzysty = np.arange(n) % 2
    zapaleniec = rng.random(n) < 0.30
    zostawia = rng.random(n) < zostawia_odsetek
    wysokie = (zapaleniec | ((nieparzysty == 1) & zostawia)).astype(float)
    czas = 30 + 10 * zapaleniec - 2 * wysokie + rng.normal(0, 12, n)
    z1 = nieparzysty == 1
    return (czas[z1].mean() - czas[~z1].mean()) / (wysokie[z1].mean() - wysokie[~z1].mean())


rng = np.random.default_rng(7)
for odsetek in (5 / 7, 0.04):
    wyniki = np.array([iloraz(rng, odsetek) for _ in range(200)])
    q1, q3 = np.percentile(wyniki, [25, 75])
    print(f"zostawia {odsetek:.0%}: środkowa połowa ilorazów od {q1:.1f} do {q3:.1f} min")`;

const SQL_GROUPS = `-- kolumna cienie ('wysokie' / 'niskie') jest założona na potrzeby przykładu; uzytkownik zawiera numer gracza
WITH gracze AS (
  SELECT
    MOD(CAST(uzytkownik AS INT64), 2) AS z,                  -- 1 = nieparzysty identyfikator, domyślnie wysokie cienie
    AVG(CAST(cienie = 'wysokie' AS INT64)) AS wysokie,       -- odsetek sesji gracza z wysokimi cieniami
    AVG(dlugosc_min) AS czas
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
    AND dzien BETWEEN DATE '2026-05-01' AND DATE '2026-05-31'
  GROUP BY uzytkownik                                         -- jednostką jest gracz, nie sesja
)
SELECT
  z,
  COUNT(*) AS gracze,
  AVG(wysokie) AS odsetek_wysokich,
  AVG(czas) AS sredni_czas_min
FROM gracze
GROUP BY z
ORDER BY z;`;

const SQL_RATIO = `WITH gracze AS (
  SELECT
    MOD(CAST(uzytkownik AS INT64), 2) AS z,
    AVG(CAST(cienie = 'wysokie' AS INT64)) AS wysokie,
    AVG(dlugosc_min) AS czas
  FROM \`projekt.stacja.sesje\`
  WHERE strefa = 'arena'
    AND dzien BETWEEN DATE '2026-05-01' AND DATE '2026-05-31'
  GROUP BY uzytkownik
),
grupy AS (
  SELECT z, AVG(wysokie) AS odsetek_wysokich, AVG(czas) AS czas
  FROM gracze
  GROUP BY z
)
SELECT
  SAFE_DIVIDE(
    MAX(IF(z = 1, czas, NULL)) - MAX(IF(z = 0, czas, NULL)),
    MAX(IF(z = 1, odsetek_wysokich, NULL)) - MAX(IF(z = 0, odsetek_wysokich, NULL))
  ) AS iloraz_min
FROM grupy;`;

export const sheet: Sheet = {
  words: [
    { name: 'efekt cechy', formula: '(średni wynik w grupie A − średni wynik w grupie B) / (odsetek z cechą w grupie A − odsetek z cechą w grupie B), gdzie grupy wyznacza instrument', note: 'Iloraz dwóch różnic: wpływ instrumentu na wynik podzielony przez wpływ instrumentu na cechę.' },
    { name: 'wpływ instrumentu na wynik', formula: 'średni wynik w grupie A − średni wynik w grupie B' },
    { name: 'wpływ instrumentu na cechę', formula: 'odsetek z cechą w grupie A − odsetek z cechą w grupie B' },
    { name: 'siła instrumentu (F pierwszego etapu)', formula: '(wpływ instrumentu na cechę / błąd standardowy tego wpływu) do kwadratu; instrument jest dość silny, gdy wychodzi powyżej ' + F_RULE },
    { name: 'trzy warunki instrumentu', formula: '(a) zmienia cechę, (b) działa na wynik tylko przez cechę, (c) jest jak losowy' },
    { name: 'kogo dotyczy wynik', formula: 'graczy, którym instrument zmienił cechę, a nie tych, którzy mają ją zawsze albo nigdy' },
  ],
  symbols: [
    { tex: '\\hat\\beta_{IV} = \\frac{\\bar y_{Z=1} - \\bar y_{Z=0}}{\\bar x_{Z=1} - \\bar x_{Z=0}} = \\frac{\\mathrm{Cov}(Z, Y)}{\\mathrm{Cov}(Z, X)}', words: 'Z to instrument, X cecha, Y wynik: różnica średnich wyniku między grupami wyznaczonymi przez instrument, podzielona przez różnicę średnich cechy; to samo co kowariancja instrumentu z wynikiem podzielona przez kowariancję instrumentu z cechą' },
  ],
  english: [
    { pl: 'zmienna instrumentalna', en: 'instrumental variable (IV)' },
    { pl: 'eksperyment naturalny', en: 'natural experiment' },
    { pl: 'iloraz Walda', en: 'Wald estimator' },
    { pl: 'pierwszy etap', en: 'first stage' },
    { pl: 'słaby instrument', en: 'weak instrument' },
    { pl: 'warunek wyłączności', en: 'exclusion restriction' },
    { pl: 'efekt u przestawionych', en: 'local average treatment effect (LATE, compliers)' },
  ],
  python: [
    { title: 'Iloraz dwóch różnic', code: PY_RATIO, note: 'Wydruk przy ziarnie 11: `naiwnie: +3.87 min`, `wpływ na czas -0.93 min, wpływ na odsetek 0.490` i `iloraz: -1.9 min`. Prawda w tym generatorze to −2 min.' },
    { title: 'Przedział i siła instrumentu', code: PY_CI, note: 'Wydruk przy ziarnie 11: `efekt -1.91 min, przedział od -3.52 do -0.29` i `F pierwszego etapu: 1280  (reguła: powyżej 10)`. Pakiet linearmodels (IV2SLS) liczy to samo jednym poleceniem.' },
    { title: 'Słaby instrument: 200 powtórzeń', code: PY_WEAK, note: 'Wydruk przy ziarnie 7: `zostawia 71%: środkowa połowa ilorazów od -2.5 do -1.4 min` i `zostawia 4%: środkowa połowa ilorazów od -11.0 do 6.8 min`.' },
  ],
  sql: [
    { title: 'Dwie grupy wyznaczone parzystością identyfikatora', code: SQL_GROUPS, note: 'Daje dwa wiersze: odsetek z wysokimi cieniami i średni czas sesji w każdej grupie. Różnice z tych wierszy podstaw do wzoru ilorazu.' },
    { title: 'Iloraz z dwóch wierszy', code: SQL_RATIO, note: 'Przedziału tu nie ma: błąd policz w Pythonie albo w arkuszu na wynikach per gracz.' },
  ],
  links: [
    { label: 'Dwa rodzaje błędów i moc', lessonId: '7.3' },
    { label: 'Dlaczego losowanie działa', lessonId: '11.3' },
    { label: 'Diagramy przyczynowe', lessonId: '11.5' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Sprawdziany wiarygodności', lessonId: '11.14' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
  ],
};
