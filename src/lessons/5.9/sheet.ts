/**
 * Lekcja 5.9 — ściąga. Kod Python uruchomiono w tej postaci (numpy 2, pandas 2, ziarno 9); wydruk w `note`.
 * SQL przejrzany pod składnię BigQuery, nieuruchamiany; tabela `projekt.stacja.zdarzenia_proba` z kolumnami
 * `czas`, `typ`, `strefa`, `czas_klatki_ms`, `szansa` (nazwy polskie według ustaleń spójności, nie `events_sampled`).
 */
import type { Sheet } from '../../engine/types';

const PY =
  'import numpy as np\n' +
  'import pandas as pd\n\n' +
  'rng = np.random.default_rng(9)\n' +
  'zwykle = pd.DataFrame({"typ": "zwykle", "czas_klatki_ms": rng.normal(20, 5, 627_000), "szansa": 0.10})\n' +
  'bledy = pd.DataFrame({"typ": "blad", "czas_klatki_ms": rng.normal(45, 10, 3_000), "szansa": 1.0})\n' +
  'stacja = pd.concat([zwykle, bledy], ignore_index=True)\n' +
  'df = stacja[rng.random(len(stacja)) < stacja["szansa"]].copy()  # próba z nierównymi szansami\n\n' +
  'df["w"] = 1 / df["szansa"]\n' +
  'print(len(df), round(df["w"].sum()))  # wierszy, zdarzeń z wag\n' +
  'print(round((df["typ"] == "blad").mean() * 100, 2), round(np.average(df["typ"] == "blad", weights=df["w"]) * 100, 3))\n' +
  'print(round(df["czas_klatki_ms"].mean(), 2), round(np.average(df["czas_klatki_ms"], weights=df["w"]), 2))\n' +
  'print(round(df["w"].sum() ** 2 / (df["w"] ** 2).sum()))  # efektywna liczebność Kisha';

const SQL_DAY =
  '-- wczorajsze zdarzenia odtworzone z próby; szansa = szansa wylosowania wiersza\n' +
  'SELECT\n' +
  '  COUNT(*) AS wierszy,\n' +
  '  SUM(1 / szansa) AS zdarzen,\n' +
  "  SUM(IF(typ = 'blad', 1 / szansa, 0)) / SUM(1 / szansa) AS odsetek_bledow,\n" +
  '  SUM(czas_klatki_ms / szansa) / SUM(1 / szansa) AS sredni_czas_klatki_ms,\n' +
  '  POW(SUM(1 / szansa), 2) / SUM(POW(1 / szansa, 2)) AS efektywna_liczebnosc_kisha\n' +
  'FROM `projekt.stacja.zdarzenia_proba`\n' +
  'WHERE DATE(czas) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY);';

const SQL_ZONES =
  '-- po filtrze i w grupach wagi zostają: SUM(1 / szansa), nie COUNT(*)\n' +
  'SELECT strefa, COUNT(*) AS wierszy, SUM(1 / szansa) AS zdarzen\n' +
  'FROM `projekt.stacja.zdarzenia_proba`\n' +
  'WHERE DATE(czas) = DATE_SUB(CURRENT_DATE(), INTERVAL 1 DAY)\n' +
  'GROUP BY strefa\n' +
  'ORDER BY zdarzen DESC;';

export const sheet: Sheet = {
  words: [
    { name: 'waga', formula: '1 / szansa wylosowania' },
    { name: 'suma dla całości', formula: 'suma po próbie (waga × wartość)', note: 'oszacowanie Horvitza–Thompsona' },
    { name: 'liczba w całości', formula: 'suma wag' },
    { name: 'średnia dla całości', formula: 'suma (waga × wartość) / suma wag', note: 'odsetek to ta sama średnia z wartością 1 (jest) albo 0 (nie ma)' },
    { name: 'efektywna liczebność Kisha', formula: '(suma wag)² / suma kwadratów wag', note: 'dla średnich i odsetków dla całości, gdy wagi nie zależą od mierzonej wielkości' },
  ],
  symbols: [
    { tex: '\\pi_i', words: 'pi z indeksem i: szansa wylosowania wiersza i (to nie liczba 3,14)' },
    { tex: 'w_i = 1 / \\pi_i', words: 'waga wiersza i = 1 / jego szansa wylosowania' },
    { tex: '\\hat{Y}_{HT} = \\sum_i y_i / \\pi_i', words: 'suma Horvitza–Thompsona: każdą wartość z próby dzielimy przez jej szansę i dodajemy' },
    { tex: 'n_{eff} = (\\sum_i w_i)^2 / \\sum_i w_i^2', words: 'efektywna liczebność Kisha: kwadrat sumy wag przez sumę kwadratów wag' },
  ],
  english: [
    { pl: 'szansa wylosowania', en: 'inclusion probability' },
    { pl: 'waga próbkowa', en: 'sampling (design) weight' },
    { pl: 'oszacowanie Horvitza–Thompsona', en: 'Horvitz–Thompson estimator' },
    { pl: 'średnia ważona (Hájka)', en: 'weighted (Hájek) mean' },
    { pl: 'efektywna liczebność Kisha', en: 'Kish effective sample size' },
  ],
  python: [{
    title: 'Wagi, suma, odsetek, średnia i Kish z próby', code: PY,
    note: 'Wydruk w czterech wierszach: 65 454 wiersze i 627 540 zdarzeń z wag; odsetek błędów 4,58% bez wag i 0,478% z wagami; średnia 21,17 ms bez wag i 20,15 ms z wagami; efektywna liczebność Kisha 63 025. Populacja jest tu losowana, więc jej średnia nie wynosi dokładnie 20,12 ms jak w lekcji.',
  }],
  sql: [
    { title: 'Raport dnia z wagami', code: SQL_DAY, note: 'COUNT(*) zostaje tylko jako liczba wierszy tabeli, nie zdarzeń.' },
    { title: 'Zdarzenia w strefach', code: SQL_ZONES },
  ],
  links: [
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Próbkowanie procentowe', lessonId: '5.5' },
    { label: 'Próbkowanie warstwowe', lessonId: '5.7' },
    { label: 'Próbkowanie rzadkich zdarzeń', lessonId: '5.10' },
    { label: 'Próbkowanie adaptacyjne', lessonId: '5.11' },
    { label: 'Skalowanie z próby do całości', lessonId: '5.22' },
  ],
};
