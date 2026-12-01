/**
 * Lekcja 5.17 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, scipy 1.18); wydruk w `note`.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany; tabela `projekt.stacja.wyniki_sond` (ustalenia spójności,
 * karta autora rozdz. 7) zamiast `probe_results` ze specyfikacji.
 */
import type { Sheet } from '../../engine/types';

const PY_LAYOUTS = `import numpy as np
from scipy.stats import qmc

lo, hi = np.array([-4, 0, -10]), np.array([10, 6, -4])   # pudełko Areny [m]

def czas_klatki(p):                      # pole z lekcji: podstawa + fala + piętro
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    wschod = x >= 3
    fala = np.where(wschod, 5.916, 1.118) * 2 * np.sin(2*np.pi*(x+4)/1.75) * np.sin(2*np.pi*(z+10)/1.5)
    return np.where(wschod, 26, 18) + fala + 1.732 * (2*y/6 - 1)

rng = np.random.default_rng(1)
losowo = qmc.scale(rng.random((50, 3)), lo, hi)
halton = qmc.scale(qmc.Halton(d=3, scramble=True, seed=1).random(50), lo, hi)
drganie = qmc.scale((np.indices((5, 2, 5)).reshape(3, -1).T + rng.random((50, 3))) / [5, 2, 5], lo, hi)
dysk = qmc.PoissonDisk(d=3, radius=2.0, l_bounds=lo, u_bounds=hi, seed=1).random(50)

for nazwa, p in [("losowo", losowo), ("Halton", halton), ("drganie", drganie), ("dysk Poissona", dysk)]:
    print(nazwa, len(p), round(czas_klatki(p).mean(), 2))`;

const PY_STRATA = `import numpy as np

udzial = np.array([0.5, 0.5])        # udział objętości: zachód, wschód
odch = np.array([1.5, 6.0])          # odchylenie pola w połowie [ms] (z poprzedniego przebiegu)
n = 50

przydzial = n * udzial * odch / (udzial * odch).sum()
print(przydzial)                     # [10. 40.]
blad = np.sqrt((udzial**2 * odch**2 / przydzial).sum())
print(round(blad, 3))                # 0.53

srednie_sond = np.array([18.3, 25.6])
print(round((udzial * srednie_sond).sum(), 2))   # 21.95`;

const SQL_ESTIMATE = `-- oszacowanie warstwowe z wyników nocnego przebiegu bota
-- wiersz = jedna sonda: x, y, z, warstwa ('zachod' / 'wschod'), udzial_objetosci, czas_klatki_ms
SELECT SUM(udzial * srednia) AS oszacowanie_ms
FROM (
  SELECT warstwa,
         AVG(czas_klatki_ms) AS srednia,
         ANY_VALUE(udzial_objetosci) AS udzial
  FROM \`projekt.stacja.wyniki_sond\`
  GROUP BY warstwa
);`;

const SQL_SE = `-- błąd standardowy oszacowania warstwowego i przydział optymalny na następny przebieg (50 sond)
WITH warstwy AS (
  SELECT warstwa,
         ANY_VALUE(udzial_objetosci) AS udzial,
         STDDEV_SAMP(czas_klatki_ms) AS odchylenie,
         COUNT(*) AS sond
  FROM \`projekt.stacja.wyniki_sond\`
  GROUP BY warstwa
)
SELECT warstwa,
       SQRT(SUM(POW(udzial, 2) * POW(odchylenie, 2) / sond) OVER ()) AS blad_standardowy_ms,
       50 * udzial * odchylenie / SUM(udzial * odchylenie) OVER () AS przydzial_dokladny
FROM warstwy;`;

export const sheet: Sheet = {
  words: [
    { name: 'błąd standardowy (sondy losowo)', formula: 'odchylenie pola / √liczba sond', note: 'odchylenie pola = odchylenie czasu klatki po całej objętości' },
    { name: 'błąd standardowy² (warstwy)', formula: 'suma po warstwach (udział objętości² × odchylenie² / sond w warstwie)' },
    { name: 'przydział optymalny: sond w warstwie', formula: 'liczba sond × udział × odchylenie / suma (udział × odchylenie)', note: 'więcej sond tam, gdzie warstwa jest duża i pole w niej skacze' },
    { name: 'oszacowanie (warstwy)', formula: 'suma po warstwach (udział objętości × średnia sond w warstwie)', note: 'waga = udział objętości, nie liczba sond' },
    { name: 'przesunięcie', formula: 'średnia oszacowań z wielu przebiegów − prawda', note: 'siatka ma zero rozrzutu, ale może mieć przesunięcie' },
  ],
  symbols: [
    { tex: 'V_h / V', words: 'udział objętości warstwy = objętość warstwy / objętość całej strefy' },
    { tex: 'W_h', words: 'udział warstwy (tu: udział objętości), jak w lekcji 5.7' },
    { tex: 'S_h', words: 'odchylenie pola w warstwie' },
    { tex: 'n_h', words: 'liczba sond w warstwie' },
  ],
  english: [
    { pl: 'siatka regularna', en: 'regular grid' },
    { pl: 'warstwowo z drganiem', en: 'jittered (stratified) sampling' },
    { pl: 'dysk Poissona', en: 'Poisson disk sampling' },
    { pl: 'ciąg Haltona / quasi-losowy', en: 'Halton / quasi-random sequence' },
    { pl: 'próbkowanie po objętości / powierzchni / wzdłuż trajektorii', en: 'volume / surface / trajectory sampling' },
    { pl: 'przydział optymalny', en: 'optimal (Neyman) allocation' },
  ],
  python: [
    { title: 'Cztery rozmieszczenia 50 sond w Arenie', code: PY_LAYOUTS, note: 'Wydruk: `losowo 50 21.49`, `Halton 50 21.92`, `drganie 50 23.26`, `dysk Poissona 46 21.33`. Dysk Poissona zwraca tyle punktów, ile się zmieściło (tu 46 z 50). Jeden przebieg każdego sposobu — rozrzut widać dopiero w powtórzeniach.' },
    { title: 'Przydział optymalny i oszacowanie z dwóch połów', code: PY_STRATA, note: 'Wydruk: `[10. 40.]`, `0.53`, `21.95`.' },
  ],
  sql: [
    { title: 'Oszacowanie warstwowe z wyników sond', code: SQL_ESTIMATE },
    { title: 'Błąd standardowy i przydział na następny przebieg', code: SQL_SE, note: 'STDDEV_SAMP liczy odchylenie przez (liczba sond − 1), bo szacujemy pole z próby.' },
  ],
  links: [
    { label: 'Punkt jednostajnie losowy', lessonId: '2.12' },
    { label: 'Ciągi o niskiej rozbieżności i szum niebieski', lessonId: '4.18' },
    { label: 'Próbkowanie systematyczne', lessonId: '5.4' },
    { label: 'Warstwy i przydział optymalny', lessonId: '5.7' },
    { label: 'Wagi przy nierównych szansach', lessonId: '5.9' },
    { label: 'Aliasing', lessonId: '5.13' },
    { label: 'Średnia ważona czasem', lessonId: '5.15' },
    { label: 'Komórki mapy i woksele', lessonId: '5.18' },
    { label: 'Monte Carlo', lessonId: '5.24' },
    { label: 'Mapy z normalizacją po czasie obecności', lessonId: '12.2' },
  ],
};
