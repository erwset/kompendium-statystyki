/**
 * Lekcja 2.5 — ściąga: wzory słowne, symbole, terminy PL–EN, kod (Python, SQL BigQuery), odnośniki.
 *
 * Kod w Pythonie uruchomiono w tej postaci (przy obecnych stałych tekst kodu jest dokładnie taki).
 * SQL sprawdzony pod składnię BigQuery, bez uruchamiania. Ziarno 5 i daty to dane przykładu.
 */
import { fmtCount, fmtFixed, fmtInt } from '../../engine/format';
import type { Sheet } from '../../engine/types';
import { CHANCES, SESSIONS, SHARES_AFTER, SHARES_NOW, SHEET_PY_SEED, SHEET_PY_RESULT, overall, paths } from './model';
import { f2, f4, pct0, pct2 } from './scene';

/** Liczba w kodzie: kropka dziesiętna, dwa miejsca. */
const c2 = (x: number): string => x.toFixed(2);
const list = (xs: readonly number[]): string => xs.map(c2).join(', ');
const NOW = overall(SHARES_NOW);
const AFTER = overall(SHARES_AFTER);
const SIMPLE = (CHANCES[0] + CHANCES[1] + CHANCES[2]) / 3;

const PY_DATA = `import numpy as np
import pandas as pd

# dane przykładowe: jedna sesja = jeden wiersz (w pracy: zapytanie do tabeli sesji)
rng = np.random.default_rng(seed=${SHEET_PY_SEED})
n = ${SESSIONS}
sprzet = rng.choice(["słaby", "średni", "mocny"], size=n, p=[${list(SHARES_NOW)}])
szansa = pd.Series(sprzet).map({"słaby": ${c2(CHANCES[0])}, "średni": ${c2(CHANCES[1])}, "mocny": ${c2(CHANCES[2])}})
df = pd.DataFrame({"sprzet": sprzet, "awaria": rng.random(n) < szansa})

grupy = df.groupby("sprzet")["awaria"].agg(["mean", "size"])
grupy["udzial"] = grupy["size"] / grupy["size"].sum()
print(grupy.round(3))

ogolny = (grupy["udzial"] * grupy["mean"]).sum()   # suma po grupach: udział × szansa w grupie
print(f"z grup: {ogolny:.4f}   wprost: {df['awaria'].mean():.4f}")`;

const PY_MIX = `import numpy as np

szanse = np.array([${list(CHANCES)}])        # szansa awarii w każdej klasie


def przy_skladzie(sklad, szanse):
    """Ogólny odsetek awarii = suma (udział × szansa), czyli iloczyn skalarny."""
    sklad = np.asarray(sklad)
    assert abs(sklad.sum() - 1) < 1e-9, "udziały muszą dać razem 1"
    return float(np.dot(sklad, szanse))


teraz = przy_skladzie([${list(SHARES_NOW)}], szanse)
po = przy_skladzie([${list(SHARES_AFTER)}], szanse)
print(f"teraz: {teraz:.4f}, po zmianie składu: {po:.4f}, zmiana: {(po - teraz) * 100:+.2f} punktu procentowego")
print(f"średnia prosta (pułapka): {szanse.mean():.4f}")`;

const SQL_TOTAL = `-- ogólny odsetek awarii złożony z grup sprzętu
WITH grupy AS (
  SELECT
    sprzet,
    COUNT(*) AS sesje,
    AVG(CAST(awaria AS INT64)) AS szansa_awarii
  FROM \`projekt.stacja.sesje\`
  WHERE DATE(czas_startu) BETWEEN DATE '2026-11-02' AND DATE '2026-11-08'
  GROUP BY sprzet
),
z_udzialem AS (
  SELECT *, sesje / SUM(sesje) OVER () AS udzial
  FROM grupy
)
SELECT
  SUM(udzial * szansa_awarii) AS szansa_ogolna_z_grup,
  SUM(sesje * szansa_awarii) / SUM(sesje) AS szansa_ogolna_wprost,
  SUM(udzial) AS suma_udzialow
FROM z_udzialem;`;

const SQL_MIX = `-- co by było przy innym składzie: te same szanse w grupach, nowe udziały
WITH szanse AS (
  SELECT sprzet, AVG(CAST(awaria AS INT64)) AS szansa_awarii
  FROM \`projekt.stacja.sesje\`
  WHERE DATE(czas_startu) BETWEEN DATE '2026-11-02' AND DATE '2026-11-08'
  GROUP BY sprzet
),
nowy_sklad AS (
  SELECT *
  FROM UNNEST([
    STRUCT('słaby' AS sprzet, ${c2(SHARES_AFTER[0])} AS udzial),
    STRUCT('średni' AS sprzet, ${c2(SHARES_AFTER[1])} AS udzial),
    STRUCT('mocny' AS sprzet, ${c2(SHARES_AFTER[2])} AS udzial)
  ])
)
SELECT
  SUM(n.udzial * s.szansa_awarii) AS szansa_przy_nowym_skladzie,
  SUM(n.udzial) AS suma_udzialow
FROM nowy_sklad AS n
JOIN szanse AS s USING (sprzet);`;

export const sheet: Sheet = {
  words: [
    {
      name: 'szansa ogólna (prawdopodobieństwo całkowite)',
      formula: 'suma po grupach (udział grupy × szansa w grupie)',
      note: `W lekcji: ${[0, 1, 2].map((k) => `${f2(SHARES_NOW[k])} × ${f2(CHANCES[k])}`).join(' + ')}, czyli ścieżki ${paths(SHARES_NOW, CHANCES).map(f4).join(' + ')} = ${f4(NOW)}.`,
    },
    { name: 'udziały grup', formula: 'sumują się do 1', note: 'Każdy przypadek należy do dokładnie jednej grupy (podział na grupy). Jeśli suma jest mniejsza, jakaś grupa wypadła z rachunku.' },
    {
      name: 'liczba zdarzeń',
      formula: 'suma po grupach (liczebność grupy × szansa w grupie)',
      note: `W lekcji: ${[0, 1, 2].map((k) => `${fmtInt(SESSIONS * SHARES_NOW[k])} × ${f2(CHANCES[k])}`).join(' + ')} = ${fmtCount(Math.round(SESSIONS * NOW), 'awaria', 'awarie', 'awarii')}.`,
    },
    { name: 'rachunek od tyłu', formula: 'szansa w grupie = (szansa ogólna − suma pozostałych ścieżek) / udział grupy' },
    {
      name: 'efekt składu',
      formula: 'nowa szansa ogólna = suma po grupach (NOWY udział × TA SAMA szansa w grupie)',
      note: `Skład ${SHARES_AFTER.map((x) => pct0(x)).join(' / ')} przy tych samych szansach: ${pct2(NOW)} → ${pct2(AFTER)}, choć żadna grupa się nie zmieniła.`,
    },
  ],
  symbols: [
    { tex: 'P(A) = \\sum_i P(A \\mid B_i)\\,P(B_i)', words: 'szansa A = dodaj po wszystkich grupach: szansa A w grupie i razy udział grupy i. Pionową kreskę czytaj „pod warunkiem”, indeks i to numer grupy' },
    { tex: '\\sum_i P(B_i) = 1', words: 'udziały grup razem dają całość: grupy B₁, B₂, B₃ tworzą podział' },
  ],
  english: [
    { pl: 'prawdopodobieństwo całkowite', en: 'law of total probability' },
    { pl: 'podział na grupy', en: 'partition' },
    { pl: 'efekt składu', en: 'composition (mix) effect' },
    { pl: 'średnia ważona', en: 'weighted average (weighted mean)' },
    { pl: 'szansa w grupie (szansa warunkowa)', en: 'conditional probability' },
    { pl: 'udział grupy', en: 'group share (weight)' },
  ],
  python: [
    {
      title: 'Ogólny odsetek złożony z grup (pandas)',
      code: PY_DATA,
      note: `Każda sesja jest losowana osobno, więc liczby różnią się od tych z lekcji: przy ziarnie ${fmtInt(SHEET_PY_SEED)} obie liczby w ostatnim wierszu to ${fmtFixed(SHEET_PY_RESULT, 4)} (w lekcji ${fmtFixed(NOW, 4)}) — to zwykły rozrzut przy ${fmtInt(SESSIONS)} losowanych sesjach. Obie są zawsze identyczne: suma „udział × szansa” po grupach to dokładnie średnia z całej kolumny \`awaria\`.`,
    },
    {
      title: 'Co by było przy innym składzie (numpy)',
      code: PY_MIX,
      note: `Wynik: ${fmtFixed(NOW, 4)} teraz, ${fmtFixed(AFTER, 4)} po zmianie składu, średnia prosta ${fmtFixed(SIMPLE, 4)}. \`assert\` pilnuje, żeby udziały dawały razem 1.`,
    },
  ],
  sql: [
    {
      title: 'Ogólny odsetek awarii z grup sprzętu',
      code: SQL_TOTAL,
      note: 'Założenia: jeden wiersz na sesję, `awaria` typu BOOL, `sprzet` z wartościami słaby / średni / mocny, `czas_startu` typu TIMESTAMP. Dwie pierwsze kolumny wyniku wychodzą równe — to właśnie prawdopodobieństwo całkowite. Dzielenie `/` w BigQuery zwraca liczbę zmiennoprzecinkową także dla liczb całkowitych.',
    },
    {
      title: 'Ten sam tydzień przy innym składzie',
      code: SQL_MIX,
      note: '`UNNEST` z listy struktur to mała tabela wpisana w zapytanie: nowy skład. `suma_udzialow` warto oglądać — jeśli nie wynosi 1, nowy skład jest źle wpisany.',
    },
  ],
  links: [
    { label: 'Prawdopodobieństwo warunkowe i drzewo', lessonId: '2.4' },
    { label: 'Wzór Bayesa: mianownik to prawdopodobieństwo całkowite', lessonId: '2.7' },
    { label: 'Średnia ważona i średnia ze średnich', lessonId: '1.13' },
    { label: 'Paradoks Simpsona', lessonId: '1.14' },
    { label: 'Wyrównywanie składu', lessonId: '11.11' },
    { label: 'Rozkład zmiany metryki', lessonId: '11.12' },
  ],
};
