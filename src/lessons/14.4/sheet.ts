import type { Sheet } from '../../engine/types';

const PY = `import numpy as np
import pandas as pd

rng = np.random.default_rng(14)
n = 1000
df = pd.DataFrame({'klasa_sprzetu': rng.choice([0, 2], n, p=[0.3, 0.7])})  # 0 słaby, 2 mocny
df['czas_klatki_ms'] = np.where(df['klasa_sprzetu'] == 0, 30, 15) + rng.normal(0, 4, n)
prawda = df['czas_klatki_ms'].mean()

szansa_braku = np.where(df['klasa_sprzetu'] == 0, 0.4, 0.1)        # słaby rzadziej wysyła telemetrię
df.loc[rng.random(n) < szansa_braku, 'czas_klatki_ms'] = np.nan

df['brak'] = df['czas_klatki_ms'].isna()
print(df.groupby('klasa_sprzetu')['brak'].mean().round(2))          # odsetek braków w grupach

pelne = df['czas_klatki_ms'].mean()                                  # pandas pomija NaN
sr = df.groupby('klasa_sprzetu')['czas_klatki_ms'].mean()
udz = df['klasa_sprzetu'].value_counts(normalize=True)
sklad = (sr * udz).sum()                                             # przeliczenie na skład
print(round(prawda, 2), round(pelne, 2), round(sklad, 2))`;

const SQL_GROUPS = `SELECT
  klasa_sprzetu,  -- 0 słaby, 1 średni, 2 mocny
  COUNT(*) AS sesje,
  COUNTIF(sredni_czas_klatki_ms IS NULL) / COUNT(*) AS odsetek_brakow,
  AVG(sredni_czas_klatki_ms) AS srednia_widocznych  -- AVG pomija NULL
FROM \`projekt.stacja.sesje\`
GROUP BY klasa_sprzetu
ORDER BY klasa_sprzetu;`;

const SQL_REWEIGHT = `WITH grupy AS (
  SELECT
    klasa_sprzetu,
    COUNT(*) AS sesje,
    AVG(sredni_czas_klatki_ms) AS srednia_widocznych
  FROM \`projekt.stacja.sesje\`
  GROUP BY klasa_sprzetu
)
SELECT
  SUM(sesje * srednia_widocznych) / SUM(sesje) AS srednia_po_przeliczeniu,
  (SELECT AVG(sredni_czas_klatki_ms) FROM \`projekt.stacja.sesje\`) AS srednia_z_pelnych
FROM grupy;`;

export const sheet: Sheet = {
  words: [
    { name: 'średnia z pełnych wierszy', formula: 'suma widocznych wartości / liczba widocznych wartości' },
    { name: 'średnia po przeliczeniu na skład', formula: 'suma po grupach (udział grupy w całości × średnia widocznych w grupie)', note: 'Naprawia braki zależne od widocznej kolumny, nie naprawia braków zależnych od samej wartości.' },
    { name: 'obciążenie', formula: 'średnia z pełnych wierszy − prawda', note: 'Prawdę znamy tylko w symulacji.' },
    { name: 'odsetek braków w grupie', formula: 'braki w grupie / wszystkie sesje grupy', note: 'Różne odsetki w grupach widocznej kolumny = braki nie są zupełnie losowe.' },
  ],
  symbols: [
    { tex: 'R', words: 'wskaźnik obserwacji: 1 = wartość widoczna, 0 = brak' },
    { tex: 'P(R = 1 \\mid Y, X) = P(R = 1)', words: 'braki zupełnie losowe (MCAR): szansa obserwacji jest taka sama dla każdego wiersza i nie zależy od niczego' },
    { tex: 'P(R = 1 \\mid Y, X) = P(R = 1 \\mid X)', words: 'braki zależne od widocznych danych (MAR): szansa obserwacji zależy tylko od widocznej kolumny X, nie od wartości Y' },
    { tex: 'P(R = 1 \\mid Y, X) \\ne P(R = 1 \\mid X)', words: 'braki zależne od brakującej wartości (MNAR): szansa obserwacji zależy od samej wartości Y' },
  ],
  english: [
    { pl: 'analiza pełnych wierszy', en: 'complete-case analysis (listwise deletion)' },
    { pl: 'braki zupełnie losowe', en: 'missing completely at random (MCAR)' },
    { pl: 'braki zależne od widocznych danych', en: 'missing at random (MAR)' },
    { pl: 'braki zależne od brakującej wartości', en: 'missing not at random (MNAR)' },
    { pl: 'mechanizm braków', en: 'missingness mechanism' },
  ],
  python: [{
    title: 'Odsetek braków w grupach, średnia z pełnych wierszy i po przeliczeniu na skład',
    code: PY,
    note: 'Wydruk: odsetek braków 0,39 (klasa 0) i 0,10 (klasa 2); prawda 19,36, z pełnych wierszy 18,22, po przeliczeniu 19,37.',
  }],
  sql: [
    { title: 'Odsetek braków i średnia widocznych w grupach sprzętu', code: SQL_GROUPS, note: '`AVG()` i `COUNT(kolumna)` po cichu pomijają NULL — to analiza pełnych wierszy.' },
    { title: 'Średnia po przeliczeniu na pełny skład sprzętu', code: SQL_REWEIGHT, note: 'Grupa bez żadnej widocznej wartości ma średnią NULL: wypada z licznika, ale jej sesje zostają w mianowniku, więc wynik wychodzi zaniżony — sprawdź to przed raportem.' },
  ],
  links: [
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Utrata logów przy awarii', lessonId: '5.12' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Jakość danych', lessonId: '12.11' },
    { label: 'Uzupełnianie braków', lessonId: '14.5' },
  ],
};
