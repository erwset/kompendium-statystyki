/** Ściąga 9.7: wzory słowne, symbole, PL–EN, Python (numpy, pandas) i SQL (BigQuery). Bez C#. */
import type { Sheet } from '../../engine/types';

const WEEKS_SQL =
  'WITH t AS (\n  SELECT\n    sektor,  -- wycinek strefy (kolumna spoza ustalonego schematu; zakładamy, że jest w tabeli)\n' +
  "    AVG(IF(dzien BETWEEN DATE '2026-11-02' AND DATE '2026-11-08', sredni_czas_klatki_ms, NULL)) AS t1,\n" +
  "    AVG(IF(dzien BETWEEN DATE '2026-11-09' AND DATE '2026-11-15', sredni_czas_klatki_ms, NULL)) AS t2\n" +
  '  FROM `projekt.stacja.sesje`\n  GROUP BY sektor\n)';

export const sheet: Sheet = {
  words: [
    { name: 'pomiar tygodnia', formula: 'prawdziwy poziom + szum tygodnia' },
    { name: 'rzetelność', formula: 'rozrzut prawdziwy² / (rozrzut prawdziwy² + szum²)', note: 'Na kwadratach odchyleń; od 0 (sam szum) do 1 (bez szumu).' },
    { name: 'oczekiwany następny pomiar', formula: 'średnia + rzetelność × (pomiar − średnia)', note: 'Na przykład 20 + 0,5 × (26 − 20) = 23 ms.' },
    { name: 'oczekiwana „poprawa” wybranych', formula: '−(1 − rzetelność) × (średnia wybranych − średnia)', note: 'Przy zerowym efekcie naprawy; dla wybranych najlepszych wychodzi „pogorszenie” tej samej wielkości.' },
    { name: 'rzetelność dla dwóch pomiarów', formula: 'korelacja między nimi', note: 'Gdy oba pomiary mają ten sam rozrzut, tyle samo wynosi nachylenie prostej regresji drugiego na pierwszy.' },
    { name: 'efekt naprawy (uczciwy sprawdzian)', formula: 'zmiana wylosowanych do naprawy − zmiana wybranych bez naprawy' },
  ],
  symbols: [
    { tex: 'E[Y_2 \\mid Y_1] = \\mu + \\rho\\,(Y_1 - \\mu)', words: 'oczekiwany drugi pomiar przy znanym pierwszym = średnia + ρ × (pierwszy pomiar − średnia); ρ (ro) to rzetelność, czyli korelacja pomiarów, μ (mi) to średnia' },
    { tex: '\\rho = \\frac{\\sigma_{\\text{poziom}}^2}{\\sigma_{\\text{poziom}}^2 + \\sigma_{\\text{szum}}^2}', words: 'rzetelność = rozrzut prawdziwych poziomów² / (rozrzut prawdziwych poziomów² + rozrzut szumu²); σ (sigma) to odchylenie standardowe' },
  ],
  english: [
    { pl: 'regresja do średniej', en: 'regression to the mean' },
    { pl: 'rzetelność pomiaru', en: 'reliability (test–retest)' },
    { pl: 'prawdziwy poziom', en: 'true score' },
    { pl: 'wybór według pomiaru', en: 'selection on the outcome' },
    { pl: 'ściąganie do średniej', en: 'shrinkage' },
  ],
  python: [
    {
      title: 'Rzetelność, najgorsze 10 i oczekiwany tydzień 2 (numpy, pandas)',
      code: 'import numpy as np\nimport pandas as pd\n\nrng = np.random.default_rng(7)\npoziom = 20 + 2 * rng.normal(size=60)          # prawdziwy poziom sektora\n' +
        'df = pd.DataFrame({\n    "tydz1": poziom + 2 * rng.normal(size=60),  # pomiar = poziom + szum\n    "tydz2": poziom + 2 * rng.normal(size=60),  # nowy szum, nikt nic nie zmienia\n})\n' +
        't1, t2 = df.tydz1, df.tydz2\nrel = np.corrcoef(t1, t2)[0, 1]                 # rzetelność = korelacja tygodni\nnajgorsze = df.nlargest(10, "tydz1")\n' +
        'oczekiwane = t1.mean() + rel * (najgorsze.tydz1 - t1.mean())\nprint(round(rel, 2))\nprint(round(najgorsze.tydz1.mean(), 2), round(najgorsze.tydz2.mean(), 2), round(oczekiwane.mean(), 2))',
      note: 'Wydruk: `0.55`, potem `23.31 21.72 21.54`. Najgorsze 10 „poprawiło się” o 1,59 ms, choć nikt niczego nie zmienił, a wzór z rzetelnością przewidział spadek do 21,54 ms. Na prawdziwych danych zamiast symulacji wystarczy wczytać kolumny `tydz1` i `tydz2`.',
    },
    {
      title: 'Losowa połowa najgorszych: 4 000 symulacji sprawdzianu',
      code: 'import numpy as np\n\nrng = np.random.default_rng(11)\nroznice = []\nfor _ in range(4000):\n    poziom = 20 + 2 * rng.normal(size=60)\n' +
        '    t1 = poziom + 2 * rng.normal(size=60)\n    t2 = poziom + 2 * rng.normal(size=60)\n    najgorsze = np.argsort(-t1)[:10]\n' +
        '    naprawione = rng.permutation(najgorsze)[:5]   # losowa połowa\n    t2[naprawione] += -1.0                        # prawdziwy efekt naprawy\n' +
        '    reszta = np.setdiff1d(najgorsze, naprawione)\n    zmiana = t2 - t1\n    roznice.append(zmiana[naprawione].mean() - zmiana[reszta].mean())\n' +
        'print(round(np.mean(roznice), 2), round(np.std(roznice), 2))',
      note: 'Wydruk: `-1.0 1.62`. Sprawdzian trafia średnio w prawdziwy efekt −1 ms, ale pojedynczy wynik przy 5 + 5 sektorach rozrzuca się o ok. 1,6 ms.',
    },
  ],
  sql: [
    {
      title: 'Najgorsze 10 w dwóch tygodniach',
      code: `${WEEKS_SQL},\nr AS (SELECT *, RANK() OVER (ORDER BY t1 DESC) AS ranga FROM t)\nSELECT\n  COUNT(*) AS sektory,\n  AVG(t1) AS tydzien_1,\n  AVG(t2) AS tydzien_2,\n  AVG(t2) - AVG(t1) AS pozorna_poprawa\nFROM r\nWHERE ranga <= 10;`,
      note: 'Średnia z sesji sektora w każdym tygodniu (sesje dłuższe i krótsze ważą tyle samo). Przy remisach `RANK` może dać więcej niż 10 sektorów, stąd `COUNT(*)`.',
    },
    {
      title: 'Rzetelność i oczekiwany tydzień 2 każdego sektora',
      code: `${WEEKS_SQL},\ns AS (SELECT AVG(t1) AS srednia, CORR(t1, t2) AS rzetelnosc FROM t)\nSELECT\n  t.sektor,\n  t.t1,\n  s.srednia + s.rzetelnosc * (t.t1 - s.srednia) AS oczekiwany_t2,\n  t.t2\nFROM t CROSS JOIN s\nORDER BY t.t1 DESC\nLIMIT 10;`,
      note: '`CORR` pomija sektory bez sesji w jednym z tygodni. Rzetelność z jednej pary tygodni sama jest zaszumiona: przy 60 sektorach wychodzi zwykle od ok. 0,3 do 0,65 przy prawdziwej 0,5.',
    },
  ],
  links: [
    { label: 'Dwie zmienne: rozrzut, kowariancja, korelacja', lessonId: '1.10' },
    { label: 'Prawo wielkich liczb i jego granice', lessonId: '2.14' },
    { label: 'Regresja liniowa (pułapka 1)', lessonId: '9.1' },
    { label: 'Dlaczego losowanie działa', lessonId: '11.3' },
    { label: 'Lista zagrożeń porównania przed/po', lessonId: '11.4' },
    { label: 'Różnica w różnicach', lessonId: '11.8' },
    { label: 'Pary i korekta pomiarem sprzed zmiany', lessonId: '11.13' },
    { label: 'Jak wdrażać, żeby dało się wnioskować', lessonId: '11.15' },
    { label: 'Ranking małych grup i ściąganie do średniej', lessonId: '14.9' },
  ],
};
