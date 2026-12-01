import type { Sheet } from '../../engine/types';

const PY_TABLE = `import numpy as np
import pandas as pd

rng = np.random.default_rng(147)
zwykla = np.array([1, .40, .30, .25, .22, .20, .18, .17])
kohorty, gracze, dzis = 20, 2000, 20            # dni startu 1–20 listopada
k, w = np.meshgrid(np.arange(kohorty), np.arange(8), indexing='ij')
szansa = zwykla[w] * np.where((k == 3) & (w > 0), 0.75, 1)      # słabsza kohorta: 4 listopada
szansa = szansa * np.where((k + w == 7) & (w > 0), 0.5, 1)      # awaria: 8 listopada
gra = rng.random((kohorty, gracze, 8)) < szansa[:, None, :]
kk, gg, ww = np.nonzero(gra)
start = pd.Timestamp('2026-11-01') + pd.to_timedelta(kk, unit='D')
df = pd.DataFrame({'uzytkownik': kk * gracze + gg, 'dzien_startu': start, 'dzien': start + pd.to_timedelta(ww, unit='D')})
df = df[df.dzien <= pd.Timestamp('2026-11-01') + pd.Timedelta(days=dzis - 1)]   # dziś = 20 listopada

df['dzien_od_startu'] = (df.dzien - df.dzien_startu).dt.days
tab = df.groupby(['dzien_startu', 'dzien_od_startu']).uzytkownik.nunique().unstack()
ret = tab.div(tab[0], axis=0)                       # retencja komórki
ind = ret / ret.median(axis=0)                      # wskaźnik komórki (zwykła = mediana kolumny)
efekt_kohorty = ind.loc[:, 1:].median(axis=1)       # typowy wskaźnik wiersza
efekt_dnia = ind.loc[:, 1:].stack().groupby(lambda i: i[0] + pd.Timedelta(days=i[1])).median()
print(efekt_kohorty.loc['2026-11-03':'2026-11-05'].round(2).to_string())
print(efekt_dnia.loc['2026-11-07':'2026-11-09'].round(2).to_string())`;

const PY_STEPS = `import numpy as np

zwykla = np.array([1, .40, .30, .25, .22, .20, .18, .17])
dzis = 10
ret = np.full((10, 8), np.nan)                 # wiersz = dzień startu 1–10, kolumna = d0–d7
for c in range(1, 11):
    for d in range(8):
        if c + d > dzis:
            continue                           # komórka z przyszłości
        r = zwykla[d]
        if d >= 1 and c == 4:
            r *= 0.75                          # słabsza kohorta
        if d >= 1 and c + d == 8:
            r *= 0.5                           # zły dzień kalendarza
        ret[c - 1, d] = r
ind = ret / zwykla                             # wskaźnik komórki
print(np.nanmedian(ind[:9, 1:], axis=1))       # efekt kohorty 1–9
efekt_dnia = {t: float(np.nanmedian([ind[c - 1, t - c] for c in range(1, 11) if 1 <= t - c <= 7]))
              for t in range(2, 11)}           # przekątna: dzień startu + dzień od startu = t
print(efekt_dnia)`;

const SQL_TABLE = [
  'WITH g AS (  -- dzień startu każdego gracza',
  '  SELECT uzytkownik, MIN(dzien) AS d0',
  '  FROM `projekt.stacja.sesje`',
  '  GROUP BY uzytkownik',
  '),',
  'a AS (  -- gracz liczony raz na dzień',
  '  SELECT DISTINCT s.uzytkownik, g.d0, DATE_DIFF(s.dzien, g.d0, DAY) AS wiek',
  '  FROM `projekt.stacja.sesje` AS s',
  '  JOIN g USING (uzytkownik)',
  '),',
  'rozmiary AS (',
  '  SELECT d0, COUNT(*) AS rozmiar FROM g GROUP BY d0',
  ')',
  'SELECT',
  '  d0 AS kohorta,',
  '  wiek,',
  '  DATE_ADD(d0, INTERVAL wiek DAY) AS dzien_kalendarza,',
  '  COUNT(*) / ANY_VALUE(rozmiar) AS retencja',
  'FROM a',
  'JOIN rozmiary USING (d0)',
  'GROUP BY kohorta, wiek, dzien_kalendarza',
  'ORDER BY kohorta, wiek;',
].join('\n');

const SQL_DIAGONAL = [
  '-- tabela z poprzedniego zapytania zapisana jako `projekt.stacja.kohorty`',
  'WITH zwykla AS (',
  '  SELECT wiek, APPROX_QUANTILES(retencja, 2)[OFFSET(1)] AS mediana',
  '  FROM `projekt.stacja.kohorty`',
  '  GROUP BY wiek',
  ')',
  'SELECT dzien_kalendarza,',
  '  APPROX_QUANTILES(retencja / mediana, 2)[OFFSET(1)] AS efekt_dnia',
  'FROM `projekt.stacja.kohorty`',
  'JOIN zwykla USING (wiek)',
  'WHERE wiek >= 1',
  'GROUP BY dzien_kalendarza',
  'ORDER BY dzien_kalendarza;',
].join('\n');

export const sheet: Sheet = {
  words: [
    { name: 'retencja komórki', formula: 'aktywni w dniu od startu d / gracze kohorty' },
    { name: 'dzień kalendarza', formula: 'dzień startu + dzień od startu' },
    { name: 'wskaźnik komórki', formula: 'retencja komórki / zwykła retencja w dniu od startu d', note: '1 = jak zwykle, 0,5 = o połowę mniej.' },
    { name: 'efekt kohorty', formula: 'typowy (środkowy) wskaźnik w wierszu' },
    { name: 'efekt kalendarza', formula: 'typowy (środkowy) wskaźnik na przekątnej' },
    { name: 'wskaźnik komórki w prostym modelu', formula: 'efekt kohorty × efekt dnia kalendarza', note: 'Przykład z lekcji: 0,75 × 0,5 = 0,375.' },
  ],
  symbols: [
    { tex: 'r_{c,d}', words: 'retencja kohorty c (dzień startu) w dniu od startu d' },
    { tex: 't = c + d', words: 'dzień kalendarza = dzień startu + dzień od startu' },
    { tex: 'r_{c,d} \\approx b_d \\cdot k_c \\cdot s_{c+d}', words: 'retencja ≈ zwykła krzywa w dniu d × efekt kohorty c × efekt dnia kalendarza c + d' },
  ],
  english: [
    { pl: 'tabela kohort', en: 'cohort table (cohort triangle)' },
    { pl: 'efekt kohorty', en: 'cohort effect' },
    { pl: 'efekt kalendarza', en: 'calendar (period) effect' },
    { pl: 'przekątna', en: 'diagonal' },
    { pl: 'dzień od startu', en: 'days since install (age)' },
    { pl: 'model wiek–okres–kohorta', en: 'age–period–cohort model' },
  ],
  python: [
    { title: 'Tabela kohort, wskaźniki i przekątne z listy aktywności (pandas)', code: PY_TABLE,
      note: 'Wynik: kohorta z 4 listopada 0,75 (sąsiednie 1,01), dzień 8 listopada 0,48 (sąsiednie 1,02 i 1,03). Mediana kolumny działa jako zwykła retencja, gdy zaburzonych komórek w kolumnie jest mniej niż połowa.' },
    { title: 'Tabela z lekcji: efekt kohorty i dnia kalendarza', code: PY_STEPS,
      note: 'Wynik: efekt kohorty wszędzie 1, tylko kohorta 4 ma 0,75; efekt dnia kalendarza wszędzie 1, tylko dzień 8 ma 0,5.' },
  ],
  sql: [
    { title: 'Tabela kohort z kolumną dnia kalendarza', code: SQL_TABLE, note: 'Kolumna dzien_kalendarza pozwala od razu grupować po przekątnych. Komórek z przyszłości w wyniku po prostu nie ma.' },
    { title: 'Efekt dnia kalendarza: mediana wskaźników na przekątnej', code: SQL_DIAGONAL },
  ],
  links: [
    { label: 'Tabele krzyżowe i procent z wiersza', lessonId: '1.12' },
    { label: 'Średnia ważona', lessonId: '1.13' },
    { label: 'Okna i dni niepełne', lessonId: '10.8' },
    { label: 'Zdarzenie współbieżne', lessonId: '11.4' },
    { label: 'Rozkład zmiany na skład i resztę', lessonId: '11.12' },
    { label: 'Kohorty, retencja i dojrzałość kohorty', lessonId: '12.10' },
    { label: 'Wartość gracza w czasie', lessonId: '14.8' },
  ],
};
