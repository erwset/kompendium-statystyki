/** Lekcja 12.6 — ściąga (Python i SQL BigQuery). */
import type { Sheet } from '../../engine/types';

const PY_WIZYTY = `import pandas as pd

# próbki pozycji co 1 s: sesja, czas [s], strefa
df = pd.DataFrame({
    'sesja_id': [1] * 9 + [2] * 6,
    'czas':     [0, 1, 2, 3, 4, 5, 6, 7, 8,  0, 1, 2, 3, 4, 5],
    'strefa':   ['hol', 'hol', 'tunel', 'arena', 'arena', 'arena', 'arena', 'tunel', 'hol',
                 'arena', 'arena', 'arena', 'warsztat', 'warsztat', 'warsztat'],
})
koniec = {1: 9, 2: 6}   # koniec sesji [s]

df['nowa'] = df.strefa.ne(df.groupby('sesja_id').strefa.shift())
df['wizyta'] = df.groupby('sesja_id').nowa.cumsum()
v = (df.groupby(['sesja_id', 'wizyta'])
       .agg(strefa=('strefa', 'first'), wejscie=('czas', 'min'))
       .reset_index())
v['wyjscie'] = v.groupby('sesja_id').wejscie.shift(-1)
v['urwana'] = v.wyjscie.isna()
v['wyjscie'] = v.wyjscie.fillna(v.sesja_id.map(koniec))
v['czas_przebywania'] = v.wyjscie - v.wejscie
v['nastepna'] = v.groupby('sesja_id').strefa.shift(-1)
print(v[['sesja_id', 'strefa', 'wejscie', 'wyjscie', 'czas_przebywania', 'urwana']])
print(pd.crosstab(v.strefa, v.nastepna, normalize='index').round(2))

# tabela drugiego rzędu: (poprzednia, obecna) → następna
v['poprzednia'] = v.groupby('sesja_id').strefa.shift(1)
t2 = v[v.strefa == 'tunel']
print(pd.crosstab([t2.poprzednia, t2.strefa], t2.nastepna))`;

const PY_KM = `import numpy as np
from scipy import stats

t = np.array([20, 35, 40, 50, 60, 75, 90, 110, 130, 150])   # czas wizyty w Arenie [s]
e = np.array([1, 1, 0, 1, 1, 0, 1, 0, 1, 0])                # 1 = wyszedł, 0 = urwana

dane = stats.CensoredData(uncensored=t[e == 1], right=t[e == 0])
sf = stats.ecdf(dane).sf                                       # krzywa Kaplana–Meiera
print(np.round(sf.probabilities, 3))
mediana = sf.quantiles[np.argmax(sf.probabilities <= 0.5)]
print('mediana KM:', mediana)
print('urwane jak zakończone:', np.median(t), '| urwane wyrzucone:', np.median(t[e == 1]))`;

const SQL_WIZYTY = `-- wizyty z próbek metodą „luk i wysp”
WITH oznaczone AS (
  SELECT sesja_id, czas, strefa,
    IF(strefa = LAG(strefa) OVER w, 0, 1) AS nowa   -- pierwsza próbka: LAG daje NULL, więc 1
  FROM \`projekt.stacja.probki_pozycji\`
  WINDOW w AS (PARTITION BY sesja_id ORDER BY czas)
),
numerowane AS (
  SELECT *, SUM(nowa) OVER (PARTITION BY sesja_id ORDER BY czas) AS nr_wizyty
  FROM oznaczone
),
wizyty AS (
  SELECT sesja_id, nr_wizyty, ANY_VALUE(strefa) AS strefa, MIN(czas) AS wejscie
  FROM numerowane
  GROUP BY sesja_id, nr_wizyty
),
konce AS (   -- koniec sesji: chwila następnej, już niezapisanej próbki
  SELECT sesja_id, TIMESTAMP_ADD(MAX(czas), INTERVAL 1 SECOND) AS koniec_sesji
  FROM \`projekt.stacja.probki_pozycji\`
  GROUP BY sesja_id
)
SELECT w.sesja_id, w.strefa, w.wejscie,
  IFNULL(LEAD(w.wejscie) OVER s, k.koniec_sesji) AS wyjscie,
  LEAD(w.wejscie) OVER s IS NULL AS urwana,
  LEAD(w.strefa) OVER s AS nastepna,
  TIMESTAMP_DIFF(IFNULL(LEAD(w.wejscie) OVER s, k.koniec_sesji), w.wejscie, SECOND) AS czas_przebywania_s
FROM wizyty AS w
JOIN konce AS k USING (sesja_id)
WINDOW s AS (PARTITION BY w.sesja_id ORDER BY w.wejscie);`;

const SQL_TABELA = `-- tabela przejść (wynik poprzedniego zapytania zapisany jako tabela wizyty)
SELECT strefa, nastepna,
  COUNT(*) AS przejscia,
  ROUND(COUNT(*) / SUM(COUNT(*)) OVER (PARTITION BY strefa), 3) AS odsetek
FROM \`projekt.stacja.wizyty\`
WHERE nastepna IS NOT NULL      -- wizyta urwana końcem sesji nie jest przejściem
GROUP BY strefa, nastepna
ORDER BY strefa, przejscia DESC;

-- dane do krzywej Kaplana–Meiera (liczonej potem w Pythonie)
SELECT czas_przebywania_s, IF(urwana, 0, 1) AS wyszedl
FROM \`projekt.stacja.wizyty\`
WHERE strefa = 'arena';`;

export const sheet: Sheet = {
  words: [
    { name: 'wizyta', formula: 'kolejne próbki w tej samej strefie' },
    { name: 'czas przebywania', formula: 'wyjście − wejście', note: 'Dla wizyty urwanej końcem sesji to tylko dolna granica.' },
    { name: 'odsetek przejść A → B', formula: 'przejścia A → B / wszystkie wyjścia z A', note: 'Koniec sesji nie jest wyjściem: nie wchodzi do mianownika.' },
    { name: 'szansa przetrwania chwili', formula: '1 − wyszli / narażeni' },
    { name: 'odsetek wizyt jeszcze trwających', formula: 'iloczyn szans przetrwania wszystkich dotychczasowych chwil z wyjściem' },
    { name: 'mediana czasu w strefie', formula: 'pierwsza chwila z odsetkiem wizyt jeszcze trwających ≤ 0,5' },
    { name: 'tabela drugiego rzędu', formula: 'przejścia (poprzednia, obecna) → następna / wszystkie wyjścia z pary (poprzednia, obecna)' },
  ],
  symbols: [
    { tex: '\\hat{S}(t) = \\prod_{t_i \\le t} \\left(1 - \\frac{d_i}{n_i}\\right)', words: 'S z daszkiem: odsetek wizyt trwających dłużej niż t; d_i — wyjścia w chwili t_i; n_i — narażeni w tej chwili' },
    { tex: 'P_{AB} = \\frac{n_{AB}}{n_{A\\cdot}}', words: 'szansa przejścia z A do B: przejścia A → B przez wszystkie wyjścia z A; kropka = „suma po wszystkich B”' },
  ],
  english: [
    { pl: 'wizyta', en: 'visit' },
    { pl: 'czas przebywania', en: 'dwell time' },
    { pl: 'diagram przepływów', en: 'flow (Sankey) diagram' },
    { pl: 'tabela przejść', en: 'transition matrix' },
    { pl: 'tabela przejść drugiego rzędu', en: 'second-order transition table' },
    { pl: 'cenzurowanie', en: 'censoring' },
    { pl: 'narażeni', en: 'risk set' },
  ],
  python: [
    { title: 'Wizyty z próbek, tabela przejść i tabela drugiego rzędu', code: PY_WIZYTY,
      note: 'Wydruk: 7 wizyt (dwie urwane: ostatnia w każdej sesji, 1 s w Holu i 3 s w Warsztacie); z Tunelu 0,5 do Areny i 0,5 do Holu, ale drugi rząd: z Holu przez Tunel → Arena, z Areny przez Tunel → Hol.' },
    { title: 'Mediana czasu w strefie krzywą Kaplana–Meiera', code: PY_KM,
      note: 'Wydruk (Python drukuje kropkę dziesiętną): [0,9 0,8 0,8 0,686 0,571 0,571 0,429 0,429 0,214 0,214] — w chwilach urwań krzywa stoi; mediana KM: 90,0; urwane jak zakończone: 67,5 | urwane wyrzucone: 55,0. Zamiast scipy można użyć lifelines.KaplanMeierFitter (biblioteka dodatkowa).' },
  ],
  sql: [
    { title: 'Wizyty z próbek pozycji (BigQuery)', code: SQL_WIZYTY, note: 'Ostatnia wizyta sesji nie ma następnej: dostaje koniec sesji jako wyjście i znacznik urwana.' },
    { title: 'Tabela przejść i dane do Kaplana–Meiera', code: SQL_TABELA },
  ],
  links: [
    { label: 'Łańcuch Markowa i tabela przejść', lessonId: '2.16' },
    { label: 'Cenzurowanie', lessonId: '5.12' },
    { label: 'Krótkie pobyty a częstość próbkowania', lessonId: '5.14' },
    { label: 'Krzywa Kaplana–Meiera', lessonId: '8.I1' },
    { label: 'Jednostką jest sesja', lessonId: '12.1' },
    { label: 'Retencja i czas do powrotu', lessonId: '12.10' },
  ],
};
